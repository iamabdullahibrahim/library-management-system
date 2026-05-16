const express = require('express');
const router = express.Router();
const { getDb } = require('../database/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.get('/', (req, res) => {
  const db = getDb();
  const { search = '', genre = '', available = '', page = 1, limit = 20, sort = 'title' } = req.query;
  const offset = (page - 1) * limit;
  const where = []; const params = [];
  if (search) { where.push('(title LIKE ? OR author LIKE ? OR isbn LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  if (genre) { where.push('genre=?'); params.push(genre); }
  if (available === 'true') where.push('available_copies>0');
  if (available === 'false') where.push('available_copies=0');
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const orderMap = { title: 'title ASC', author: 'author ASC', newest: 'created_at DESC', popular: 'borrow_count DESC', year: 'year DESC' };
  const order = orderMap[sort] || 'title ASC';
  const total = db.prepare(`SELECT COUNT(*) as c FROM Books ${w}`).get(params).c;
  const books = db.prepare(`SELECT * FROM Books ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all([...params, parseInt(limit), offset]);
  res.json({ success: true, books, total, page: parseInt(page), pages: Math.ceil(total / limit) });
});

router.get('/genres', (req, res) => {
  const db = getDb();
  const genres = db.prepare('SELECT DISTINCT genre FROM Books WHERE genre IS NOT NULL ORDER BY genre').all([]).map(r => r.genre);
  res.json({ success: true, genres });
});

router.get('/stats', authenticateToken, (req, res) => {
  const db = getDb();
  const total = db.prepare('SELECT COUNT(*) as c FROM Books').get([]).c;
  const available = db.prepare('SELECT COUNT(*) as c FROM Books WHERE available_copies>0').get([]).c;
  const borrowed = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed'").get([]).c;
  const overdue = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE status='borrowed' AND due_date<date('now')").get([]).c;
  const topBooks = db.prepare('SELECT title,author,borrow_count,genre FROM Books ORDER BY borrow_count DESC LIMIT 5').all([]);
  const genreDist = db.prepare('SELECT genre,COUNT(*) as count FROM Books WHERE genre IS NOT NULL GROUP BY genre ORDER BY count DESC').all([]);
  res.json({ success: true, stats: { total, available, unavailable: total - available, borrowed, overdue, topBooks, genreDist } });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const book = db.prepare('SELECT * FROM Books WHERE book_id=?').get([req.params.id]);
  if (!book) return res.json({ success: false, message: 'Book not found' });
  res.json({ success: true, book });
});

router.post('/', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const { title, author, genre, isbn, publisher, year, total_copies = 1, description, location, language = 'English', pages } = req.body;
  if (!title || !author) return res.json({ success: false, message: 'Title and author are required' });
  const db = getDb();
  try {
    const result = db.prepare('INSERT INTO Books (title,author,genre,isbn,publisher,year,total_copies,available_copies,description,location,language,pages,added_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run([title, author, genre || null, isbn || null, publisher || null, year || null, total_copies, total_copies, description || null, location || null, language, pages || null, req.user.user_id]);
    try { db.prepare('INSERT INTO ActivityLogs (user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)').run([req.user.user_id, 'ADD_BOOK', 'book', result.lastInsertRowid, `Added: ${title}`]); } catch(e) {}
    res.json({ success: true, message: 'Book added successfully', book: db.prepare('SELECT * FROM Books WHERE book_id=?').get([result.lastInsertRowid]) });
  } catch (e) {
    res.json({ success: false, message: e.message.includes('UNIQUE') ? 'ISBN already exists' : e.message });
  }
});

router.put('/:id', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const book = db.prepare('SELECT * FROM Books WHERE book_id=?').get([req.params.id]);
  if (!book) return res.json({ success: false, message: 'Book not found' });
  const { title = book.title, author = book.author, genre = book.genre, isbn = book.isbn, publisher = book.publisher, year = book.year, total_copies = book.total_copies, description = book.description, location = book.location, language = book.language, pages = book.pages } = req.body;
  const newTotal = parseInt(total_copies) || book.total_copies;
  const diff = newTotal - book.total_copies;
  const newAvail = Math.max(0, book.available_copies + diff);
  db.prepare('UPDATE Books SET title=?,author=?,genre=?,isbn=?,publisher=?,year=?,total_copies=?,available_copies=?,description=?,location=?,language=?,pages=?,updated_at=CURRENT_TIMESTAMP WHERE book_id=?')
    .run([title, author, genre, isbn, publisher, year, newTotal, newAvail, description, location, language, pages, req.params.id]);
  try { db.prepare('INSERT INTO ActivityLogs (user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)').run([req.user.user_id, 'UPDATE_BOOK', 'book', req.params.id, `Updated: ${title}`]); } catch(e) {}
  res.json({ success: true, message: 'Book updated', book: db.prepare('SELECT * FROM Books WHERE book_id=?').get([req.params.id]) });
});

router.delete('/:id', authenticateToken, requireRole('admin', 'librarian'), (req, res) => {
  const db = getDb();
  const active = db.prepare("SELECT COUNT(*) as c FROM BorrowRecords WHERE book_id=? AND status='borrowed'").get([req.params.id]).c;
  if (active > 0) return res.json({ success: false, message: 'Cannot delete: book is currently borrowed' });
  const book = db.prepare('SELECT title FROM Books WHERE book_id=?').get([req.params.id]);
  db.prepare('DELETE FROM Books WHERE book_id=?').run([req.params.id]);
  try { db.prepare('INSERT INTO ActivityLogs (user_id,action,entity_type,entity_id,details) VALUES (?,?,?,?,?)').run([req.user.user_id, 'DELETE_BOOK', 'book', req.params.id, `Deleted: ${book?.title}`]); } catch(e) {}
  res.json({ success: true, message: 'Book deleted successfully' });
});

module.exports = router;
