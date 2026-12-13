# ZPPSU Supply Section DocuTrack
### PR & PO Desk & Release Tracking System

A full-stack, cross-platform physical document tracking system built for the **Zamboanga Peninsula Polytechnic State University (ZPPSU) — Supply Section**. DocuTrack tracks Purchase Requests (PR) and Purchase Orders (PO) across active **Tables & Desks (`TBL-XX`)**, **Open File Racks (`RCK-XX`)**, temporary **Borrows**, and **Official Releases** to university offices—with strict role-based access control, approval queues, full audit logging, and JSON disaster-recovery backups.

---

## Live Deployment & Submission Package

| Component | Platform / Artifact | Link / Details |
| :--- | :--- | :--- |
| **Submission PDF (All-in-One)** | Charter, SRS/UML, ADD, Tests, Coverage, RTM, Deploy Guide & Retrospective | [`docs/ZPPSU_DocuTrack_Final_Submission_Package.pdf`](docs/ZPPSU_DocuTrack_Final_Submission_Package.pdf) |
| **Database & Migration Guide** | Schema ERD, 11 Laravel Migrations, Seeding & Backup/Restore | [`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md) |
| **REST API Backend** | Laravel 12 + MySQL on Railway | `https://docutrack-production-25889182.up.railway.app/api` |
| **Web Portal** | React 19 + Vite 8 + Tailwind CSS 4 on Vercel | Deployed from `/docutrack-web` (`main` branch) |
| **Android Mobile App (`.apk`)** | React Native + Expo (`edu.zppsu.docutrack`, v1.1.0) | [Expo EAS Build v1.1.0](https://expo.dev/accounts/wyuejinx/projects/docutrack-mobile/builds/85d37487-9510-4c44-b8e2-59504240bed4) |
| **Source Repository** | GitHub Monorepo | `https://github.com/wyuejinx/docutrack` |

---

## Repository Structure

```text
DocuTrack/
├── docutrack-api/           # Laravel 12 REST API (PHP 8.2+/8.3, Sanctum, MySQL/SQLite)
│   ├── app/Http/Controllers/ # 9 REST Controllers (Auth, Documents, Locations, Logs, Requests, Reports, Backup, Users, Settings)
│   ├── app/Models/           # 7 Eloquent Models + runtime schema guards
│   ├── database/migrations/  # 11 versioned Laravel schema & normalization migrations
│   ├── database/seeders/     # DatabaseSeeder.php (default accounts & initial location)
│   ├── tests/                # 18 automated PHPUnit Unit & Feature tests (109 assertions)
│   └── Dockerfile            # Production container image for Railway
├── docutrack-web/           # React 19 + Vite 8 + Tailwind CSS 4 PWA Web App (Vercel)
│   ├── public/               # ZPPSU logo, manifest.webmanifest, favicons
│   └── src/                  # App.jsx, LandingPage.jsx, responsive light/dark UI
├── docutrack-mobile/        # React Native + Expo Android App (zero extra native UI deps)
│   ├── assets/               # ZPPSU crest, adaptive icons, Lucide-matched eye toggle PNGs
│   ├── src/styles.js         # Shared theme & Web-parity mobile stylesheets
│   ├── App.js                # Full role-aware mobile portal + General Settings + Backup/Restore
│   ├── app.json & eas.json   # Expo & EAS Android APK configuration (v1.1.0 / versionCode 2)
├── docs/                    # Final Submission PDF, HTML source, and Database Setup Guide
├── .easignore               # Excludes backend/web folders from EAS mobile builds
└── README.md                # This file
```

---

## Stakeholder Roles & Permissions (RBAC)

| Capability | Supply Head (`admin`) | Supply Officer (`supply_officer`) | Supply Staff (`supply_staff`) |
| :--- | :---: | :---: | :---: |
| Multi-Field PR/PO Search & Document Details | Yes | Yes | Yes |
| Record / Edit PR & PO Documents | Yes | Yes | No (Blocked `403`) |
| Add / Edit Tables, Trays & Open Racks | Yes | Yes | Request Only |
| Permanently Delete Tables / Racks | Yes | No (Blocked `403`) | No (Blocked `403`) |
| Direct Borrow / Official Release / Return | Yes | Yes | Request Only |
| Submit Borrow / Release / Relocation / New Table Requests | — | — | Yes |
| Approve / Reject Staff Requests | Yes | Yes | No (Blocked `403`) |
| Relocation Lock Enforcement (Blocked when Borrowed/Released) | Enforced | Enforced | Enforced |
| Reports, Borrowed Oversight & Audit Trail | Yes | Yes | No (Blocked `403`) |
| Manage & Approve Stakeholder Accounts | Yes | No | No |
| Self-Service Password Update (`PUT /api/account/password`) | Yes | Yes | Yes |
| Global System Settings (Institution, Prefixes, Policies) | Edit & Reset | Read-Only | Read-Only |
| Database JSON Backup Export & Safe Restore | Yes | No (Blocked `403`) | No (Blocked `403`) |

---

## Local Setup & Running the System

### Prerequisites
- **PHP 8.2+** with `pdo_mysql`, `pdo_sqlite`, `mbstring`, `openssl` and **Composer 2+**
- **MySQL 8.0+ / MariaDB** (e.g., XAMPP / Laragon)
- **Node.js 20+** and **npm 10+**
- **Expo Go** on Android (or EAS CLI for `.apk` builds)

### 1. Backend API & Database Setup (`docutrack-api`)

```powershell
cd docutrack-api
composer install
Copy-Item .env.example .env
php artisan key:generate
```

Configure your MySQL database in `docutrack-api/.env`:
```env
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=docutrack_db
DB_USERNAME=root
DB_PASSWORD=
```

Create `docutrack_db` in phpMyAdmin or MySQL, then run migrations and seed initial accounts:
```powershell
php artisan migrate
php artisan docutrack:ensure-accounts
php artisan serve --host=0.0.0.0 --port=8000
```
> For full table definitions, ERD, and phpMyAdmin setup instructions, see [`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md).

**Default Bootstrap Admin Account (seeded automatically when no admin exists):**
- **Email:** `admin@docutrack.local`
- **Password:** `admin123` (change immediately under **General Settings → My Password**)

### 2. Web Portal (`docutrack-web`)

```powershell
cd docutrack-web
npm install
```

Create `docutrack-web/.env` (optional; defaults to local `http://127.0.0.1:8000/api` or set your Railway API):
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api
```

Start the dev server or build for production:
```powershell
npm run dev       # Local dev server (http://localhost:5173)
npm run build     # Production bundle (dist/)
npm run lint      # Run Oxlint static analysis
```

### 3. Mobile Application (`docutrack-mobile`)

```powershell
cd docutrack-mobile
npm install
npx expo start
```
Scan the QR code with **Expo Go** on Android. By default, `docutrack-mobile/App.js` connects directly to the live Railway API (`https://docutrack-production-25889182.up.railway.app/api`) so it works on any Wi-Fi or mobile data network.

To build a standalone installable Android `.apk`:
```powershell
cd docutrack-mobile
eas build -p android --profile preview
```

---

## Automated Testing & Verification

### Backend Automated Test Suite (Laravel + PHPUnit on SQLite `:memory:`)
```powershell
cd docutrack-api
php artisan test
```
**Latest Verified Result (2026-12-13):**
- **18 passed (109 assertions)** in **1.01s** (`0 failed`)
- **API Route Coverage:** **31 / 31 active REST endpoints (100%)** across all 9 controllers
- **Functional Requirement Coverage:** **16 / 16 FRs (100%)**

### Web & Mobile Verification
```powershell
# Web production build & linter
cd docutrack-web
npm run build     # Passed (2,104 modules, 950ms)
npm run lint      # Passed (0 errors)

# Mobile JSX/JS syntax verification
node -e "const fs = require('fs'); const p = require('./docutrack-mobile/node_modules/@babel/parser'); p.parse(fs.readFileSync('./docutrack-mobile/src/styles.js','utf8'),{sourceType:'module'}); p.parse(fs.readFileSync('./docutrack-mobile/App.js','utf8'),{sourceType:'module',plugins:['jsx']}); console.log('Mobile Syntax OK');"
```

---

## License
Academic / Institutional Software Project developed for **Zamboanga Peninsula Polytechnic State University (ZPPSU) — Supply Section**.
