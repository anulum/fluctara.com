// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Time limits that stop a hanging test, and judge no speed

/** One test or hook. A limit here ends a test that hangs; budgets measure how fast the application is. */
export const HANGING_TEST_MS = 600_000;
/** One wait inside a test: for an element, a request or a value. */
export const HANGING_STEP_MS = 120_000;
/** The start of a server that the tests own. */
export const SERVER_START_MS = 600_000;
/** The orderly end of such a server. */
export const SERVER_STOP_MS = 60_000;
/** A server that nobody stopped, because the run was killed, ends itself. */
export const SERVER_LIFETIME_MS = 6 * 3_600_000;
