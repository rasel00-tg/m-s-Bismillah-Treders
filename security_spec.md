# Security Specification: M.S Bismillah Traders Ledger

## 1. Data Invariants
1. A shop document `/shops/{shopId}` can only be read or modified by an email-verified authenticated user whose `request.auth.uid == shopId` and `data.ownerId == request.auth.uid`.
2. Every subcollection document (`wallets`, `transactions`, `dues`, `dailyReconciliations`) must belong to an existing parent shop owned by `request.auth.uid` (verified via `get()`).
3. All IDs and date keys must pass strict regex and length bounds (`isValidId` / `isValidDateStr`).
4. Every string field must have an explicit `.size()` bound; all numeric amounts must be valid numbers (`is number`) and non-negative where required (`amount > 0`, `commission >= 0`).
5. Immutable fields (`ownerId`, `createdAt`, `id`, `dateStr` on reconciliations) cannot be altered after creation.
6. All `create` and `update` operations must pass the standalone `isValid*()` blueprint validator and enforce strict key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly()` on update) plus server timestamps (`request.time`).
7. All `allow list` queries must enforce `resource.data.ownerId == request.auth.uid` directly in the security rules.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/shops/userA`.
2. Cross-tenant read of `/shops/userA/transactions/tx1` by `userB`.
3. Unverified email user attempting to create `/shops/userA`.
4. Identity spoofing: `userB` creating `/shops/userB/wallets/w1` with `ownerId: "userA"`.
5. Shadow field injection: `userA` creating a transaction with extra ghost field `isAdmin: true`.
6. Oversized string poisoning: `userA` creating a wallet with `id` > 128 chars or `name` > 100 chars.
7. Negative transaction amount: `userA` creating a transaction with `amount: -500`.
8. Invalid enum injection: `userA` creating a transaction with `type: "hack_transfer"`.
9. Client-forged timestamp: `userA` creating a transaction with `createdAt` set to a past client date instead of `request.time`.
10. Immutable field mutation: `userA` updating `ownerId` or `createdAt` on an existing transaction.
11. Orphaned subcollection write: `userA` creating `/shops/userA/transactions/tx1` when `/shops/userA` parent doc does not exist.
12. Unscoped list query attempt without `ownerId == request.auth.uid` or cross-shop list by `userB` on `/shops/userA/transactions`.
