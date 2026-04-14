// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Export E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

test.describe('Export page', () => {
	test('renders page title', async ({ page }) => {
		await authAndGo(page, '/app/export');
		await expect(page.locator('h2')).toHaveText('Export Sessions');
	});

	test('shows format picker with CSV and JSON', async ({ page }) => {
		await authAndGo(page, '/app/export');
		const picker = page.getByRole('radiogroup', { name: 'Export format' });
		await expect(picker).toContainText('CSV');
		await expect(picker).toContainText('JSON');
	});
});
