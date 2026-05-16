require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { initDb } = require('./database/db');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: '*', methods: ['GET','POST','PUT','DELETE'], allowedHeaders: ['Content-Type','Authorization'] }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const limiter = rateLimit({ windowMs: 15*60*1000, max: 300, message: { success: false, message: 'Too many requests' } });
const authLimiter = rateLimit({ windowMs: 15*60*1000, max: 30, message: { success: false, message: 'Too many auth attempts' } });
app.use('/api/', limiter);
app.use('/api/auth/', authLimiter);

fs.mkdirSync(path.join(__dirname, 'public', 'uploads'), { recursive: true });

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/books', require('./routes/books'));
app.use('/api/members', require('./routes/members'));
app.use('/api/borrow', require('./routes/borrow'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/profile', require('./routes/profile'));

app.get('/api/health', (req, res) => res.json({ success: true, status: 'LMS API running', time: new Date().toISOString() }));

app.get(/^(?!\/api).*$/, (req, res) => {
  const file = req.path.includes('.') ? path.join(__dirname, 'public', req.path) : path.join(__dirname, 'public', 'index.html');
  res.sendFile(fs.existsSync(file) ? file : path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: err.message || 'Internal server error' });
});

initDb();
app.listen(PORT, () => {
  console.log(`\n🚀 Library Management System`);
  console.log(`📚 Server: http://localhost:${PORT}`);
  console.log(`\n📋 Credentials:`);
  console.log(`   Admin:     admin / Admin@1234`);
  console.log(`   Librarian: librarian / Lib@1234`);
  console.log(`   Student:   ali_hassan / Student@1234\n`);
});

module.exports = app;
