// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Family Navigation Tests
import { describe, expect, it } from 'vitest';
import {
	collaborationFamilyLinks,
	cloudFamilyLinks,
	notificationFamilyLinks,
	operationalFamilyLinks,
	profileFamilyLinks,
	profileTransferFamilyLinks,
	syncFamilyLinks
} from '../families';

describe('family navigation links', () => {
	it('keeps collaboration surfaces grouped', () => {
		expect(collaborationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/onboarding', label: 'Onboarding' })
			])
		);
	});

	it('keeps sync and cloud surfaces aligned', () => {
		expect(syncFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/mobile-pwa', label: 'Mobile PWA' })
			])
		);
		expect(cloudFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' })
			])
		);
	});

	it('keeps notifications tied to the collaboration and platform envelope', () => {
		expect(notificationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' })
			])
		);
	});

	it('keeps operational control surfaces grouped', () => {
		expect(operationalFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Continuous Monitor' }),
				expect.objectContaining({ href: '/app/recovery', label: 'Error Recovery' }),
				expect.objectContaining({ href: '/app/spaceweather', label: 'Space Weather' })
			])
		);
	});

	it('keeps profile and transfer cross-links in one place', () => {
		expect(profileFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' })
			])
		);
		expect(profileTransferFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' })
			])
		);
	});
});
