# 📚 LibraryOS — Modern Library Management System

A complete, production-grade web application for university library management. Built as a BSCS Database Systems project with a professional tech stack, role-based access, full-featured dashboards, and advanced features.

---

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy environment config
cp .env.example .env

# 3. Start the server
npm start

# 4. Open in browser
open http://localhost:3000
```

**Default credentials:**

| Role      | Username    | Password      |
|-----------|-------------|---------------|
| Admin     | `admin`     | `Admin@1234`  |
| Librarian | `librarian` | `Lib@1234`    |
| Student   | `ali_hassan`| `Student@1234`|

---

## 🏗️ Tech Stack

| Layer     | Technology                          |
|-----------|-------------------------------------|
| Runtime   | Node.js v18+                        |
| Framework | Express.js 4                        |
| Database  | SQLite (node-sqlite3-wasm)          |
| Auth      | JWT + bcryptjs                      |
| Frontend  | Vanilla HTML/CSS/JS (multi-page)    |
| Charts    | Chart.js 4                          |
| Security  | express-rate-limit, CORS, Helmet    |

---

## 📁 Project Structure

```
lms/
├── server.js               # Express entry point
├── .env                    # Environment variables
├── database/
│   └── db.js               # SQLite schema, seed data, getDb()
├── middleware/
│   └── auth.js             # JWT verify, requireRole, optionalAuth
├── routes/
│   ├── auth.js             # Login, register, OTP, forgot/reset password
│   ├── books.js            # Book CRUD, search, genres, stats
│   ├── members.js          # Member CRUD, history, stats
│   ├── borrow.js           # Issue/return, overdue, fine calc, my-borrows
│   ├── admin.js            # Dashboard, users, settings, reports, notifications
│   └── profile.js          # Profile update, picture upload
└── public/
    ├── index.html          # Login / Register / OTP / Forgot password
    ├── css/
    │   └── dashboard.css   # Shared dark-theme dashboard styles
    ├── js/
    │   └── dashboard.js    # Shared utilities: API calls, toast, charts
    ├── pages/
    │   ├── admin-dashboard.html      # Full admin panel
    │   ├── librarian-dashboard.html  # Librarian operations panel
    │   ├── student-dashboard.html    # Student portal
    │   └── reset-password.html       # Password reset page
    └── uploads/            # Profile picture uploads (auto-created)
```

---

## 🗄️ Database Schema

### Tables

| Table          | Description                                      |
|----------------|--------------------------------------------------|
| `Users`        | Auth accounts — admin, librarian, student        |
| `Books`        | Full book catalog with copies & borrow tracking  |
| `Members`      | Library membership linked to Users               |
| `BorrowRecords`| Issue/return history with fine tracking          |
| `Reservations` | Book reservation queue (7-day hold)              |
| `Wishlist`     | Student wishlist per book                        |
| `Payments`     | Fine & membership payment records                |
| `Notifications`| Per-user notification inbox                      |
| `ActivityLogs` | Full audit trail of all actions                  |
| `SystemSettings`| Key-value config (fine rate, loan period, etc.) |

### Key Relationships
```
Users ──< Members ──< BorrowRecords >── Books
                  ──< Reservations  >── Books
                  ──< Wishlist      >── Books
