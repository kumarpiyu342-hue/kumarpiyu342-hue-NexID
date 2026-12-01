# Security Specification — NexID Digital Profile, PIN Vault & Event Quotas

## 1. Data Invariants
1. **Identity Ownership**: Every document in `/profiles/{profileId}` and `/events/{eventId}` must have `ownerId == request.auth.uid` on create and remain immutable on update.
2. **PII Isolation on PIN-Locked Cards**: When `isPinProtected == true`, `/profiles/{profileId}` MUST NOT store `phone`, `email`, `bio`, `website`, `github`, `linkedin`, or `twitter`. All contact details live exclusively inside `/profiles/{profileId}/protectedVault/{verifierId}` where `verifierId` is the 64-char SHA-256 hex digest of `${profileId}:${pinSalt}:${pin}`.
3. **No Vault Enumeration**: `allow list` on `/profiles/{profileId}/protectedVault` is strictly restricted to `isSignedIn() && existing().ownerId == request.auth.uid`. Visitors must supply the exact SHA-256 `verifierId` derived from the 4-digit PIN via `get`.
4. **Atomic Event Quota Enforcement**: Creating an event-linked profile (`eventId`) and incrementing `/events/{eventId}.generatedCount` MUST occur atomically in the same Firestore transaction (`getAfter` + `existsAfter` mutual verification), and `generatedCount` can never exceed `maxCards`.
5. **No Collection Scraping**: `allow list` on `/profiles` is strictly scoped to `existing().ownerId == request.auth.uid || existing().eventOwnerId == request.auth.uid`. `allow list` on `/events` is strictly scoped to `existing().ownerId == request.auth.uid`.
6. **Strict Schema & Bounds**: Unknown keys are rejected (`hasOnly`), hex colors must match `^#[0-9A-Fa-f]{6}$`, IDs match `^UID-[0-9]{4,8}$` or `^EVT-[A-Z0-9]{4,16}$`, and timestamps use `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Profile Create**: Creating `/profiles/UID-1001` without `request.auth`.
2. **Owner Spoofing**: Authenticated user A creating a profile or event with `ownerId: "user_B"`.
3. **PII Leak on PIN-Locked Card**: Creating `/profiles/UID-1002` with `isPinProtected: true` while also embedding `phone` or `email` on the public document.
4. **Unauthorized Vault Listing**: Visitor or non-owner running a `list` query on `/profiles/UID-1002/protectedVault`.
5. **Vault Poisoning / Wrong ID Format**: Creating a `/protectedVault/1234` doc with a non-SHA256 doc ID or mismatched `ownerId`.
6. **Event Quota Bypass (Direct Profile Create)**: Creating `/profiles/UID-1003` with `eventId: "EVT-FEST26"` without atomically incrementing `/events/EVT-FEST26.generatedCount`.
7. **Event Quota Overflow**: Incrementing `/events/EVT-FEST26.generatedCount` when `generatedCount >= maxCards` (e.g., 50/50 reached).
8. **Fake Event Counter Bump**: Updating `/events/EVT-FEST26.generatedCount` without creating a matching new profile in the same transaction (`existsAfter` check fails).
9. **Event Owner Hijack**: Setting `eventOwnerId` on a profile to someone other than the parent event's `ownerId`.
10. **Invalid Custom Hex Injection**: Passing `customAccentHex: "javascript:alert(1)"` or `"red"` instead of `^#[0-9A-Fa-f]{6}$`.
11. **Shadow Field Injection**: Injecting `isAdmin: true` or `bypassQuota: true` on `/profiles`, `/protectedVault`, or `/events`.
12. **Cross-User Delete**: User B attempting to delete User A's profile, vault doc, or event.
