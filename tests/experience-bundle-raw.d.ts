// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
/** Native fixture bytes are loaded as text by the existing Vite raw-import loader. */
declare module "*.json?raw" {
  /** Exact UTF-8 fixture text, preserving Python signed-zero numeric spelling. */
  const source: string;
  export default source;
}
