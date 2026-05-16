const express = require('express');
const router = express.Router();
const path = require('path');
const multer = require('multer');
const { getDb } = require('../database/db');
const { authenticateToken } = require('../middleware/auth');

const storage = multer.diskStorage({
  destination: path.join(__dirname, '../public/uploads'),
  filename: (req, file, cb) => cb(null, `profile_${req.user.user_id}_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
  /image/.test(file.mimetype) ? cb(null, true) : cb(new Error('Images only'));
}});

router.put('/', authenticateToken, (req, res) => {
  const { full_name, phone, address } = req.body;
  const db = getDb();
  const user = db.prepare('SELECT * FROM Users WHERE user_id=?').get([req.user.user_id]);
  db.prepare('UPDATE Users SET full_name=?,phone=?,address=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?')
    .run([full_name || user.full_name, phone || user.phone, address || user.address, req.user.user_id]);
  res.json({ success: true, message: 'Profile updated' });
});

router.post('/picture', authenticateToken, upload.single('profile_picture'), (req, res) => {
  if (!req.file) return res.json({ success: false, message: 'No file uploaded' });
  const url = `/uploads/${req.file.filename}`;
  const db = getDb();
  db.prepare('UPDATE Users SET profile_picture=? WHERE user_id=?').run([url, req.user.user_id]);
  res.json({ success: true, profile_picture: url });
});

module.exports = router;
