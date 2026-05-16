const { Database } = require('node-sqlite3-wasm');
const fs = require("fs");
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, '..', 'library.db');
let db;

function getDb() {
  if (!db) {
    // Clean up stale lock directory left by crashed processes
    try { fs.rmSync(DB_PATH + '.lock', { recursive: true, force: true }); } catch(e) {}
    db = new Database(DB_PATH);
    db.exec('PRAGMA foreign_keys=ON;');
  }
  return db;
}

function initDb() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('admin','librarian','student')),
      full_name TEXT NOT NULL,
      student_id TEXT UNIQUE,
      phone TEXT,
      address TEXT,
      profile_picture TEXT DEFAULT NULL,
      is_verified INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      remember_token TEXT,
      reset_token TEXT,
      reset_token_expiry INTEGER,
      otp_code TEXT,
      otp_expiry INTEGER,
      last_login TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Books (
      book_id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      genre TEXT,
      isbn TEXT UNIQUE,
      publisher TEXT,
      year INTEGER,
      total_copies INTEGER DEFAULT 1,
      available_copies INTEGER DEFAULT 1,
      description TEXT,
      cover_url TEXT,
      location TEXT,
      language TEXT DEFAULT 'English',
      pages INTEGER,
      rating REAL DEFAULT 0,
      borrow_count INTEGER DEFAULT 0,
      added_by INTEGER REFERENCES Users(user_id),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Members (
      member_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES Users(user_id) ON DELETE CASCADE,
      library_card_number TEXT UNIQUE NOT NULL,
      member_type TEXT DEFAULT 'student' CHECK(member_type IN ('student','faculty','premium','standard')),
      department TEXT,
      semester TEXT,
      join_date TEXT DEFAULT CURRENT_DATE,
      membership_expiry TEXT,
      max_books INTEGER DEFAULT 3,
      is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS BorrowRecords (
      record_id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES Books(book_id),
      member_id INTEGER NOT NULL REFERENCES Members(member_id),
      borrow_date TEXT DEFAULT CURRENT_DATE,
      due_date TEXT NOT NULL,
      return_date TEXT,
      fine REAL DEFAULT 0.0,
      fine_paid INTEGER DEFAULT 0,
      status TEXT DEFAULT 'borrowed' CHECK(status IN ('borrowed','returned','overdue','lost')),
      issued_by INTEGER REFERENCES Users(user_id),
      returned_by INTEGER REFERENCES Users(user_id),
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Reservations (
      reservation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES Books(book_id),
      member_id INTEGER NOT NULL REFERENCES Members(member_id),
      reserved_date TEXT DEFAULT CURRENT_DATE,
      expiry_date TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','fulfilled','cancelled','expired')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Wishlist (
      wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES Books(book_id),
      member_id INTEGER NOT NULL REFERENCES Members(member_id),
      added_date TEXT DEFAULT CURRENT_DATE,
      UNIQUE(book_id, member_id)
    );

    CREATE TABLE IF NOT EXISTS Payments (
      payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_id INTEGER REFERENCES BorrowRecords(record_id),
      member_id INTEGER REFERENCES Members(member_id),
      amount REAL NOT NULL,
      payment_type TEXT DEFAULT 'fine' CHECK(payment_type IN ('fine','membership','other')),
      payment_method TEXT DEFAULT 'cash' CHECK(payment_method IN ('cash','card','online','jazzcash','easypaisa')),
      transaction_id TEXT,
      status TEXT DEFAULT 'completed' CHECK(status IN ('pending','completed','failed','refunded')),
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES Users(user_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info' CHECK(type IN ('info','warning','success','danger','overdue','reminder')),
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ActivityLogs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES Users(user_id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      details TEXT,
      ip_address TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS SystemSettings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Default settings
  const settings = [
    ['fine_per_day', '5', 'Fine amount in PKR per overdue day'],
    ['loan_period_days', '14', 'Default loan period in days'],
    ['max_books_per_member', '3', 'Maximum books a member can borrow'],
    ['library_name', 'National University Library', 'Library display name'],
    ['currency', 'PKR', 'Currency symbol'],
  ];
  const insSetting = db.prepare('INSERT OR IGNORE INTO SystemSettings (key,value,description) VALUES (?,?,?)');
  for (const s of settings) insSetting.run(s);

  // Seed only if empty
  const userCount = db.prepare('SELECT COUNT(*) as c FROM Users').get().c;
  if (userCount > 0) {
    console.log('✅ Database ready');
    return db;
  }

  // Admin user
  const adminHash = bcrypt.hashSync('Admin@1234', 12);
  const admin = db.prepare(`INSERT INTO Users (username,email,password_hash,role,full_name,is_verified,is_active) VALUES (?,?,?,?,?,1,1)`)
    .run(['admin', 'admin@library.edu.pk', adminHash, 'admin', 'System Administrator']);

  // Librarian user
  const libHash = bcrypt.hashSync('Lib@1234', 12);
  const lib = db.prepare(`INSERT INTO Users (username,email,password_hash,role,full_name,phone,is_verified,is_active) VALUES (?,?,?,?,?,?,1,1)`)
    .run(['librarian', 'librarian@library.edu.pk', libHash, 'librarian', 'Ahmed Raza Khan', '0300-1234567']);

  // Books
  const books = [
    ['The Alchemist','Paulo Coelho','Fiction','978-0062315007','HarperOne',1988,3,3,'A shepherd boy travels from Spain to Egypt in search of treasure.',208],
    ['Clean Code','Robert C. Martin','Technology','978-0132350884','Prentice Hall',2008,2,2,'A handbook of agile software craftsmanship.',464],
    ['Atomic Habits','James Clear','Self-Help','978-0735211292','Avery',2018,4,4,'An easy & proven way to build good habits & break bad ones.',320],
    ['1984','George Orwell','Dystopian','978-0451524935','Signet Classic',1949,2,2,'A dystopian social science fiction novel.',328],
    ['Python Crash Course','Eric Matthes','Technology','978-1593279288','No Starch Press',2019,3,3,'A hands-on, project-based introduction to programming.',544],
    ['Sapiens','Yuval Noah Harari','History','978-0062316097','Harper',2011,2,2,'A brief history of humankind.',443],
    ['Rich Dad Poor Dad','Robert Kiyosaki','Finance','978-1612680194','Plata Publishing',1997,3,3,'What the rich teach their kids about money.',207],
    ['The Great Gatsby','F. Scott Fitzgerald','Classic','978-0743273565','Scribner',1925,2,2,'A novel about the American dream in the Roaring Twenties.',180],
    ['Think and Grow Rich','Napoleon Hill','Self-Help','978-1585424337','BN Publishing',1937,2,2,'Classic self-help book on achieving personal success.',238],
    ['Introduction to Algorithms','Thomas H. Cormen','Technology','978-0262033848','MIT Press',2009,2,2,'Comprehensive textbook on algorithms and data structures.',1292],
    ['Zero to One','Peter Thiel','Business','978-0804139021','Crown Business',2014,3,3,'Notes on startups, or how to build the future.',224],
    ['The Power of Now','Eckhart Tolle','Spirituality','978-1577314806','New World Library',1997,2,2,'A guide to spiritual enlightenment.',236],
  ];
  const insBook = db.prepare('INSERT OR IGNORE INTO Books (title,author,genre,isbn,publisher,year,total_copies,available_copies,description,pages,added_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  for (const b of books) insBook.run([...b, admin.lastInsertRowid]);

  // Students
  const students = [
    ['ali_hassan','ali@student.edu.pk','Ali Hassan','21-BSCS-001','0300-1111111'],
    ['sara_khan','sara@student.edu.pk','Sara Khan','21-BSCS-002','0301-2222222'],
    ['usman_ahmed','usman@student.edu.pk','Usman Ahmed','22-BSCS-003','0302-3333333'],
    ['fatima_malik','fatima@student.edu.pk','Fatima Malik','22-BSCS-004','0303-4444444'],
  ];
  const studentHash = bcrypt.hashSync('Student@1234', 12);
  const insUser = db.prepare('INSERT OR IGNORE INTO Users (username,email,password_hash,role,full_name,student_id,phone,is_verified,is_active) VALUES (?,?,?,?,?,?,?,1,1)');
  const insMember = db.prepare("INSERT OR IGNORE INTO Members (user_id,library_card_number,member_type,department,semester) VALUES (?,?,'student','Computer Science','6th')");

  const memberIds = [];
  for (let i = 0; i < students.length; i++) {
    const s = students[i];
    const u = insUser.run([s[0], s[1], studentHash, 'student', s[2], s[3], s[4]]);
    const uid = u.lastInsertRowid;
    const card = `LIB-${String(2024001 + i).padStart(7, '0')}`;
    const m = insMember.run([uid, card]);
    memberIds.push(m.lastInsertRowid);
  }

  // Sample borrow records
  const past = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().split('T')[0]; };
  const future = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().split('T')[0]; };
  const insBorrow = db.prepare('INSERT INTO BorrowRecords (book_id,member_id,borrow_date,due_date,return_date,fine,fine_paid,status,issued_by) VALUES (?,?,?,?,?,?,?,?,?)');

  if (memberIds.length >= 3) {
    insBorrow.run([1, memberIds[0], past(20), past(6), past(2), 20, 1, 'returned', lib.lastInsertRowid]);
    insBorrow.run([2, memberIds[0], past(5), future(9), null, 0, 0, 'borrowed', lib.lastInsertRowid]);
    insBorrow.run([3, memberIds[1], past(25), past(11), null, 55, 0, 'borrowed', lib.lastInsertRowid]);
    insBorrow.run([4, memberIds[1], past(3), future(11), null, 0, 0, 'borrowed', lib.lastInsertRowid]);
    insBorrow.run([5, memberIds[2], past(10), future(4), null, 0, 0, 'borrowed', lib.lastInsertRowid]);
    db.exec('UPDATE Books SET available_copies = available_copies - 1 WHERE book_id IN (2,4,5)');
    db.exec('UPDATE Books SET available_copies = 0, borrow_count = borrow_count + 1 WHERE book_id = 3');
    db.exec('UPDATE Books SET borrow_count = borrow_count + 1 WHERE book_id IN (1,2,4,5)');
    db.prepare('INSERT INTO Payments (record_id,member_id,amount,payment_type,payment_method,status) VALUES (?,?,?,?,?,?)')
      .run([1, memberIds[0], 20, 'fine', 'cash', 'completed']);
  }

  console.log('✅ Database seeded successfully');
  return db;
}

module.exports = { getDb, initDb };
