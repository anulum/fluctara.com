<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
-->

# Purchase library and offline custody runbook

The `/library` page is the product-app boundary for one-time purchase delivery.
It is not a landing-page purchase trigger and does not call a payment provider.

## Online download

1. The authenticated app loads local orders and active entitlements.
2. The backend returns immutable asset passports, never invented catalogue data.
3. The app requests a fifteen-minute ticket and downloads fixed byte ranges with
   the delivery token held only in memory.
4. An interruption retains the verified prefix in memory. Resume obtains a new
   ticket and starts at the next byte; completed and expired tickets stay closed.
5. The complete bytes must match the passport SHA-256 before download or offline
   storage is offered.

## Offline vault

The user supplies a passphrase of at least 12 characters. Web Crypto derives a
non-extractable AES-GCM key with PBKDF2-SHA-256, 250,000 iterations, a random
16-byte salt, and a random 12-byte IV. IndexedDB receives only ciphertext and
JSON-safe custody metadata. The app stores neither the passphrase nor plaintext.

When another tab signs in as a different account, the open library discards
its passphrase, download progress, resume checkpoints and purchase list.
A pending operation that returns after the library unmounts cannot start the
next download, encryption, vault write or browser save. Files already handed
to the browser remain on the device. On shared devices, remove downloaded
files and purchase exports before handing the device to someone else.

Opening an offline record authenticates AES-GCM and then rechecks SHA-256. The
record says when entitlement was last verified and always displays that offline
access is not proof of current entitlement. Browser-side custody cannot enforce
remote deletion after refund, and no such DRM claim is made.

## Recovery and provider exit

“Export purchase record” downloads the provider-independent order history and
asset passports after verifying the backend's canonical export digest. Keep the
JSON with account backups; it contains no bearer token, passphrase, provider
credential, payment detail, or asset bytes. Provider outage does not affect this
export or already encrypted offline files.

If a browser copy is lost, sign in, confirm active entitlement, and request a new
ticket. If the passphrase is lost, Fluctara cannot decrypt that local ciphertext;
remove it and re-download. “Remove local copy” deletes only that IndexedDB record.
Browser privacy controls may clear the entire vault.

## Accessibility checks

- Use the keyboard to reach every library, export, download, resume, decrypt,
  and removal control.
- Confirm progress has an accessible label and errors use `role="alert"`.
- Confirm status messages use `role="status"` without stealing focus.
- Verify 200% zoom, high contrast, reduced motion, and narrow viewport layout.
- Never communicate entitlement, error, or progress through colour alone.
