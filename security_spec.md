# Study Planner Security Specification

## 1. Data Invariants
1. **Strict Single-Tenant Isolation**: Every document lives under `/users/{userId}` and can only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId` AND `data.ownerId == request.auth.uid`.
2. **PII Isolation**: User email is stored exclusively inside `/users/{userId}/private/info` and never exposed in any shared collection.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot change after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **No Shadow Fields**: Every `create` checks both `hasAll` and `hasOnly`. Every `update` explicitly checks `affectedKeys().hasOnly(...)`.
5. **Bounded Sizes**: All strings, arrays (`subjects <= 40`, `days <= 180`), and maps (`tips <= 180`, `topicRatings <= 250`) enforce strict upper bounds.
6. **Valid Domain Values**: `dailyHours` is strictly `>= 0.5 && <= 16`, `examDate` matches `^\d{4}-\d{2}-\d{2}$`, `role` is strictly `'user'` or `'assistant'`.
7. **ID Hardening**: Every dynamic document ID path variable matches `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `get /users/userA`.
2. **Cross-user write**: User B attempts `update /users/userA/plans/current`.
3. **Unverified email write**: Auth token with `email_verified: false` attempts `create /users/userA`.
4. **Identity spoofing**: User A sends `create /users/userA` with `ownerId: "userB"`.
5. **Shadow field injection**: User A sends `create /users/userA` with extra key `isAdmin: true`.
6. **Invalid dailyHours (0)**: User A sends `dailyHours: 0` on profile update.
7. **Invalid dailyHours (20)**: User A sends `dailyHours: 20` on profile update.
8. **Past/malformed examDate**: User A sends `examDate: "tomorrow"` or `"2025-1-1"`.
9. **Client timestamp forgery**: User A sends `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
10. **Immutable field mutation**: User A attempts to change `ownerId` or `createdAt` during `update`.
11. **Oversized chat message**: User A sends `content` of 5,000 characters to `/users/userA/chatMessages/m1`.
12. **Cross-user list query**: User B attempts `list /users/userA/chatMessages`.
