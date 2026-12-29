# FIBRACLIENT Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Admin Authority**: Only verified users (`email_verified == true`) matching the bootstrapped admin email `jaliznetwork@gmail.com` or having an active document in `/admins/{uid}` have administrative read/write access across operational collections.
2. **PII Isolation**: Subscriber PII (`clients`, `payments`, `email_outbox`, `staff_accounts`, `users`) is never readable via blanket `isSignedIn()` or unauthenticated requests. Access is restricted to `isAdmin()` or the strictly verified owner matching `request.auth.token.email` (`email_verified == true`).
3. **Public Non-PII Catalog**: `internet_plans` and `exchange_rates` allow read access for plan display and login exchange-rate ticker, with write access strictly limited to `isAdmin()`.
4. **Immutable & Server-Timestamped Records**: All `create` operations require `createdAt == request.time` and `updatedAt == request.time`. All `update` operations preserve `createdAt` and enforce `updatedAt == request.time`.
5. **Strict Schema & No Shadow Fields**: Every collection uses a standalone `isValid[Entity](data)` helper enforcing exact key allowlists (`hasAll` + `hasOnly` on create), type safety, numeric bounds, and string `.size()` limits. Updates strictly enforce `affectedKeys().hasOnly(...)`.
6. **Path ID Poisoning Guard**: Every single-document `get`, `create`, `update`, and `delete` enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). `list` queries omit `isValidId` and explicitly gate on `resource.data` or `isAdmin()`.
7. **Installation Order State Machine**: Terminal states (`completada`, `cancelada`) are locked against non-admin updates. Technicians can only claim/start/complete available or assigned orders and modify whitelisted technician fields.
8. **Demo Data & Health Check**: `/test/connection` allows single-document `get` only (no list, no write).

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated write to `/clients/1`.
2. Email spoofing: `email: 'jaliznetwork@gmail.com'`, `email_verified: false` reading `/clients/1`.
3. Non-admin reading another subscriber's `/clients/2` document (PII leak attempt).
4. Blanket `list` query on `/clients` by a regular subscriber.
5. Shadow field injection on `/internet_plans/99` (`isAdmin: true`).
6. Oversized string DoS on `/clients/5` (`direccion` > 300 chars).
7. ID poisoning on `/internet_plans/bad$id!@#...` (invalid characters / > 128 chars).
8. Client-spoofed `createdAt` timestamp on `/transactions/10`.
9. Self-assigned admin role on `/users/{uid}` (`role: 'admin'` by non-admin).
10. Technician mutating `amountUsd` or deleting `/payments/1`.
11. Technician updating a completed `/installation_orders/1` (`estado: 'completada'`).
12. Creating `/exchange_rates/1` with negative `bcvUsd: -100`.
