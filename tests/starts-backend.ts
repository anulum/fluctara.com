// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Recognise the test files that start a real backend

/** Tell whether a test file's source starts a real backend, itself or through a shared runtime. */
export function startsBackend(source: string): boolean {
  return /(?:\/tests|["']\.)\/[\w-]+-runtime"|FLUCTARA_E2E_BACKEND_ROOT/.test(source);
}
