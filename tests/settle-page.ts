// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Let a rendered page finish the work it starts by itself
import { act } from "@testing-library/react";

/**
 * Finish the requests that a page starts when it is shown, inside a React update.
 *
 * A test that checks only the first render ends while those requests still run, and their
 * answers would change the page outside any update.
 */
export async function settlePage(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
