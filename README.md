# SplitLedger

**Multi-tender billing, prepaid retainer treasury, and tiered commission engine built with .NET 8, SQL Server 2022 T-SQL Stored Procedures, Dapper, and React + Mantine v7.**

![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4?style=flat-square)
![SQL Server 2022](https://img.shields.io/badge/SQL_Server-2022-CC2927?style=flat-square)
![React 18](https://img.shields.io/badge/React-18-20232A?style=flat-square)
![Mantine v7](https://img.shields.io/badge/Mantine-v7-339AF0?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-14_Passing_(xUnit_%7C_Jest_%7C_Playwright)-047857?style=flat-square)
[![CI](https://github.com/mmohibali/split-ledger/actions/workflows/ci.yml/badge.svg)](https://github.com/mmohibali/split-ledger/actions/workflows/ci.yml)

---

## Overview

Financial write paths break subtly under standard ORM abstractions: chatty multi-table inserts, read-modify-write race conditions on prepaid balances, duplicate charges from network retries, and floating-point drift across split payments.

SplitLedger deliberately skips EF Core on core write paths in favor of **versioned T-SQL Stored Procedures + Table-Valued Parameters (TVPs) via Dapper**, enforcing every accounting invariant directly inside SQL Server transactions.

---

## Screenshots

### Split Checkout Composer (Light Mode)
![Split Checkout Composer](docs/screenshots/checkout-light.png)

### Settlement Ledger & Prepaid Retainers (Dark Mode)
| Settlement Ledger | Prepaid Retainers & General Ledger |
| :---: | :---: |
| ![Settlement Ledger](docs/screenshots/ledger-dark.png) | ![Prepaid Retainers](docs/screenshots/retainers-dark.png) |

### Staff Payouts & Commission Analytics (Dark Mode)
![Staff Payouts](docs/screenshots/payouts-dark.png)

---

## Architecture

```mermaid
flowchart LR
    Web["React 18 + Mantine v7<br/>Checkout Composer & Ledger UI"]
    Api[".NET 8 Web API + Dapper<br/>Idempotency Guard · TVPs · ProblemDetails"]
    Db[("SQL Server 2022<br/>Stored Procs · UPDLOCK · Immutable Ledger")]

    Web -->|"JSON + Idempotency-Key UUID"| Api
    Api -->|"Single-RPC TVP Call"| Db
    Db -->|"Receipt Sets / SQL 50001-50008"| Api
    Api -->|"201 Created / 200 Replay / RFC 7807"| Web
```

| Layer | Technology | Responsibilities |
| :--- | :--- | :--- |
| **Frontend** | React 18 (JS), Vite, Mantine v7 | Split Checkout Composer, integer-cent math, Settlement Ledger, Retainer General Ledger, Staff Payouts & CSV export |
| **API** | C# .NET 8 Web API, Dapper, `Microsoft.Data.SqlClient` | `Idempotency-Key` validation, `DataTable` TVP serialization, RFC 7807 `ProblemDetails` mapping for custom SQL error codes |
| **Database** | SQL Server 2022 (T-SQL) | Atomic multi-table settlement posting, `UPDLOCK/HOLDLOCK` retainer concurrency control, void reversals, window-function payroll analytics |

---

## Core Financial Invariants

* **Immutable Settlement Journal:** Posted settlements are never updated or deleted. Corrections run `dbo.usp_VoidSettlement`, marking the settlement `VOIDED`, restoring prepaid retainer balances atomically, and appending compensating `REVERSAL` entries to `dbo.RetainerLedger`.
* **Exact-Cent Split Reconciliation:** Server-side `DECIMAL(18,2)` accounting and client-side integer-cent arithmetic reject any tender split off by even `$0.01` (`SQL 50001` -> `HTTP 400`).
* **Zero Overdraft Under Concurrency:** `dbo.usp_PostSplitSettlement` locks targeted `RetainerPacks` rows with `WITH (UPDLOCK, HOLDLOCK)` before deduction, backed by a schema-level `CHECK (RemainingAmount >= 0)` constraint. Proven with a 10-thread parallel xUnit test (`1 success, 9 SQL 50002 rejections, $0.00 final balance`).
* **Idempotent Posting:** Every `POST /api/settlements` requires an `Idempotency-Key` UUID header. Duplicate retries return the original immutable receipt (`isReplay: true`) without double-charging or re-deducting retainers.
* **Database-Side Payroll Analytics:** `dbo.usp_GetStaffPayoutReport` computes Service vs. Product net revenue, proportional discount allocation, threshold tier bonuses, tips, and `OVER ()` studio revenue share directly in T-SQL while excluding voided settlements.

---

## API Surface

| Method | Endpoint | Stored Procedure | Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/meta` | `dbo.usp_GetWorkspaceMeta` | Returns clients and active staff commission tiers |
| `POST` | `/api/settlements` | `dbo.usp_PostSplitSettlement` | Posts multi-line, split-tender settlement via TVPs (requires `Idempotency-Key` header) |
| `GET` | `/api/settlements` | `dbo.usp_GetSettlements` | Lists settlements filtered by status, client, or search query |
| `GET` | `/api/settlements/{id}` | `dbo.usp_GetSettlementById` | Returns full settlement header, line items, and tender breakdown |
| `POST` | `/api/settlements/{id}/void` | `dbo.usp_VoidSettlement` | Voids a posted settlement with an audit reason and restores retainers |
| `GET` | `/api/retainers` | `dbo.usp_GetClientRetainerSummary` | Returns retainer pools, utilization %, and double-entry ledger |
| `GET` | `/api/reports/payouts` | `dbo.usp_GetStaffPayoutReport` | Computes tiered staff commissions over a half-open UTC range |

---

## Automated Test Matrix (14 Passing)

| Layer | Framework | Count | Verified Scenarios | Command |
| :--- | :--- | :---: | :--- | :--- |
| **Backend Unit & Concurrency** | xUnit (.NET 8) | 6 | Half-away-from-zero rounding, 1-cent drift rejection, idempotent replay, void reversal + double-void block, **10-thread parallel retainer lock test** | `dotnet test` (in `backend/`) |
| **Frontend Logic & UI** | Jest + RTL | 6 | Integer-cent 3-way `$100` split (`33.33 + 33.33 + 33.34`), auto-fill remaining balance, combined retainer overdraft alerts | `npm test` (in `frontend/`) |
| **Full-Stack Browser E2E** | Playwright (Chromium) | 2 | Live split checkout -> receipt drawer -> duplicate idempotency retry -> retainer drawdown -> audited void -> balance restoration -> 1-cent lock & payouts report | `npm run test:e2e` (in `frontend/`) |

---

## Quick Start

### Option 1: One-Command Full-Stack Docker Boot

```bash
docker compose up -d --build
```

Boots all four services automatically:
1. **SQL Server 2022** (`localhost:1433`)
2. **Idempotent DB Migrator** (creates `SplitLedgerDb`, applies schema, TVPs, stored procedures, and seed data)
3. **.NET 8 Web API** (`http://localhost:5088/health`)
4. **React + Mantine Web UI** (`http://localhost:3000`)

### Option 2: Local Development

1. Start SQL Server and apply migrations:
   ```bat
   docker compose up -d sqlserver
   powershell -ExecutionPolicy Bypass -File db\init-db.ps1
   ```
2. Start the .NET 8 API:
   ```bat
   cd backend\src\SplitLedger.Api
   dotnet run --urls http://localhost:5088
   ```
3. Start the React + Mantine frontend:
   ```bat
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.

---

## Engineering Documentation

* [`docs/01-requirements.md`](docs/01-requirements.md) - Domain rules and non-negotiable financial invariants
* [`docs/ADR-001-stored-procedures.md`](docs/ADR-001-stored-procedures.md) - Architectural decision record for Dapper + TVPs + T-SQL over EF Core
* [`docs/DEVLOG.md`](docs/DEVLOG.md) - Real bugs caught via tests and their root-cause fixes