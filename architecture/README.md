# Pump System Cloud — Architecture

> Current implementation reference: [Detailed Technical Architecture](TECHNICAL_ARCHITECTURE.md). The earlier notes below may not include the latest workflows or schema changes.

## Overview

A fuel-pump management platform built as a TypeScript monorepo. The frontend is a React SPA; the backend is a layered Express API. Both share a common type contract so the system is type-safe end to end.

```
┌─────────────────────────────────────────────────────────────┐
│                        Client (React)                        │
│  Vite · React 18 · TypeScript · Tailwind · React Query      │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTPS / JSON
┌──────────────────────────▼──────────────────────────────────┐
│                       Server (Express)                       │
│  Routes → Controllers → Services → Models → PostgreSQL      │
└──────────────────────────┬──────────────────────────────────┘
                           │ TCP
                ┌──────────▼──────────┐
                │     PostgreSQL       │
                └─────────────────────┘
```

## Monorepo Layout

```
PUMP_SYSTEM_CLOUD/
├── architecture/          ← this folder — design docs
├── server/                ← TypeScript Express API
│   └── src/
│       ├── config/        ← env + database pool
│       ├── database/      ← migrations + seed data
│       ├── models/        ← row mappers & queries per table
│       ├── services/      ← business logic
│       ├── controllers/   ← request/response handling
│       ├── routes/        ← Express route definitions
│       ├── middleware/    ← error handler, validation
│       ├── utils/         ← date, response helpers
│       └── index.ts       ← server entry point
├── client/                ← React + TypeScript SPA
│   └── src/
│       ├── components/    ← layout, UI primitives, shared
│       ├── pages/         ← one per feature
│       ├── services/      ← typed API clients
│       ├── hooks/         ← React Query hooks
│       ├── context/       ← app-wide state
│       ├── types/         ← client-only types
│       └── utils/         ← date, format, constants
├── shared/                ← types shared by server + client
│   └── types/
└── package.json           ← workspace root
```

## Layered Backend

| Layer       | Responsibility                                    |
|-------------|---------------------------------------------------|
| Routes      | Map HTTP verbs/paths to controllers               |
| Controllers | Parse request, call service, shape response       |
| Services    | All business logic, validation rules, calculations|
| Models      | SQL queries, row-to-object mapping                |
| Database    | Connection pool, migrations, seeds                |

Each layer depends only on the one below it. Controllers never touch SQL; models never know about HTTP.

## Feature Domains

| Domain        | Prefix             | Pages                         |
|---------------|--------------------|-------------------------------|
| Payment       | `/api/payments`    | Payment Collector              |
| Fuel Rates    | `/api/fuel-rates`  | Fuel Rate Management           |
| Contractor    | `/api/contractors` | Contractor Management          |
| Product Sales | `/api/products`    | Product Sales Entry            |
| Expenses      | `/api/expenses`    | Operation Expenses             |
| IOCL          | `/api/iocl`        | Fuel Plant Management          |

## Design Decisions

1. **TypeScript everywhere** — type safety from database row to React component.
2. **Shared type package** — one source of truth for API contracts.
3. **React Query** — server-state caching, optimistic updates, automatic refetch.
4. **Tailwind CSS** — utility-first styling with a custom design system.
5. **Layered backend** — separation of concerns makes the codebase maintainable.
6. **Environment-based config** — `.env` for secrets, validated at startup.
