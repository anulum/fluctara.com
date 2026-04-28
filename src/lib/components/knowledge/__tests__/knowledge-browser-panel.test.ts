// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Knowledge Browser Panel Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const scpnApiMock = vi.hoisted(() => ({
	knowledgeSearch: vi.fn(),
	knowledgeSync: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	scpnApi: scpnApiMock
}));

import KnowledgeBrowserPanel from '../KnowledgeBrowserPanel.svelte';

describe('KnowledgeBrowserPanel', () => {
	beforeEach(() => {
		scpnApiMock.knowledgeSearch.mockReset();
		scpnApiMock.knowledgeSync.mockReset();
		scpnApiMock.knowledgeSearch.mockResolvedValue({
			query: 'theta gamma coupling',
			result: 'Nested gamma bursts locked to theta phase.'
		});
		scpnApiMock.knowledgeSync.mockResolvedValue({
			status: 'synced',
			parameters_loaded: 128
		});
	});

	afterEach(() => cleanup());

	it('searches the knowledge catalogue from the default query', async () => {
		render(KnowledgeBrowserPanel);

		await fireEvent.click(screen.getAllByText('Search')[0]);

		expect(scpnApiMock.knowledgeSearch).toHaveBeenCalledWith('theta gamma coupling');
		await waitFor(() =>
			expect(screen.getByText('Nested gamma bursts locked to theta phase.')).toBeTruthy()
		);
		expect(screen.getByText('ready')).toBeTruthy();
	});

	it('syncs with a custom catalogue path', async () => {
		render(KnowledgeBrowserPanel);

		const inputs = screen.getAllByRole('textbox');
		await fireEvent.input(inputs[1], { target: { value: '/srv/fluctara/knowledge' } });
		await fireEvent.click(screen.getByText('Sync Catalogue'));

		expect(scpnApiMock.knowledgeSync).toHaveBeenCalledWith('/srv/fluctara/knowledge');
		await waitFor(() => expect(screen.getByText('synced')).toBeTruthy());
		expect(screen.getByText('128')).toBeTruthy();
	});

	it('shows an error state when search fails', async () => {
		scpnApiMock.knowledgeSearch.mockRejectedValueOnce(new Error('down'));
		render(KnowledgeBrowserPanel);

		await fireEvent.click(screen.getAllByText('Search')[0]);

		await waitFor(() => expect(screen.getByText('Knowledge search failed')).toBeTruthy());
	});
});
