# Security Specification — Telegram Weather Tracker

## 1. Data Invariants
- Every user document (`/users/{userId}`), saved city (`/users/{userId}/cities/{cityId}`), and delivery record (`/users/{userId}/deliveries/{deliveryId}`) strictly belongs to the authenticated, email-verified user whose UID matches `{userId}` and `ownerId`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
- No extra/shadow keys are permitted on create (`keys().hasAll(...) && keys().hasOnly(...)`) or update (`affectedKeys().hasOnly(...)`).
- `ownerId` and `createdAt` are immutable after creation; `createdAt` on create and `updatedAt` on update must equal `request.time`.
- Coordinates must remain within `[-90, 90]` latitude and `[-180, 180]` longitude; thresholds must stay within realistic bounds.
- Delivery logs are append-only (`allow update: if false;`) to prevent tampering with historical records.

## 2. Dirty Dozen Malicious Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Authenticated User B reading `/users/userA/cities/nairobi`.
3. User A creating `/users/userA` with `ownerId: "userB"` (identity spoofing).
4. User A creating `/users/userA` with unverified email (`email_verified: false`).
5. User A injecting shadow field `isAdmin: true` into `/users/userA`.
6. User A setting `digestTemplate` exceeding 1500 characters (resource exhaustion).
7. User A creating city with document ID containing illegal characters (`bad$id` or 200-char string).
8. User A updating `/users/userA` with forged `createdAt` or changed `ownerId`.
9. User A updating `/users/userA/cities/nairobi` with `latitude: 999`.
10. User A updating an immutable record in `/users/userA/deliveries/log1`.
11. User A listing `/users/userB/cities` (cross-user list scraping).
12. User A creating `/users/userA/deliveries/log1` with client-forged `createdAt` timestamp instead of `request.time`.
