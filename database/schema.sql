-- LibraryOS Database Schema
-- SQLite — Generated for BSCS Database Systems Project
-- Run: sqlite3 library.db < schema.sql

PRAGMA foreign_keys = ON;

-- ─── USERS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Users (
  user_id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username           TEXT    UNIQUE NOT NULL,
  email              TEXT    UNIQUE NOT NULL,
  password_hash      TEXT    NOT NULL,
  role               TEXT    NOT NULL DEFAULT 'student'
                             CHECK(role IN ('admin','librarian','student')),
  full_name          TEXT    NOT NULL,
  student_id         TEXT    UNIQUE,
  phone              TEXT,
  address            TEXT,
  profile_picture    TEXT    DEFAULT NULL,
  is_verified        INTEGER DEFAULT 0,
  is_active          INTEGER DEFAULT 1,
  remember_token     TEXT,
  reset_token        TEXT,
  reset_token_expiry INTEGER,
  otp_code           TEXT,
  otp_expiry         INTEGER,
  last_login         TEXT,
  created_at         TEXT    DEFAULT CURRENT_TIMESTAMP,
  updated_at         TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── BOOKS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Books (
  book_id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title            TEXT    NOT NULL,
  author           TEXT    NOT NULL,
  genre            TEXT,
  isbn             TEXT    UNIQUE,
  publisher        TEXT,
  year             INTEGER,
  total_copies     INTEGER DEFAULT 1,
  available_copies INTEGER DEFAULT 1,
  description      TEXT,
  cover_url        TEXT,
  location         TEXT,
  language         TEXT    DEFAULT 'English',
  pages            INTEGER,
  rating           REAL    DEFAULT 0,
  borrow_count     INTEGER DEFAULT 0,
  added_by         INTEGER REFERENCES Users(user_id),
  created_at       TEXT    DEFAULT CURRENT_TIMESTAMP,
  updated_at       TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── MEMBERS ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Members (
  member_id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id            INTEGER UNIQUE REFERENCES Users(user_id) ON DELETE CASCADE,
  library_card_number TEXT   UNIQUE NOT NULL,
  member_type        TEXT   DEFAULT 'student'
                            CHECK(member_type IN ('student','faculty','premium','standard')),
  department         TEXT,
  semester           TEXT,
  join_date          TEXT   DEFAULT CURRENT_DATE,
  membership_expiry  TEXT,
  max_books          INTEGER DEFAULT 3,
  is_active          INTEGER DEFAULT 1
);

-- ─── BORROW RECORDS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS BorrowRecords (
  record_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id      INTEGER NOT NULL REFERENCES Books(book_id),
  member_id    INTEGER NOT NULL REFERENCES Members(member_id),
  borrow_date  TEXT    DEFAULT CURRENT_DATE,
  due_date     TEXT    NOT NULL,
  return_date  TEXT,
  fine         REAL    DEFAULT 0.0,
  fine_paid    INTEGER DEFAULT 0,
  status       TEXT    DEFAULT 'borrowed'
               CHECK(status IN ('borrowed','returned','overdue','lost')),
  issued_by    INTEGER REFERENCES Users(user_id),
  returned_by  INTEGER REFERENCES Users(user_id),
  notes        TEXT,
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── RESERVATIONS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Reservations (
  reservation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id        INTEGER NOT NULL REFERENCES Books(book_id),
  member_id      INTEGER NOT NULL REFERENCES Members(member_id),
  reserved_date  TEXT    DEFAULT CURRENT_DATE,
  expiry_date    TEXT,
  status         TEXT    DEFAULT 'pending'
                 CHECK(status IN ('pending','fulfilled','cancelled','expired')),
  created_at     TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── WISHLIST ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Wishlist (
  wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id     INTEGER NOT NULL REFERENCES Books(book_id),
  member_id   INTEGER NOT NULL REFERENCES Members(member_id),
  added_date  TEXT    DEFAULT CURRENT_DATE,
  UNIQUE(book_id, member_id)
);

-- ─── PAYMENTS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Payments (
  payment_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id      INTEGER REFERENCES BorrowRecords(record_id),
  member_id      INTEGER REFERENCES Members(member_id),
  amount         REAL    NOT NULL,
  payment_type   TEXT    DEFAULT 'fine'
                 CHECK(payment_type IN ('fine','membership','other')),
  payment_method TEXT    DEFAULT 'cash'
                 CHECK(payment_method IN ('cash','card','online','jazzcash','easypaisa')),
  transaction_id TEXT,
  status         TEXT    DEFAULT 'completed'
                 CHECK(status IN ('pending','completed','failed','refunded')),
  notes          TEXT,
  created_at     TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── NOTIFICATIONS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS Notifications (
  notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER REFERENCES Users(user_id) ON DELETE CASCADE,
  title           TEXT    NOT NULL,
  message         TEXT    NOT NULL,
  type            TEXT    DEFAULT 'info'
                  CHECK(type IN ('info','warning','success','danger','overdue','reminder')),
  is_read         INTEGER DEFAULT 0,
  created_at      TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── ACTIVITY LOGS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ActivityLogs (
  log_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES Users(user_id),
  action      TEXT    NOT NULL,
  entity_type TEXT,
  entity_id   INTEGER,
  details     TEXT,
  ip_address  TEXT,
  created_at  TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- ─── SYSTEM SETTINGS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS SystemSettings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ─── DEFAULT SETTINGS ────────────────────────────────────────────
INSERT OR IGNORE INTO SystemSettings (key, value, description) VALUES
  ('fine_per_day',         '5',                        'Fine amount in PKR per overdue day'),
  ('loan_period_days',     '14',                       'Default loan period in days'),
  ('max_books_per_member', '3',                        'Maximum books a member can borrow'),
  ('library_name',         'National University Library', 'Library display name'),
  ('currency',             'PKR',                      'Currency symbol');

-- ─── INDEXES FOR PERFORMANCE ─────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_books_title   ON Books(title);
CREATE INDEX IF NOT EXISTS idx_books_author  ON Books(author);
CREATE INDEX IF NOT EXISTS idx_books_genre   ON Books(genre);
CREATE INDEX IF NOT EXISTS idx_borrow_member ON BorrowRecords(member_id);
CREATE INDEX IF NOT EXISTS idx_borrow_book   ON BorrowRecords(book_id);
CREATE INDEX IF NOT EXISTS idx_borrow_status ON BorrowRecords(status);
CREATE INDEX IF NOT EXISTS idx_borrow_due    ON BorrowRecords(due_date);
CREATE INDEX IF NOT EXISTS idx_notif_user    ON Notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_user     ON ActivityLogs(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_action   ON ActivityLogs(action);
