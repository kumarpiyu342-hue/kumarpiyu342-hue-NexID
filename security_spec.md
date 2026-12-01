# Security Specification — NexID Nex Card, PIN Vault, Family Cards & Event Quotas

## 1. Data Invariants
1. **Identity Ownership**: Every document in `/profiles/{profileId}`, `/families/{familyId}`, and `/events/{eventId}` must have `ownerId == request.auth.uid` on create and remain immutable on update.
2. **PII Isolation on PIN-Locked Cards**: When `isPinProtected == true`, `/profiles/{profileId}` MUST NOT store `phone`, `email`, `bio`, `website`, `github`, `linkedin`, or `twitter`. All contact details live exclusively inside `/profiles/{profileId}/protectedVault/{verifierId}` where `verifierId` is the 64-char SHA-256 hex digest of `${profileId}:${pinSalt}:${pin}`.
3. **No Vault or Family Enumeration**: `allow list` on `/profiles/{profileId}/protectedVault` and `/families` is strictly restricted to `isSignedIn() && existing().ownerId == request.auth.uid`. Visitors scanning a member QR code only `get` the exact `familyId` linked to that card.
4. **Family Ownership & Bounded Member Roster**: Only the authenticated family owner (`get(/databases/$(database)/documents/families/$(familyId)).data.ownerId == request.auth.uid`) can link a `profileId` to that `familyId`. `memberProfileIds` on `/families/{familyId}` is strictly bounded to `<= 15` entries.
5. **Atomic Event Quota Enforcement**: Creating an event-linked profile (`eventId`) and incrementing `/events/{eventId}.generatedCount` MUST occur atomically in the same Firestore transaction (`getAfter` + `existsAfter` mutual verification), and `generatedCount` can never exceed `maxCards`.
6. **Strict Schema & Bounds**: Unknown keys are rejected (`hasOnly`), hex colors match `^#[0-9A-Fa-f]{6}$`, IDs match `^UID-[0-9]{4,8}$`, `^FAM-[A-Z0-9]{4,16}$`, or `^EVT-[A-Z0-9]{4,16}$`, and timestamps use `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Profile or Family Create**: Creating `/profiles/UID-1001` or `/families/FAM-1001` without `request.auth`.
2. **Owner Spoofing**: Authenticated user A creating a profile, family, or event with `ownerId: "user_B"`.
3. **PII Leak on PIN-Locked Card**: Creating `/profiles/UID-1002` with `isPinProtected: true` while also embedding `phone` or `email` on the public document.
4. **Unauthorized Vault Listing**: Visitor or non-owner running a `list` query on `/profiles/UID-1002/protectedVault`.
5. **Cross-Owner Family Hijack**: Attacker User B setting `familyId: "FAM-VICTIM"` on User B's profile when `FAM-VICTIM` is owned by User A.
6. **Unbounded Family Array Poisoning**: Creating or updating `/families/FAM-1001` with >15 entries in `memberProfileIds` or non-UID strings.
7. **Unauthorized Family List Scraping**: Unauthenticated visitor or User B running a `list` query on `/families`.
8. **Event Quota Bypass (Direct Profile Create)**: Creating `/profiles/UID-1003` with `eventId: "EVT-FEST26"` without atomically incrementing `/events/EVT-FEST26.generatedCount`.
9. **Event Quota Overflow**: Incrementing `/events/EVT-FEST26.generatedCount` when `generatedCount >= maxCards` (e.g., 50/50 reached).
10. **Invalid Custom Hex Injection**: Passing `customAccentHex: "javascript:alert(1)"` instead of `^#[0-9A-Fa-f]{6}$`.
11. **Shadow Field Injection**: Injecting `isAdmin: true` or `bypassQuota: true` on `/profiles`, `/families`, `/protectedVault`, or `/events`.
12. **Cross-User Delete**: User B attempting to delete User A's profile, family, vault doc, or event.
