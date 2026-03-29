// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Test Mocks
import { vi } from 'vitest';

// $app/navigation mocks
export const goto = vi.fn();
export const invalidate = vi.fn();
export const invalidateAll = vi.fn();
export const beforeNavigate = vi.fn();
export const afterNavigate = vi.fn();

// $app/environment mocks
export const browser = true;
export const dev = true;
export const building = false;
export const version = 'test';
