const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../database/db');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');

function makeToken(user, exp = '24h') {
  return jwt.sign({ user_id: user.user_id, username: user.username, role: user.role, email: user.email }, JWT_SECRET, { expiresIn: exp });
}

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { email, password, rememberMe } = req.body;
  if (!email || !password) return res.json({ success: false, message: 'Email and password required' });
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE (email=? OR username=?) AND is_active=1').get([email, email]);
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.json({ success: false, message: 'Invalid credentials' });

  const token = makeToken(user, rememberMe ? '30d' : '24h');
  db.prepare('UPDATE Users SET last_login=CURRENT_TIMESTAMP WHERE user_id=?').run([user.user_id]);
  try { db.prepare('INSERT INTO ActivityLogs (user_id,action,details,ip_address) VALUES (?,?,?,?)').run([user.user_id, 'LOGIN', 'User logged in', req.ip]); } catch(e) {}

  res.json({ success: true, token, user: { user_id: user.user_id, username: user.username, email: user.email, role: user.role, full_name: user.full_name, profile_picture: user.profile_picture } });
});

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { username, email, password, full_name, student_id, phone, role = 'student' } = req.body;
  if (!username || !email || !password || !full_name) return res.json({ success: false, message: 'All required fields must be filled' });
  if (password.length < 8) return res.json({ success: false, message: 'Password must be at least 8 characters' });
  if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) return res.json({ success: false, message: 'Password must contain uppercase, lowercase, and number' });

  const db = getDb();
  const existing = db.prepare('SELECT user_id FROM Users WHERE email=? OR username=?').get([email, username]);
  if (existing) return res.json({ success: false, message: 'Email or username already registered' });

  const hash = bcrypt.hashSync(password, 12);
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const otpExpiry = Date.now() + 10 * 60 * 1000;
  const safeRole = ['librarian', 'admin'].includes(role) ? 'student' : role;

  try {
    const result = db.prepare('INSERT INTO Users (username,email,password_hash,role,full_name,student_id,phone,otp_code,otp_expiry,is_verified) VALUES (?,?,?,?,?,?,?,?,?,0)')
      .run([username, email, hash, safeRole, full_name, student_id || null, phone || null, otp, otpExpiry]);
    if (safeRole === 'student') {
      const card = `LIB-${String(Date.now()).slice(-7)}`;
      db.prepare("INSERT INTO Members (user_id,library_card_number,member_type) VALUES (?,?,'student')").run([result.lastInsertRowid, card]);
    }
    res.json({ success: true, message: 'Registration successful! Please verify your email.', otp, user_id: result.lastInsertRowid });
  } catch (e) {
    res.json({ success: false, message: e.message.includes('UNIQUE') ? 'Email or username already exists' : e.message });
  }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', (req, res) => {
  const { user_id, otp } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE user_id=?').get([user_id]);
  if (!user) return res.json({ success: false, message: 'User not found' });
  if (user.otp_code !== String(otp)) return res.json({ success: false, message: 'Invalid OTP' });
  if (Date.now() > user.otp_expiry) return res.json({ success: false, message: 'OTP expired. Please register again.' });
  db.prepare('UPDATE Users SET is_verified=1,otp_code=NULL,otp_expiry=NULL WHERE user_id=?').run([user_id]);
  res.json({ success: true, message: 'Email verified!', token: makeToken(user), user: { user_id: user.user_id, username: user.username, role: user.role, full_name: user.full_name } });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', (req, res) => {
  const { email } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT user_id,email FROM Users WHERE email=?').get([email]);
  if (!user) return res.json({ success: true, message: 'If that email exists, a reset link was sent.' });
  const resetToken = uuidv4();
  const expiry = Date.now() + 60 * 60 * 1000;
  db.prepare('UPDATE Users SET reset_token=?,reset_token_expiry=? WHERE user_id=?').run([resetToken, expiry, user.user_id]);
  res.json({ success: true, message: 'Reset token generated (in production this is emailed)', reset_token: resetToken });
});

// POST /api/auth/reset-password
router.post('/reset-password', (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) return res.json({ success: false, message: 'Token and password required' });
  if (password.length < 8) return res.json({ success: false, message: 'Password too short' });
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE reset_token=?').get([token]);
  if (!user || Date.now() > user.reset_token_expiry) return res.json({ success: false, message: 'Invalid or expired reset token' });
  db.prepare('UPDATE Users SET password_hash=?,reset_token=NULL,reset_token_expiry=NULL WHERE user_id=?').run([bcrypt.hashSync(password, 12), user.user_id]);
  res.json({ success: true, message: 'Password reset successful' });
});

// GET /api/auth/me
router.get('/me', authenticateToken, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT u.*,m.member_id,m.library_card_number,m.member_type,m.department,m.semester,m.max_books FROM Users u LEFT JOIN Members m ON u.user_id=m.user_id WHERE u.user_id=?').get([req.user.user_id]);
  if (!user) return res.json({ success: false, message: 'User not found' });
  const { password_hash, otp_code, reset_token, remember_token, ...safe } = user;
  res.json({ success: true, user: safe });
});

// POST /api/auth/change-password
router.post('/change-password', authenticateToken, (req, res) => {
  const { current_password, new_password } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE user_id=?').get([req.user.user_id]);
  if (!bcrypt.compareSync(current_password, user.password_hash)) return res.json({ success: false, message: 'Current password is incorrect' });
  if (!new_password || new_password.length < 8) return res.json({ success: false, message: 'New password too short' });
  db.prepare('UPDATE Users SET password_hash=? WHERE user_id=?').run([bcrypt.hashSync(new_password, 12), req.user.user_id]);
  res.json({ success: true, message: 'Password changed successfully' });
});

module.exports = router;
