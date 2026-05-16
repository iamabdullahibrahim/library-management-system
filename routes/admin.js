const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { getDb } = require('../database/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.get('/dashboard', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const totalBooks = db.prepare('SELECT COUNT(*) as c FROM Books').get([]).c;
  const totalMembers = db.prepare('SELECT COUNT(*) as c FROM Members').get([]).c;
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM Users').get([]).c;
  const activeBorrows = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed'").get([]).c;
  const overdue = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed' AND due_date<date('now')").get([]).c;
  const totalFinesPaid = db.prepare("SELECT COALESCE(SUM(amount),0) as s FROM Payments WHERE status='completed'").get([]).s;
  const pendingFines = db.prepare("SELECT COALESCE(SUM(fine),0) as s FROM BorrowRecords WHERE status='borrowed' AND fine>0 AND fine_paid=0").get([]).s;
  const newMembersThisMonth = db.prepare("SELECT COUNT(*) as c FROM Members WHERE join_date>=date('now','start of month')").get([]).c;
  const trend = db.prepare(`SELECT strftime('%Y-%m',borrow_date) as month,COUNT(*) as count FROM BorrowRecords WHERE borrow_date>=date('now','-6 months') GROUP BY month ORDER BY month`).all([]);
  const genreDist = db.prepare('SELECT genre,COUNT(*) as count FROM Books WHERE genre IS NOT NULL GROUP BY genre ORDER BY count DESC LIMIT 8').all([]);
  const recentLogs = db.prepare('SELECT al.*,u.full_name,u.username,u.role FROM ActivityLogs al LEFT JOIN Users u ON al.user_id=u.user_id ORDER BY al.created_at DESC LIMIT 15').all([]);
  const overdueBooks = db.prepare(`
    SELECT br.record_id,br.due_date,b.title,u.full_name,u.phone,u.email,m.library_card_number,
    CAST((julianday('now')-julianday(br.due_date))*5 AS INTEGER) as fine_amount
    FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id
    WHERE br.status='borrowed' AND br.due_date<date('now') ORDER BY br.due_date ASC LIMIT 10`).all([]);
  res.json({ success: true, stats: { totalBooks, totalMembers, totalUsers, activeBorrows, overdue, totalFinesPaid, pendingFines, newMembersThisMonth }, trend, genreDist, recentLogs, overdueBooks });
});

