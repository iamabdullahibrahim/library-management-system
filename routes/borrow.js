const express = require('express');
const router = express.Router();
const { getDb } = require('../database/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

function calcFine(dueDate) {
  const db = getDb();
  const finePerDay = parseFloat(db.prepare(`SELECT value FROM SystemSettings WHERE key='fine_per_day'`).get([])?.value || 5);
  const due = new Date(dueDate); due.setHours(0,0,0,0);
  const today = new Date(); today.setHours(0,0,0,0);
  const days = Math.floor((today - due) / 86400000);
  return days > 0 ? days * finePerDay : 0;
}

router.get('/', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const { status = '', search = '', page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;
  const where = []; const params = [];
  if (status) { where.push('br.status=?'); params.push(status); }
  if (search) { where.push('(b.title LIKE ? OR u.full_name LIKE ? OR u.student_id LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const base = `FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id`;
  const total = db.prepare(`SELECT COUNT(*) as c ${base} ${w}`).get(params).c;
  const records = db.prepare(`SELECT br.*,b.title,b.author,b.isbn,u.full_name as member_name,u.student_id,m.library_card_number ${base} ${w} ORDER BY br.created_at DESC LIMIT ? OFFSET ?`).all([...params, parseInt(limit), offset]);
  res.json({ success: true, records, total, page: parseInt(page), pages: Math.ceil(total / limit) });
});

router.get('/my', authenticateToken, (req, res) => {
  const db = getDb();
  const member = db.prepare('SELECT member_id FROM Members WHERE user_id=?').get([req.user.user_id]);
  if (!member) return res.json({ success: false, message: 'Not a registered member' });
  const records = db.prepare('SELECT br.*,b.title,b.author,b.genre,b.isbn FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id WHERE br.member_id=? ORDER BY br.created_at DESC').all([member.member_id]);
  const today = new Date().toISOString().split('T')[0];
  const updated = records.map(r => ({
    ...r,
    current_fine: r.status === 'borrowed' ? calcFine(r.due_date) : r.fine,
    is_overdue: r.status === 'borrowed' && r.due_date < today
  }));
  res.json({ success: true, records: updated });
});

router.get('/overdue', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const records = db.prepare(`
    SELECT br.*,b.title,b.author,u.full_name,u.phone,u.email,u.student_id,m.library_card_number,m.user_id as member_user_id
    FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id
    WHERE br.status='borrowed' AND br.due_date<date('now') ORDER BY br.due_date ASC`).all([]);
  res.json({ success: true, records: records.map(r => ({ ...r, current_fine: calcFine(r.due_date) })) });
});

router.post('/issue', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const { book_id, member_id } = req.body;
  if (!book_id || !member_id) return res.json({ success: false, message: 'book_id and member_id required' });
  const db = getDb();
  const book = db.prepare('SELECT * FROM Books WHERE book_id=?').get([book_id]);
  if (!book) return res.json({ success: false, message: 'Book not found' });
  if (book.available_copies <= 0) return res.json({ success: false, message: 'No copies available' });
  const member = db.prepare('SELECT m.*,u.full_name,u.user_id as uid FROM Members m JOIN Users u ON m.user_id=u.user_id WHERE m.member_id=?').get([member_id]);
  if (!member) return res.json({ success: false, message: 'Member not found' });
  if (!member.is_active) return res.json({ success: false, message: 'Member account is inactive' });
  const activeCount = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE member_id=? AND status='borrowed'").get([member_id]).c;
  if (activeCount >= member.max_books) return res.json({ success: false, message: `Member has reached maximum limit of ${member.max_books} books` });
  const already = db.prepare("SELECT 1 FROM BorrowRecords WHERE book_id=? AND member_id=? AND status='borrowed'").get([book_id, member_id]);
  if (already) return res.json({ success: false, message: 'Member already has this book' });

  const loanDays = parseInt(db.prepare(`SELECT value FROM SystemSettings WHERE key='loan_period_days'`).get([])?.value || 14);
  const today = new Date().toISOString().split('T')[0];
  const dueDate = new Date(); dueDate.setDate(dueDate.getDate() + loanDays);
  const due = dueDate.toISOString().split('T')[0];

  try {
    const rec = db.prepare('INSERT INTO BorrowRecords (book_id,member_id,borrow_date,due_date,status,issued_by) VALUES (?,?,?,?,?,?)')
      .run([book_id, member_id, today, due, 'borrowed', req.user.user_id]);
    db.prepare('UPDATE Books SET available_copies=available_copies-1,borrow_count=borrow_count+1 WHERE book_id=?').run([book_id]);
    db.prepare("UPDATE Reservations SET status='fulfilled' WHERE book_id=? AND member_id=? AND status='pending'").run([book_id, member_id]);
    try {
      db.prepare('INSERT INTO Notifications (user_id,title,message,type) VALUES (?,?,?,?)').run([member.uid, 'Book Issued', `"${book.title}" issued. Due: ${due}`, 'success']);
      db.prepare('INSERT INTO ActivityLogs (user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)').run([req.user.user_id, 'ISSUE_BOOK', 'borrow', rec.lastInsertRowid, `Issued "${book.title}" to ${member.full_name}`]);
    } catch(e) {}
    res.json({ success: true, message: `Book issued successfully! Due date: ${due}`, record_id: rec.lastInsertRowid, due_date: due });
  } catch(e) { res.json({ success: false, message: e.message }); }
});

router.post('/return', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const { record_id, payment_method = 'cash' } = req.body;
  if (!record_id) return res.json({ success: false, message: 'record_id required' });
  const db = getDb();
  const record = db.prepare(`
    SELECT br.*,b.title,u.full_name,m.user_id as member_user_id
    FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id
    WHERE br.record_id=?`).get([record_id]);
  if (!record) return res.json({ success: false, message: 'Record not found' });
  if (record.status === 'returned') return res.json({ success: false, message: 'Book already returned' });

  const fine = calcFine(record.due_date);
  const today = new Date().toISOString().split('T')[0];
  db.prepare("UPDATE BorrowRecords SET return_date=?,fine=?,fine_paid=?,status='returned',returned_by=? WHERE record_id=?")
    .run([today, fine, fine > 0 ? 1 : 0, req.user.user_id, record_id]);
  db.prepare('UPDATE Books SET available_copies=available_copies+1 WHERE book_id=?').run([record.book_id]);
  if (fine > 0) {
    try { db.prepare('INSERT INTO Payments (record_id,member_id,amount,payment_type,payment_method,status) VALUES (?,?,?,?,?,?)').run([record_id, record.member_id, fine, 'fine', payment_method, 'completed']); } catch(e) {}
  }
  try {
    db.prepare('INSERT INTO ActivityLogs (user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)').run([req.user.user_id, 'RETURN_BOOK', 'borrow', record_id, `Returned "${record.title}" Fine: ₨${fine}`]);
    db.prepare('INSERT INTO Notifications (user_id,title,message,type) VALUES (?,?,?,?)').run([record.member_user_id, 'Book Returned', `"${record.title}" returned successfully. Fine: ₨${fine}`, fine > 0 ? 'warning' : 'success']);
  } catch(e) {}
  res.json({ success: true, message: `Book returned successfully. Fine collected: ₨${fine}`, fine, record_id });
});

router.get('/stats', authenticateToken, (req, res) => {
  const db = getDb();
  const borrowed = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed'").get([]).c;
  const overdue = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed' AND due_date<date('now')").get([]).c;
  const returned = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='returned'").get([]).c;
  const totalFines = db.prepare('SELECT COALESCE(SUM(fine),0) as s FROM BorrowRecords WHERE fine_paid=1').get([]).s;
  const recentActivity = db.prepare(`SELECT br.record_id,br.status,br.borrow_date,br.due_date,b.title,u.full_name FROM BorrowRecords br JOIN Books b ON br.book_id=b.book_id JOIN Members m ON br.member_id=m.member_id JOIN Users u ON m.user_id=u.user_id ORDER BY br.created_at DESC LIMIT 10`).all([]);
  res.json({ success: true, stats: { borrowed, overdue, returned, totalFines, recentActivity } });
});

module.exports = router;
