# ZPPSU DocuTrack — Database Setup, Schema & Migrations Guide

This document describes the relational database schema, all 11 versioned Laravel migrations, bootstrapping/seeding commands, local MySQL/phpMyAdmin setup, cloud MySQL (Railway) setup, and safe JSON Backup & Restore procedures for **ZPPSU DocuTrack**.

---

## 1. Database Engine & Compatibility

| Environment | Engine | Configuration |
| :--- | :--- | :--- |
| **Production (Cloud)** | MySQL 8.x (Railway Managed MySQL) | Configured via `MYSQLHOST`, `MYSQLPORT`, `MYSQLDATABASE`, `MYSQLUSER`, `MYSQLPASSWORD` / `DB_*` env vars |
| **Local Development** | MySQL / MariaDB (XAMPP / phpMyAdmin) | `docutrack_db` on `127.0.0.1:3306` |
| **Automated Testing** | SQLite (`:memory:`) | Configured in `docutrack-api/phpunit.xml` for fast isolated `RefreshDatabase` test runs |

---

## 2. Core Tables Overview

1. **`users`** — Stakeholder accounts (`id`, `name`, `email` [unique], `password` [bcrypt], `role` [`admin`, `supply_officer`, `supply_staff`], `is_active` [approval flag], timestamps).
2. **`personal_access_tokens`** — Laravel Sanctum Bearer API tokens for Web & Mobile authentication.
3. **`storage_locations`** — Physical holding spots (`id`, `location_type` [`desk_tray` | `file_rack`], `cabinet_no` [`TABLES & DESKS` | `OPEN RACKS`], `shelf_no` [tray/tier], `box_no`, `location_code` [e.g., `TBL-01`, `RCK-01`], `zone_label` [table/rack name], `description`, `max_capacity`, `is_full`, timestamps).
4. **`documents`** — Active & released PR/PO records (`id`, `pr_number` [indexed], `po_number` [indexed], `title_particulars`, `supplier_name` [indexed], `end_user_unit` [indexed], `quantity`, `unit_price`, `total_amount`, `date_completed`, `storage_location_id` [FK → `storage_locations.id`, `ON DELETE RESTRICT`], `folder_no`, `physical_status` [`on_desk` | `checked_out` | `released`], `released_to`, `released_office`, `released_at`, `release_remarks`, `encoded_by` [FK → `users.id`], timestamps).
5. **`retrieval_logs`** — Immutable chain-of-custody movement history (`id`, `document_id` [FK → `documents.id`, `ON DELETE CASCADE`], `user_id` [FK → `users.id`], `borrower_name`, `action` [`checked_out` | `returned` | `released` | `relocated`], `purpose`, `logged_at`, timestamps).
6. **`approval_requests`** — Staff request queue (`checkout`, `release`, `relocation`, `new_location`) with `requested_by`, `reviewed_by`, `status` (`pending`, `approved`, `rejected`), `review_notes`, `payload` (JSON), and timestamps.
7. **`audit_logs`** — System-wide audit trail (`user_id`, `user_name`, `user_role`, `action`, `module`, `target_type`, `target_id`, `description`, `created_at`).
8. **`system_settings`** — Key-value institution, clock, PR/PO prefix, capacity threshold, and registration security configuration (`key` [unique], `value`).

---

## 3. Versioned Laravel Migrations (`docutrack-api/database/migrations/`)

Run in strict chronological order via `php artisan migrate`:

| # | Migration File | Purpose |
| :---: | :--- | :--- |
| 1 | `0001_01_01_000000_create_users_table.php` | Creates `users`, `password_reset_tokens`, and `sessions` tables (includes `role` and `is_active`). |
| 2 | `0001_01_01_000001_create_cache_table.php` | Creates Laravel `cache` and `cache_locks` tables. |
| 3 | `0001_01_01_000002_create_jobs_table.php` | Creates Laravel background queue `jobs`, `job_batches`, and `failed_jobs` tables. |
| 4 | `2026_11_03_020122_create_personal_access_tokens_table.php` | Creates Sanctum API token table for stateless Web & Mobile sessions. |
| 5 | `2026_11_03_020727_create_storage_locations_table.php` | Creates `storage_locations` with capacity and coordinate columns. |
| 6 | `2026_11_03_020732_create_documents_table.php` | Creates `documents` table with indexed PR/PO/Supplier/Unit columns and foreign keys. |
| 7 | `2026_11_03_020737_create_retrieval_logs_table.php` | Creates `retrieval_logs` table for borrow, return, release, and relocation tracking. |
| 8 | `2026_11_20_000001_create_system_settings_table.php` | Creates `system_settings` key-value configuration table. |
| 9 | `2026_11_21_000001_add_quantity_and_unit_price_to_documents_table.php` | Adds `quantity` and `unit_price` columns for automatic `total_amount` computation. |
| 10 | `2026_11_30_000001_add_hybrid_locations_and_release_statuses.php` | Adds `location_type`, `zone_label`, `released_to`, `released_office`, `released_at`, `release_remarks`, and expands `physical_status` & `action` from strict ENUM to `VARCHAR(30)` (both MySQL and SQLite compatible). |
| 11 | `2026_11_30_000002_convert_to_desk_and_release_tracker.php` | One-way data normalization converting legacy archive box records into `TBL-XX` Supply Tables & `on_desk` status and aligning default system branding. |

> **Runtime Table Guards:** `ApprovalRequest::ensureTable()` and `AuditLog::ensureTable()` automatically ensure `approval_requests` and `audit_logs` exist even on fresh deployments.

---

## 4. Local Setup (XAMPP / phpMyAdmin)

1. Start **Apache** and **MySQL** in XAMPP Control Panel.
2. Open `http://localhost/phpmyadmin` and create a database named **`docutrack_db`** (`utf8mb4_unicode_ci`).
3. Update `docutrack-api/.env`:
   ```env
   DB_CONNECTION=mysql
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_DATABASE=docutrack_db
   DB_USERNAME=root
   DB_PASSWORD=
   ```
4. Run migrations and bootstrap accounts from `docutrack-api/`:
   ```powershell
   php artisan migrate
   php artisan docutrack:ensure-accounts
   ```
   *(Optional demo data seeding: `php artisan db:seed`)*

---

## 5. Production Setup (Railway Managed MySQL)

In Railway, attach a **MySQL** service to the project and configure the `docutrack-api` service environment variables (`DB_CONNECTION=mysql`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `APP_KEY`, `APP_ENV=production`).

On every container start, `docutrack-api/Dockerfile` automatically runs:
```bash
php artisan migrate --force && php artisan docutrack:ensure-accounts && php artisan serve --host=0.0.0.0 --port=${PORT:-8080}
```
This guarantees zero-touch schema migrations and ensures the initial Supply Head account exists on a fresh database without overwriting any existing live users.

---

## 6. Backup & Restore Protocol

- **Export (`GET /api/backup/export`, Supply Head only):** Generates a complete JSON snapshot containing `storage_locations`, `documents`, `retrieval_logs`, `approval_requests`, `system_settings`, `users`, and `audit_logs`.
- **Safe Restore (`POST /api/backup/restore`, Supply Head only):**
  - Restores operational tables (`storage_locations`, `documents`, `retrieval_logs`, `approval_requests`, `system_settings`) inside a database transaction with foreign key constraints safely toggled via `Schema::disableForeignKeyConstraints()` / `Schema::enableForeignKeyConstraints()`.
  - **Preserves all existing live `users` and their updated passwords** (only inserts missing historical accounts by email).
  - **Merges and preserves existing `audit_logs`** using composite deduplication keys so recent December/post-backup audit entries are never wiped.