router.get('/users', authenticateToken, requireRole('admin'), (req, res) => {
  const db = getDb();
  const { search = '', role = '', page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  const where = []; const params = [];
  if (search) { where.push('(full_name LIKE ? OR email LIKE ? OR username LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  if (role) { where.push('role=?'); params.push(role); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) as c FROM Users ${w}`).get(params).c;
  const users = db.prepare(`SELECT user_id,username,email,role,full_name,student_id,phone,is_verified,is_active,last_login,created_at FROM Users ${w} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all([...params, parseInt(limit), offset]);
  res.json({ success: true, users, total, page: parseInt(page), pages: Math.ceil(total / limit) });
});

router.post('/users', authenticateToken, requireRole('admin'), (req, res) => {
  const { username, email, password, full_name, role, phone } = req.body;
  if (!username || !email || !password || !full_name || !role) return res.json({ success: false, message: 'All fields required' });
  const db = getDb();
  try {
    const result = db.prepare('INSERT INTO Users (username,email,password_hash,role,full_name,phone,is_verified,is_active) VALUES (?,?,?,?,?,?,1,1)')
      .run([username, email, bcrypt.hashSync(password, 12), role, full_name, phone || null]);
    if (role === 'student') {
      const card = `LIB-${String(Date.now()).slice(-7)}`;
      db.prepare("INSERT INTO Members (user_id,library_card_number,member_type) VALUES (?,?,'standard')").run([result.lastInsertRowid, card]);
    }
    res.json({ success: true, message: 'User created', user_id: result.lastInsertRowid });
  } catch(e) { res.json({ success: false, message: e.message }); }
});

router.put('/users/:id', authenticateToken, requireRole('admin'), (req, res) => {
  const { is_active, role, phone } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE user_id=?').get([req.params.id]);
  if (!user) return res.json({ success: false, message: 'User not found' });
  db.prepare('UPDATE Users SET is_active=?,role=?,phone=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?')
    .run([is_active ?? user.is_active, role ?? user.role, phone ?? user.phone, req.params.id]);
  res.json({ success: true, message: 'User updated' });
});

router.delete('/users/:id', authenticateToken, requireRole('admin'), (req, res) => {
  if (req.params.id == req.user.user_id) return res.json({ success: false, message: 'Cannot delete yourself' });
  const db = getDb();
  db.prepare('DELETE FROM Users WHERE user_id=?').run([req.params.id]);
  res.json({ success: true, message: 'User deleted' });
});

router.get('/settings', authenticateToken, requireRole('admin'), (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM SystemSettings').all([]);
  const settings = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ success: true, settings });
});

router.put('/settings', authenticateToken, requireRole('admin'), (req, res) => {
  const db = getDb();
  const upd = db.prepare('UPDATE SystemSettings SET value=?,updated_at=CURRENT_TIMESTAMP WHERE key=?');
  for (const [k, v] of Object.entries(req.body)) upd.run([String(v), k]);
  res.json({ success: true, message: 'Settings updated' });
});

router.get('/logs', authenticateToken, requireRole('admin'), (req, res) => {
  const db = getDb();
  const { page = 1, limit = 30 } = req.query;
  const offset = (page - 1) * limit;
  const total = db.prepare('SELECT COUNT(*) as c FROM ActivityLogs').get([]).c;
  const logs = db.prepare('SELECT al.*,u.full_name,u.username,u.role FROM ActivityLogs al LEFT JOIN Users u ON al.user_id=u.user_id ORDER BY al.created_at DESC LIMIT ? OFFSET ?').all([parseInt(limit), offset]);
  res.json({ success: true, logs, total, page: parseInt(page), pages: Math.ceil(total / limit) });
});

router.get('/reports', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const topBorrowed = db.prepare('SELECT title,author,genre,borrow_count FROM Books ORDER BY borrow_count DESC LIMIT 10').all([]);
  const monthlyRevenue = db.prepare(`SELECT strftime('%Y-%m',created_at) as month,COALESCE(SUM(amount),0) as revenue,COUNT(*) as transactions FROM Payments WHERE status='completed' GROUP BY month ORDER BY month DESC LIMIT 12`).all([]);
  const memberActivity = db.prepare(`
    SELECT u.full_name,u.student_id,m.library_card_number,COUNT(br.record_id) as total_borrows,
    SUM(CASE WHEN br.status='borrowed' THEN 1 ELSE 0 END) as active,COALESCE(SUM(br.fine),0) as total_fines
    FROM Members m JOIN Users u ON m.user_id=u.user_id LEFT JOIN BorrowRecords br ON m.member_id=br.member_id
    GROUP BY m.member_id ORDER BY total_borrows DESC LIMIT 10`).all([]);
  const genrePopularity = db.prepare('SELECT genre,SUM(borrow_count) as total,COUNT(*) as books FROM Books WHERE genre IS NOT NULL GROUP BY genre ORDER BY total DESC').all([]);
  res.json({ success: true, topBorrowed, monthlyRevenue, memberActivity, genrePopularity });
});

router.post('/notifications/broadcast', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const { title, message, type = 'info', target = 'all' } = req.body;
  if (!title || !message) return res.json({ success: false, message: 'Title and message required' });
  const db = getDb();
  let userIds;
  if (target === 'all') userIds = db.prepare('SELECT user_id FROM Users WHERE is_active=1').all([]).map(u => u.user_id);
  else if (target === 'students') userIds = db.prepare("SELECT user_id FROM Users WHERE role='student' AND is_active=1").all([]).map(u => u.user_id);
  else if (target === 'overdue') userIds = db.prepare("SELECT DISTINCT u.user_id FROM BorrowRecords br JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id WHERE br.status='borrowed' AND br.due_date<date('now')").all([]).map(u => u.user_id);
  else userIds = [];
  const ins = db.prepare('INSERT INTO Notifications (user_id,title,message,type) VALUES (?,?,?,?)');
  for (const uid of userIds) { try { ins.run([uid, title, message, type]); } catch(e) {} }
  res.json({ success: true, message: `Notification sent to ${userIds.length} users` });
});

router.get('/notifications', authenticateToken, (req, res) => {
  const db = getDb();
  const notifications = db.prepare('SELECT * FROM Notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 30').all([req.user.user_id]);
  const unread = notifications.filter(n => !n.is_read).length;
  res.json({ success: true, notifications, unread });
});

router.put('/notifications/read', authenticateToken, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE Notifications SET is_read=1 WHERE user_id=?').run([req.user.user_id]);
  res.json({ success: true });
});

router.post('/reservations', authenticateToken, (req, res) => {
  const { book_id } = req.body;
  const db = getDb();
  const member = db.prepare('SELECT member_id FROM Members WHERE user_id=?').get([req.user.user_id]);
  if (!member) return res.json({ success: false, message: 'Not a registered member' });
  const exists = db.prepare("SELECT 1 FROM Reservations WHERE book_id=? AND member_id=? AND status='pending'").get([book_id, member.member_id]);
  if (exists) return res.json({ success: false, message: 'Already reserved' });
  const expiry = new Date(); expiry.setDate(expiry.getDate() + 7);
  db.prepare('INSERT INTO Reservations (book_id,member_id,expiry_date) VALUES (?,?,?)').run([book_id, member.member_id, expiry.toISOString().split('T')[0]]);
  res.json({ success: true, message: 'Book reserved! Visit the library within 7 days to collect.' });
});

router.post('/wishlist', authenticateToken, (req, res) => {
  const { book_id } = req.body;
  const db = getDb();
  const member = db.prepare('SELECT member_id FROM Members WHERE user_id=?').get([req.user.user_id]);
  if (!member) return res.json({ success: false, message: 'Not a registered member' });
  try {
    db.prepare('INSERT INTO Wishlist (book_id,member_id) VALUES (?,?)').run([book_id, member.member_id]);
    res.json({ success: true, message: 'Added to wishlist' });
  } catch(e) { res.json({ success: false, message: 'Already in wishlist' }); }
});

router.get('/wishlist', authenticateToken, (req, res) => {
  const db = getDb();
  const member = db.prepare('SELECT member_id FROM Members WHERE user_id=?').get([req.user.user_id]);
  if (!member) return res.json({ success: true, wishlist: [] });
  const wishlist = db.prepare('SELECT w.*,b.title,b.author,b.genre,b.available_copies FROM Wishlist w JOIN Books b ON w.book_id=b.book_id WHERE w.member_id=?').all([member.member_id]);
  res.json({ success: true, wishlist });
});

router.delete('/wishlist/:book_id', authenticateToken, (req, res) => {
  const db = getDb();
  const member = db.prepare('SELECT member_id FROM Members WHERE user_id=?').get([req.user.user_id]);
  if (!member) return res.json({ success: false, message: 'Not a member' });
  db.prepare('DELETE FROM Wishlist WHERE book_id=? AND member_id=?').run([req.params.book_id, member.member_id]);
  res.json({ success: true });
});

module.exports = router;
