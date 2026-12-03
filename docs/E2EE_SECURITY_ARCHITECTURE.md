# Study Chat — E2EE Security Architecture (Design Only)

Status: **NOT IMPLEMENTED**. Current Chat is authenticated, member-authorized, protected in transit by TLS, and stored under Supabase's encryption-at-rest controls. The application backend can still read `public.messages.content` and uploaded media. This document is a target design, not a security claim.

## Security goals

- Only authorized conversation devices can decrypt message bodies and attachment contents.
- The server may route opaque ciphertext and maintain minimal delivery metadata, but must not receive plaintext message or attachment keys.
- A compromised server/database must not be sufficient to decrypt historical or future message content.
- Membership changes, device additions/removals, and key changes must have explicit, auditable protocol effects.
- Existing plaintext messages remain readable as legacy messages; do not silently relabel them as encrypted.

## Protocol and library gate

Use an established, independently reviewed protocol implementation; do not write primitives, ratchets, key derivation, signatures, or group key distribution in application code. The implementation selection is a hard prerequisite: choose a maintained library with supported browser/TypeScript bindings, documented security review, reproducible releases, and a supported upgrade path. Prefer a standard with mature multi-device and group semantics (Signal Protocol with a supported multi-device design, or MLS/RFC 9420 with a production-ready browser binding). Do not ship until the exact library/version and threat model have been reviewed by a cryptography specialist. A Rust/Node-only binding is not acceptable for this browser client unless a separately audited WASM/browser integration is available.

## Proposed identity and key model

1. Each installation creates a distinct device identity key pair and device ID. Private key material is generated locally and stored only in platform-protected storage where available (WebCrypto non-extractable keys backed by IndexedDB are a browser fallback, not equivalent to hardware-backed secure storage).
2. Publish signed device identity/public prekey material to a narrowly scoped device-key directory. Bind every device registration to the authenticated user and require proof of possession for updates.
3. Device addition is a security-sensitive event. Existing devices must approve or the user must complete an explicitly designed recovery flow. A new device must not silently inherit old conversation keys.
4. Device revocation prevents new key distribution and future sends to that device. Explain that already downloaded plaintext/ciphertext cannot be remotely erased.
5. Key backups, if supported, are client-side encrypted with a recovery secret that the server never receives. Lost recovery material means lost access to encrypted history; do not offer server-side plaintext recovery.

## Message and attachment envelope

- Add a versioned encrypted-message envelope separate from the existing plaintext `content` field: protocol/version, conversation epoch, sender device ID, message type, nonce/header required by the chosen protocol, ciphertext, and authenticated attachment descriptors.
- Bind conversation ID, message ID, sender device, protocol version, and relevant message metadata as authenticated associated data where the protocol permits.
- Encrypt attachment bytes on the client before upload. Storage contains ciphertext only; filenames and MIME metadata should be minimized or treated as visible metadata. Attachment keys are delivered only inside encrypted message payloads.
- Server-side search cannot search plaintext. Implement local decrypted search on each authorized device; disclose that indexing is device-local.
- Do not log plaintext, keys, decrypted payloads, or sensitive protocol headers. Crash/error telemetry must redact message bodies and storage URLs.

## Group membership and epoch changes

- Use the selected protocol's standard group rekey/epoch transition on member addition/removal and device revocation. Do not rely on UI membership checks alone.
- A removed member must not decrypt messages sent after the effective removal epoch. Historical access policy must be explicit; removal cannot revoke content already decrypted or copied.
- Ensure every conversation has a cryptographic group state and that simultaneous membership changes are serialized by server-authorized operations. Reject sends from stale epochs and require a state resynchronization path.
- Keep database RLS as an independent authorization layer for ciphertext, receipts, and metadata.

## Compatibility and migration

- Existing messages remain `legacy_plaintext` and render through the existing renderer. New E2EE conversations/messages use an explicit versioned encrypted path; never infer encryption from a non-empty ciphertext column.
- Roll out behind a per-conversation capability flag only after all participating clients support the chosen protocol. Mixed clients must fail closed for encrypted sends rather than downgrade silently.
- Do not bulk-encrypt historical rows server-side: the server cannot securely obtain client-held keys. A user-initiated client-side migration may encrypt only after all required devices and recovery behavior are designed.
- Keep attachment handling separate for legacy and encrypted objects. Existing signed URLs and private buckets do not provide E2EE.

## Required security tests before claiming E2EE

- Known-answer and protocol conformance tests supplied by the selected library.
- Two-user/two-device and multi-device group tests; add/remove/revoke device; concurrent membership changes; stale epoch rejection.
- Server/database/storage operator cannot decrypt captured messages or attachments.
- Tamper, replay, reordering, duplicate delivery, reconnect, offline outbox, and retry tests.
- Lost device, lost recovery secret, account takeover, key-change warning, and restore scenarios.
- Confirm plaintext is absent from E2EE database rows, logs, notifications, analytics, search indexes, and attachment metadata.
- Independent cryptographic review and documented incident/recovery procedures.

## Current blockers

- No reviewed browser-capable protocol package/version has been selected or approved.
- No per-device identity/key directory, secure storage, approval/recovery, or key transparency model exists.
- Current messages and attachments are plaintext at the application layer; the backend and database can read them.
- Current server-side search and notification payloads assume readable message metadata/content and need privacy review.
- Existing multi-device/offline flows are not cryptographically state-aware.
- No protocol conformance, adversarial, cross-device, or independent cryptographic review has been performed.

**Decision:** Keep E2EE explicitly out of the shipped feature set until these blockers and tests are closed. Continue to describe the current system accurately as TLS + backend/database encryption at rest + RLS, not end-to-end encrypted.
