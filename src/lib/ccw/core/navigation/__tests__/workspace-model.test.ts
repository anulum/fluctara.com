// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996-2026 Miroslav Sotek. All rights reserved.
// © Code 2020-2026 Miroslav Sotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara - Workspace Navigation Model Tests
import { describe, expect, it } from 'vitest';
import { featuredWorkspaceLinks, workspaceModes } from '../model';

describe('workspace navigation model', () => {
	it('keeps player, pre-built protocols, and presets discoverable from operator navigation', () => {
		const operator = workspaceModes.find((mode) => mode.id === 'operator');
		const operatorLabels = operator?.links.map((link) => link.label) ?? [];
		const featuredLabels = featuredWorkspaceLinks.map((link) => link.label);

		expect(operatorLabels.slice(0, 5)).toEqual([
			'Workspace',
			'Player',
			'Pre-built Protocols',
			'Presets',
			'Session Log'
		]);
		expect(featuredLabels).toEqual(expect.arrayContaining(['Player', 'Pre-built Protocols', 'Presets']));
	});
});