BorrowRecords ──< Payments
Users ──< Notifications
Users ──< ActivityLogs
```

---

## 🔐 Authentication System

| Feature                   | Implemented |
|---------------------------|-------------|
| JWT access tokens          | ✅          |
| bcrypt password hashing    | ✅ (cost 12)|
| Role-based authorization   | ✅          |
| Email + OTP verification   | ✅          |
| Remember Me (30-day token) | ✅          |
| Forgot password + token    | ✅          |
| Password reset             | ✅          |
| Change password            | ✅          |
| Rate limiting (auth)       | ✅          |
| Account enable/disable     | ✅          |

---

## 📡 API Reference

### Auth — `/api/auth`

| Method | Endpoint               | Auth | Description            |
|--------|------------------------|------|------------------------|
| POST   | `/login`               | No   | Login, returns JWT     |
| POST   | `/register`            | No   | Register + OTP         |
| POST   | `/verify-otp`          | No   | Verify email OTP       |
| POST   | `/forgot-password`     | No   | Request reset token    |
| POST   | `/reset-password`      | No   | Reset with token       |
| GET    | `/me`                  | JWT  | Get current user       |
| POST   | `/change-password`     | JWT  | Change own password    |

### Books — `/api/books`

| Method | Endpoint          | Auth            | Description               |
|--------|-------------------|-----------------|---------------------------|
| GET    | `/`               | No              | List with search/filters  |
| GET    | `/genres`         | No              | All genres list           |
| GET    | `/stats`          | JWT             | Book statistics           |
| GET    | `/:id`            | No              | Single book detail        |
| POST   | `/`               | Admin/Librarian | Add new book              |
| PUT    | `/:id`            | Admin/Librarian | Update book               |
| DELETE | `/:id`            | Admin/Librarian | Delete book               |

### Members — `/api/members`

| Method | Endpoint   | Auth            | Description            |
|--------|------------|-----------------|------------------------|
| GET    | `/`        | Admin/Librarian | All members + search   |
| GET    | `/:id`     | JWT             | Member + borrow history|
| PUT    | `/:id`     | Admin/Librarian | Update member details  |
| DELETE | `/:id`     | Admin           | Delete member          |

### Borrow — `/api/borrow`

| Method | Endpoint    | Auth            | Description              |
|--------|-------------|-----------------|--------------------------|
| GET    | `/`         | Admin/Librarian | All records with filters |
| GET    | `/my`       | Student JWT     | Own borrow records       |
| GET    | `/overdue`  | Admin/Librarian | Overdue books list       |
| GET    | `/stats`    | JWT             | Borrow statistics        |
| POST   | `/issue`    | Admin/Librarian | Issue a book             |
| POST   | `/return`   | Admin/Librarian | Return a book            |

### Admin — `/api/admin`

| Method | Endpoint                        | Auth            | Description            |
|--------|---------------------------------|-----------------|------------------------|
| GET    | `/dashboard`                    | Admin/Librarian | Full dashboard stats   |
| GET    | `/users`                        | Admin           | All users list         |
| POST   | `/users`                        | Admin           | Create user            |
| PUT    | `/users/:id`                    | Admin           | Update user role/status|
| DELETE | `/users/:id`                    | Admin           | Delete user            |
| GET    | `/settings`                     | Admin           | System settings        |
| PUT    | `/settings`                     | Admin           | Update settings        |
| GET    | `/logs`                         | Admin           | Activity audit logs    |
| GET    | `/reports`                      | Admin/Librarian | Analytics reports      |
| POST   | `/notifications/broadcast`      | Admin/Librarian | Broadcast notification |
| GET    | `/notifications`                | JWT             | My notifications       |
| PUT    | `/notifications/read`           | JWT             | Mark all read          |
| POST   | `/reservations`                 | Student JWT     | Reserve a book         |
| POST   | `/wishlist`                     | Student JWT     | Add to wishlist        |
| GET    | `/wishlist`                     | Student JWT     | Get my wishlist        |
| DELETE | `/wishlist/:book_id`            | Student JWT     | Remove from wishlist   |

### Profile — `/api/profile`

| Method | Endpoint    | Auth | Description            |
|--------|-------------|------|------------------------|
| PUT    | `/`         | JWT  | Update profile info    |
| POST   | `/picture`  | JWT  | Upload profile picture |

---

## 👤 Dashboards

### Admin Dashboard
- 📊 Stats: Total books, members, borrows, overdue, revenue
- 📈 Charts: Monthly borrow trend (line), genre distribution (doughnut)
- ⚠️ Overdue alert table with fine amounts
- 🕐 Live activity feed
- 📖 Full book CRUD (add, edit, delete)
- 👥 Member management with borrow history modal
- 🔄 Issue & return panel
- 🛡️ User & role management (enable/disable/delete)
- 📊 Advanced reports: top borrowed, genre popularity, member activity, monthly revenue
- 💳 Payment history
- 🔔 Broadcast notifications (all / students / overdue)
- 📋 Full activity audit log
- ⚙️ System settings (fine rate, loan period, max books, currency)

### Librarian Dashboard
- 📊 Quick stats & trend chart
- 📤 Issue book panel with live member + book lookup
- 📥 Return panel with active borrows list (click-to-fill)
- ⚠️ Overdue management with one-click reminders
- 📖 Book catalog with quick-issue button
- 👥 Member lookup with history modal
- 📊 Library reports

### Student Dashboard
- 🏠 Home: active borrows with countdown, popular books
- 📖 My Books: current borrowings with due-date urgency cards
- ❤️ Wishlist: save books, check availability, reserve
- 🕐 History: full borrow history with stats and chart
- 🔍 Catalog: full book browser with search, genre filter, sort
- 📚 Book detail modal: reserve, wishlist toggle
- 👤 Profile: edit info, change password, activity chart

---

## ⚙️ System Settings (Admin Panel)

| Key                    | Default | Description                      |
|------------------------|---------|----------------------------------|
| `fine_per_day`         | 5       | PKR fine per overdue day         |
| `loan_period_days`     | 14      | Default borrow period in days    |
| `max_books_per_member` | 3       | Max simultaneous borrows         |
| `library_name`         | —       | Library display name             |
| `currency`             | PKR     | Currency symbol                  |

---

## 🛡️ Security Features

- **JWT** — HS256 signed tokens, configurable expiry
- **bcrypt** — Password hashing with cost factor 12
- **Rate limiting** — 300 req/15 min globally, 30 req/15 min on auth routes
- **Role-based guards** — middleware on every protected route
- **SQL injection protection** — parameterized queries throughout (no string interpolation)
- **CORS** — configurable allowed origins
- **Input validation** — server-side on all POST/PUT routes
- **Foreign keys** — enforced at DB level
- **Stale lock cleanup** — auto-removes db.lock on startup

---

## 💡 Features Implemented

| Feature                        | Status |
|-------------------------------|--------|
| Multi-role auth system         | ✅     |
| OTP email verification         | ✅     |
| Forgot / reset password        | ✅     |
| Remember me                    | ✅     |
| Book CRUD + search + filters   | ✅     |
| Borrow & return system         | ✅     |
| Auto fine calculation (PKR 5/d)| ✅     |
| Overdue detection & alerts     | ✅     |
| Member management              | ✅     |
| Book reservations (7-day hold) | ✅     |
| Wishlist                       | ✅     |
| Broadcast notifications        | ✅     |
| Activity audit logs            | ✅     |
| Analytics charts               | ✅     |
| Dark / light mode toggle       | ✅     |
| Mobile responsive design       | ✅     |
| Profile picture upload         | ✅     |
| Payment tracking               | ✅     |
| Genre-based browsing           | ✅     |
| Student borrow history         | ✅     |
| Admin system settings          | ✅     |

---

## 🌐 Deployment

### Local
```bash
npm start          # production
npm run dev        # with nodemon auto-restart
```

### Environment Variables (`.env`)
```
PORT=3000
JWT_SECRET=your_long_random_secret_here
NODE_ENV=production
```

### Production Checklist
- [ ] Change `JWT_SECRET` to a long random string
- [ ] Set `NODE_ENV=production`
- [ ] Configure a reverse proxy (nginx)
- [ ] Set up HTTPS / SSL certificate
- [ ] Configure email SMTP for real OTP delivery
- [ ] Set up automated DB backups
- [ ] Restrict CORS `origin` to your domain

---

## 🧪 Test Data

| Account       | Password       | Role      |
|---------------|----------------|-----------|
| admin         | Admin@1234     | Admin     |
| librarian     | Lib@1234       | Librarian |
| ali_hassan    | Student@1234   | Student   |
| sara_khan     | Student@1234   | Student   |
| usman_ahmed   | Student@1234   | Student   |
| fatima_malik  | Student@1234   | Student   |

**Pre-loaded:** 12 books · 4 student members · 5 borrow records · 1 payment record

---

## 👨‍💻 Author

**BSCS Database Systems Project**  
Built with ❤️ using Node.js + Express + SQLite + Vanilla JS
