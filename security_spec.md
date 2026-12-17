# FolioNote Firestore Security Specification

## 1. Data Invariants

1. **Strict User Isolation & PII Protection**: Every `/users/{userId}` document contains researcher email and profile details. Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may `get`, `create`, or `update` their own profile. Listing `/users` is globally forbidden.
2. **Master Gate Parent Integrity**: Subcollections `/users/{userId}/groups/{groupId}` and `/users/{userId}/papers/{paperId}` require that the parent `/users/{userId}` document exists and its `uid` matches `request.auth.uid`.
3. **Immutable Ownership & Temporal Integrity**: `ownerId` (or `uid`) and `createdAt` must match `request.auth.uid` and `request.time` at creation and can never be altered on update. `updatedAt` must always equal `request.time`.
4. **Strict Action-Based Updates & No Shadow Fields**: Document creation enforces exact `hasAll` + `hasOnly` field allowlists. Updates are partitioned into discrete named actions guarded by `affectedKeys().hasOnly(...)` and always validated through `isValid[Entity](incoming())`.
5. **Bounded Strings, Lists & Path IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars). Every string enforces `.size()` bounds; every array enforces `.size() <= MAX` and checks element types.
6. **Secure List Queries**: `allow list` on `groups` and `papers` explicitly verifies `resource.data.ownerId == request.auth.uid` in addition to parent ownership.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempts to create `/users/u1/papers/ref_1`.
2. **Cross-Tenant Read**: Verified user `u2` attempts `get` on `/users/u1` (PII leak) or `/users/u1/papers/ref_1`.
3. **Blanket User List Scraping**: Verified user `u1` attempts `list` on `/users`.
4. **Owner Spoofing on Create**: Verified user `u1` attempts to create `/users/u1/papers/ref_1` with `ownerId: "u2"`.
5. **Orphaned Subcollection Write**: Verified user `u1` attempts to create `/users/u1/papers/ref_1` when `/users/u1` parent profile does not exist.
6. **Shadow Field Injection**: Verified user `u1` attempts to create or update a paper with an undeclared ghost field `{ "isAdmin": true }`.
7. **Path ID Poisoning**: Verified user `u1` attempts to create `/users/u1/papers/bad$id..with..invalid..chars` or a 200-char document ID.
8. **Backdated Timestamp Forgery**: Verified user `u1` attempts to create a paper with client-forged `createdAt` != `request.time`.
9. **Immutable Field Tampering**: Verified user `u1` attempts to modify `createdAt` or `ownerId` during a paper update.
10. **Value Poisoning on Update**: Verified user `u1` attempts to update `rating` to `99` or `"five"` or `title` to a 600-character string.
11. **Array Flood / Type Poisoning**: Verified user `u1` attempts to save 25 `tags` (exceeding max 20) or `tags: [12345]`.
12. **Terminal State Reversal**: Verified user `u1` attempts to reset `seededDemo` from `true` back to `false` on `/users/u1`.
