// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Family Navigation Links

import type { WorkspaceLink } from './model';

export type FamilyLink = Pick<WorkspaceLink, 'href' | 'label'>;

export const collaborationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/group', label: 'Group Session' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/partners', label: 'Partners' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/federated', label: 'Federated' },
	{ href: '/app/onboarding', label: 'Onboarding' }
];

export const notificationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/cloud', label: 'Cloud' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/settings', label: 'Settings' }
];

export const syncFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/mobile-pwa', label: 'Mobile PWA' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/docs', label: 'Docs' }
];

export const profileFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/billing', label: 'Billing' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
];

export const privacyFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/docs', label: 'Docs' }
];

export const profileTransferFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/docs', label: 'Docs' }
];

export const cloudFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/mobile-pwa', label: 'Mobile App' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/docs', label: 'Docs' }
];
