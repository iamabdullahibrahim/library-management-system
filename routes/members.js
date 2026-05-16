const express = require('express');
const router = express.Router();
const { getDb } = require('../database/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.get('/', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const { search = '', page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  const where = search ? 'AND (u.full_name LIKE ? OR u.email LIKE ? OR m.library_card_number LIKE ? OR u.student_id LIKE ?)' : '';
  const p = search ? Array(4).fill(`%${search}%`) : [];
  const total = db.prepare(`SELECT COUNT(*) as c FROM Members m JOIN Users u ON m.user_id=u.user_id WHERE 1=1 ${where}`).get(p).c;
  const members = db.prepare(`
    SELECT m.*,u.full_name,u.email,u.phone,u.student_id,u.profile_picture,u.last_login,u.is_active,
    (SELECT COUNT(*) FROM BorrowRecords WHERE member_id=m.member_id AND status='borrowed') as active_borrows,
    (SELECT COUNT(*) FROM BorrowRecords WHERE member_id=m.member_id) as total_borrows,
    (SELECT COALESCE(SUM(fine),0) FROM BorrowRecords WHERE member_id=m.member_id AND fine_paid=0 AND status!='returned') as pending_fines
    FROM Members m JOIN Users u ON m.user_id=u.user_id WHERE 1=1 ${where} ORDER BY m.join_date DESC LIMIT ? OFFSET ?
  `).all([...p, parseInt(limit), offset]);
  res.json({ success: true, members, total, page: parseInt(page), pages: Math.ceil(total / limit) });
});

router.get('/:id', authenticateToken, (req, res) => {
  const db = getDb();
  const member = db.prepare('SELECT m.*,u.full_name,u.email,u.phone,u.student_id,u.profile_picture,u.username,u.last_login FROM Members m JOIN Users u ON m.user_id=u.user_id WHERE m.member_id=?').get([req.params.id]);
  if (!member) return res.json({ success: false, message: 'Member not found' });
  const borrows = db.prepare('SELECT br.*,b.title,b.author,b.genre FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id WHERE br.member_id=? ORDER BY br.created_at DESC LIMIT 20').all([req.params.id]);
  const stats = db.prepare("SELECT COUNT(*) as total_borrows,SUM(CASE WHEN status='borrowed' THEN 1 ELSE 0 END) as active_borrows,SUM(CASE WHEN status='returned' THEN 1 ELSE 0 END) as returned,COALESCE(SUM(CASE WHEN fine_paid=0 AND fine>0 THEN fine ELSE 0 END),0) as pending_fines,COALESCE(SUM(CASE WHEN fine_paid=1 THEN fine ELSE 0 END),0) as paid_fines FROM BorrowRecords WHERE member_id=?").get([req.params.id]);
  res.json({ success: true, member, borrows, stats });
});

router.put('/:id', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const m = db.prepare('SELECT * FROM Members WHERE member_id=?').get([req.params.id]);
  if (!m) return res.json({ success: false, message: 'Member not found' });
  const { department = m.department, semester = m.semester, member_type = m.member_type, max_books = m.max_books, membership_expiry = m.membership_expiry, is_active = m.is_active } = req.body;
  db.prepare('UPDATE Members SET department=?,semester=?,member_type=?,max_books=?,membership_expiry=?,is_active=? WHERE member_id=?')
    .run([department, semester, member_type, max_books, membership_expiry, is_active, req.params.id]);
  res.json({ success: true, message: 'Member updated' });
});

router.delete('/:id', authenticateToken, requireRole('admin'), (req, res) => {
  const db = getDb();
  const active = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE member_id=? AND status='borrowed'").get([req.params.id]).c;
  if (active > 0) return res.json({ success: false, message: 'Cannot delete member with active borrows' });
  db.prepare('DELETE FROM Members WHERE member_id=?').run([req.params.id]);
  res.json({ success: true, message: 'Member deleted' });
});

module.exports = router;
