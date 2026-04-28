// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Family Navigation Links

import type { WorkspaceLink } from './model';

export type FamilyLink = Pick<WorkspaceLink, 'href' | 'label'>;

export type FamilyButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type DocsHubLink = FamilyLink & { note: string };

export function familyLinkVariant(
	href: string,
	activeHrefs: string | readonly string[],
	activeVariant: FamilyButtonVariant = 'secondary',
	inactiveVariant: FamilyButtonVariant = 'ghost'
): FamilyButtonVariant {
	const active = Array.isArray(activeHrefs) ? activeHrefs.includes(href) : href === activeHrefs;
	return active ? activeVariant : inactiveVariant;
}

export function familyLinkVariantByHref(
	href: string,
	variantsByHref: Readonly<Record<string, FamilyButtonVariant>>,
	fallbackVariant: FamilyButtonVariant = 'ghost'
): FamilyButtonVariant {
	return variantsByHref[href] ?? fallbackVariant;
}

export function filterFamilyLinksByHref(
	links: readonly FamilyLink[],
	hrefs: readonly string[]
): readonly FamilyLink[] {
	const allowed = new Set(hrefs);
	return links.filter((link) => allowed.has(link.href));
}

export function firstFamilyLinkVariant(
	href: string,
	links: readonly FamilyLink[],
	activeVariant: FamilyButtonVariant = 'secondary',
	inactiveVariant: FamilyButtonVariant = 'ghost'
): FamilyButtonVariant {
	return familyLinkVariant(href, links[0]?.href ?? '', activeVariant, inactiveVariant);
}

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

export const socialCollaborationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/group', label: 'Group Session' },
	{ href: '/app/multiperson', label: 'Multiperson Session' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/research-collab', label: 'Research Collab' }
];

export const communityGroupSessionActionLink: FamilyLink = { href: '/app/group', label: 'Join' };

export const collaborationMessagingFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/notifications', label: 'Notifications' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/group', label: 'Group Session' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/partners', label: 'Partners' }
];

export const operationalFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/monitor', label: 'Continuous Monitor' },
	{ href: '/app/recovery', label: 'Error Recovery' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/notifications', label: 'Notifications' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/biofeedback', label: 'Biofeedback' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/hardware', label: 'Hardware' },
	{ href: '/app/devices', label: 'Devices' }
];

export const recoveryFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/coherence', label: 'Global Coherence' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/docs', label: 'Docs' }
];

export const recoveryOperationsFamilyLinks: readonly FamilyLink[] = [
	...operationalFamilyLinks,
	...recoveryFamilyLinks
];

export const intelligenceFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/ai-gen', label: 'AI Generator' },
	{ href: '/app/natural-language', label: 'Natural Language' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/voice-commands', label: 'Voice Commands' },
	{ href: '/app/voice', label: 'Voice AI' },
	{ href: '/app/wellness', label: 'Wellness AI' }
];

export const analyticsHubFamilyLinks: readonly FamilyLink[] = [
	...intelligenceFamilyLinks,
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/brain-health', label: 'Brain Health' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/studies', label: 'Studies' }
];

export const intelligenceWorkflowFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/ai-gen', label: 'AI Generator' },
	{ href: '/app/natural-language', label: 'Natural Language' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/presets', label: 'Presets' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' },
	{ href: '/app/docs', label: 'Docs' }
];

export const smartActionFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/cgm', label: 'CGM' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/analytics', label: 'Analytics' }
];

export const aiCoachFamilyLinks: readonly FamilyLink[] = [
	...intelligenceFamilyLinks,
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/presets', label: 'Presets' },
	{ href: '/app/marketplace-browse', label: 'Marketplace' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/docs', label: 'Docs' }
];

export const voiceForecastFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/voice', label: 'Voice AI' },
	{ href: '/app/voice-commands', label: 'Voice Commands' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/natural-language', label: 'Natural Language' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/monitor', label: 'Continuous Monitor' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/export', label: 'Export' }
];

export const wellnessFamilyLinks: readonly FamilyLink[] = [
	...voiceForecastFamilyLinks,
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/lazarus', label: 'Lazarus' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
];

export const sleepFamilyLinks: readonly FamilyLink[] = [
	...voiceForecastFamilyLinks,
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
];

export const voiceSupportFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/lazarus', label: 'Lazarus' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
];

export const researchFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' },
	{ href: '/app/cloud', label: 'Cloud Suite' }
];

export const discoveriesFamilyLinks: readonly FamilyLink[] = [
	...researchFamilyLinks,
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/personalization', label: 'Personalisation' }
];

export const protocolPlanningFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/presets', label: 'Presets' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/ai-gen', label: 'AI Generator' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/marketplace-browse', label: 'Marketplace' },
	{ href: '/app/docs', label: 'Docs' }
];

export const protocolLibraryPrimaryHref = '/app/protocols';

export const protocolActionFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' }
];

export const favoritesFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/presets', label: 'Presets' },
	{ href: '/app/protocolgen', label: 'Protocol Gen' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/marketplace-browse', label: 'Marketplace' },
	{ href: '/app/smart', label: 'Smart' }
];

export function protocolLaunchActionLink(protocolId: string, protocolAvailable = true): FamilyLink {
	return {
		href: protocolAvailable ? `/app/player?protocol=${encodeURIComponent(protocolId)}` : '/app/player',
		label: 'Launch'
	};
}

export const bodyMapFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/cgp', label: 'Cosmogram' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/biofeedback', label: 'Biofeedback' },
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/somatic', label: 'Somatic' },
	{ href: '/app/vibrana', label: 'VIBRANA' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/lazarus', label: 'Lazarus' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/brain-health', label: 'Brain Health' },
	{ href: '/app/chakra-system', label: 'Chakra System' }
];

export const somaticFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/devices', label: 'Devices' },
	...bodyMapFamilyLinks
];

export const atlasFamilyLinks: readonly FamilyLink[] = [
	...bodyMapFamilyLinks,
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/scpn', label: 'SCPN' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/monitor', label: 'Monitor' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' }
];

export const chakraSystemFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/atlas', label: 'Atlas' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/calibration', label: 'Calibration' }
];

export const cosmicGeometryFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/cosmic', label: 'Cosmic' },
	{ href: '/app/cgp', label: 'Cosmogram' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/av-studio', label: 'AV Studio' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/vibrana', label: 'VIBRANA' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/biofeedback', label: 'Biofeedback' },
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/somatic', label: 'Somatic' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/brain-health', label: 'Brain Health' },
	{ href: '/app/chakra-system', label: 'Chakra System' },
	{ href: '/app/lazarus', label: 'Lazarus' }
];

export const cymaticsFamilyLinks: readonly FamilyLink[] = [
	...cosmicGeometryFamilyLinks,
	{ href: '/app/scpn', label: 'SCPN' },
	{ href: '/app/ssgf', label: 'SSGF' }
];

export const platformFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/billing', label: 'Billing' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/partners', label: 'Partners' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/marketplace-browse', label: 'Marketplace' },
	{ href: '/app/developer', label: 'Developer Portal' },
	{ href: '/app/tenant', label: 'Tenant Console' },
	{ href: '/app/mobile-pwa', label: 'Mobile App' },
	{ href: '/app/onboarding', label: 'Onboarding' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/group', label: 'Group' },
	{ href: '/app/messages', label: 'Messages' }
];

export const developerFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/vibrana', label: 'VIBRANA' },
	{ href: '/app/ssgf', label: 'SSGF' }
];

export const developerPortalFamilyLinks: readonly FamilyLink[] = [
	...platformFamilyLinks,
	...developerFamilyLinks
];

export const experienceFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/av-studio', label: 'AV Studio' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/immersive', label: 'Immersive Audio' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/coherence', label: 'Global Coherence' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/monitor', label: 'Continuous Monitor' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/multiperson', label: 'Multiperson Session' },
	{ href: '/app/recovery', label: 'Error Recovery' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/ssgf', label: 'SSGF' },
	{ href: '/app/scpn', label: 'SCPN' }
];

export const coherenceMultipersonActionLink: FamilyLink = {
	href: '/app/multiperson',
	label: 'Open multiperson'
};

export const xrFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/vibrana', label: 'VIBRANA' },
	...experienceFamilyLinks,
	{ href: '/app/developer', label: 'Developer' },
	{ href: '/app/docs', label: 'Docs' },
	{ href: '/app/gamification', label: 'Gamification' }
];

export const notificationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/cloud', label: 'Cloud' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/settings', label: 'Settings' }
];

export const notificationActionFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/messages', label: 'Message prefs' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/sync', label: 'Sync' }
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

export const profileActionFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/settings', label: 'Open settings' },
	{ href: '/app/personalization', label: 'Open personalization' },
	{ href: '/app/analytics', label: 'Open analytics' },
	{ href: '/app/profile-transfer', label: 'Open profile transfer' },
	{ href: '/app/privacy', label: 'Open privacy' }
];

export const profileHubFamilyLinks: readonly FamilyLink[] = [
	...profileFamilyLinks,
	...profileActionFamilyLinks
];

export const personalisationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/billing', label: 'Billing' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/monitor', label: 'Continuous Monitor' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
];

export const sessionOrchestrationFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/presets', label: 'Presets' },
	{ href: '/app/onboarding', label: 'Onboarding' },
	{ href: '/app/group', label: 'Group Session' },
	{ href: '/app/federated', label: 'Federated' },
	{ href: '/app/lazarus', label: 'Lazarus' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/docs', label: 'Docs' }
];

export const onboardingCalibrationActionLink: FamilyLink = {
	href: '/app/calibration',
	label: 'Start Calibration'
};

export const sessionHubFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/workflows', label: 'Workflows' },
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/brain-health', label: 'Brain Health' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/group', label: 'Group' },
	{ href: '/app/partners', label: 'Partners' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/coherence', label: 'Global Coherence' },
	{ href: '/app/recovery', label: 'Error Recovery' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/notifications', label: 'Notifications' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/profile', label: 'Profile' }
];

export const sessionHubPrimaryHref = '/app/sessions';

export const sessionNewActionLink: FamilyLink = { href: '/app/player', label: 'New Session' };

export const sessionStartActionLink: FamilyLink = { href: '/app/player', label: 'Start Session' };

export function sessionReplayActionLink(sessionId: string): FamilyLink {
	return { href: `/app/player?replay=${encodeURIComponent(sessionId)}`, label: 'Replay' };
}

export function sessionDetailActionLink(sessionId: string): FamilyLink {
	return { href: `/app/sessions/${encodeURIComponent(sessionId)}`, label: 'Full Detail' };
}

export const engagementFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/developer', label: 'Developer' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/docs', label: 'Docs' },
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/sessions', label: 'Sessions' }
];

export const gamificationFamilyLinks: readonly FamilyLink[] = [
	...engagementFamilyLinks,
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/xr', label: 'WebXR' }
];

export const vibranaFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/cgp', label: 'Cosmogram' },
	{ href: '/app/cosmic', label: 'Cosmic' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/somatic', label: 'Somatic' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/ssgf', label: 'SSGF' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/developer', label: 'Developer' },
	{ href: '/app/docs', label: 'Docs' },
	{ href: '/app/gamification', label: 'Gamification' }
];

export const docsLauncherLinks: readonly FamilyLink[] = [
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/protocolgen', label: 'Protocol Generator' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/hardware', label: 'Hardware' },
	{ href: '/app/developer', label: 'Developer' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/mobile-pwa', label: 'Mobile App' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/voice-commands', label: 'Voice Commands' },
	{ href: '/app/natural-language', label: 'Natural Language' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/somatic', label: 'Somatic' }
];

export const docsHubLinks: readonly DocsHubLink[] = [
	{ href: '/app/settings', label: 'Settings', note: 'Global configuration and sync' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer', note: 'Selective export, validation, and import recovery' },
	{ href: '/app/mobile-pwa', label: 'Mobile App', note: 'Installable shell and device registration' },
	{ href: '/app/privacy', label: 'Privacy', note: 'Consent, audit, export, and anonymisation' },
	{ href: '/app/voice-commands', label: 'Voice Commands', note: 'Command submission, wake detection, and intents' },
	{ href: '/app/natural-language', label: 'Natural Language', note: 'NLP control, knowledge lookup, and effectiveness' },
	{ href: '/app/cloud', label: 'Cloud Suite', note: 'Cloud sync, studies, consent, and compliance' },
	{ href: '/app/onboarding', label: 'Onboarding', note: 'Initial setup and safety screening' },
	{ href: '/app/tenant', label: 'Tenant Console', note: 'White-label tenant management' },
	{ href: '/app/atlas', label: 'Body Atlas', note: 'Chakras, meridians, and acupoints' },
	{ href: '/app/clinical', label: 'Clinical', note: 'Compliance, outcomes, and FHIR export' },
	{ href: '/app/somatic', label: 'Somatic', note: 'Haptic control and body routing' },
	{ href: '/app/alerts', label: 'Alerts', note: 'Warnings and runtime signals' },
	{ href: '/app/breathpacer', label: 'Breath Pacer', note: 'Resonance tuning and coherence' },
	{ href: '/app/monitor', label: 'Continuous Monitor', note: 'Baseline-aware biometrics monitoring' },
	{ href: '/app/favorites', label: 'Favorites', note: 'Persistent launcher bookmarks' },
	{ href: '/app/protocols', label: 'Protocols', note: 'Protocol library and launch pad' },
	{ href: '/app/player', label: 'Player', note: 'Runtime session controls' },
	{ href: '/app/research', label: 'Research', note: 'Studies and templates' },
	{ href: '/app/devices', label: 'Devices', note: 'Hardware and signal routing' },
	{ href: '/app/biometrics', label: 'Biometrics', note: 'Live metrics and alerts' },
	{ href: '/app/developer', label: 'Developer', note: 'API catalogue and tier limits' },
	{ href: '/app/gamification', label: 'Gamification', note: 'XP, achievements, and skill trees' },
	{ href: '/app/xr', label: 'WebXR', note: 'Immersive environments and rooms' },
	{ href: '/app/vibrana', label: 'VIBRANA', note: 'Sacred geometry resonance' },
	{ href: '/app/ssgf', label: 'SSGF', note: 'Coupled oscillator simulation' }
];

export const docsFeaturedLinks: readonly DocsHubLink[] = [
	{ href: '/app/av-studio', label: 'AV Studio', note: 'Multichannel audio and immersive journeys' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer', note: 'Selective export, validation, and import recovery' },
	{ href: '/app/hardware', label: 'Hardware', note: 'Device connections and runtime alerts' }
];

export const audioLabFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/atlas', label: 'Atlas' },
	{ href: '/app/av-studio', label: 'AV Studio' },
	{ href: '/app/immersive', label: 'Immersive' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/scpn', label: 'SCPN' },
	{ href: '/app/vibrana', label: 'VIBRANA' }
];

export const avStudioFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/hardware', label: 'Hardware' },
	{ href: '/app/vibrana', label: 'VIBRANA' },
	{ href: '/app/ssgf', label: 'SSGF' },
	{ href: '/app/immersive', label: 'Immersive' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/scpn', label: 'SCPN' }
];

export const ssgfFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/scpn', label: 'SCPN' },
	{ href: '/app/player', label: 'Player' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/vibrana', label: 'VIBRANA' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/developer', label: 'Developer' },
	{ href: '/app/docs', label: 'Docs' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }
];

export const scpnFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/ssgf', label: 'SSGF' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }
];

export const playerLaunchFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/audio', label: 'Audio Lab' },
	{ href: '/app/protocols', label: 'Protocols' },
	{ href: '/app/cosmic', label: 'Cosmic' },
	{ href: '/app/cgp', label: 'CGP' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/cymatics', label: 'Cymatics' },
	{ href: '/app/av-studio', label: 'AV Studio' }
];

export const monitoringFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/devices', label: 'Devices' },
	{ href: '/app/hardware', label: 'Hardware' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/cgm', label: 'CGM' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/monitor', label: 'Monitor' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' },
	{ href: '/app/biofeedback', label: 'Biofeedback' }
];

export const biometricsMonitoringPrimaryHref = '/app/biometrics';

export const evsMonitoringPrimaryHref = '/app/evs-dashboard';

export const deviceHubFamilyLinks: readonly FamilyLink[] = [
	...monitoringFamilyLinks,
	{ href: '/app/smart', label: 'Smart' }
];

export const deviceHubPrimaryHref = '/app/devices';

export const closedLoopActionLinks: readonly FamilyLink[] = [
	{ href: '/app/workflows', label: 'Workflows' },
	{ href: '/app/brain-health', label: 'Brain Health' }
];

export const closedLoopMonitoringPrimaryHref = '/app/closedloop-dashboard';

export const closedLoopActionPrimaryHref = '/app/workflows';

export const hardwareFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/devices', label: 'Devices' },
	{ href: '/app/biometrics', label: 'Biometrics' },
	{ href: '/app/cgm', label: 'CGM' },
	{ href: '/app/av-studio', label: 'AV Studio' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }
];

export const cgmFamilyLinks: readonly FamilyLink[] = [
	...monitoringFamilyLinks,
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/therapy', label: 'Therapy' }
];

export const cgmPrimaryHref = '/app/cgm';

export const biofeedbackFamilyLinks: readonly FamilyLink[] = [
	...monitoringFamilyLinks,
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/crossmodal', label: 'Cross-Modal' },
	{ href: '/app/cgm', label: 'CGM' },
	{ href: '/app/calibration', label: 'Calibration' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }
];

export const clinicalFamilyLinks: readonly FamilyLink[] = [
	...monitoringFamilyLinks,
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/fnirs', label: 'fNIRS' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/developer', label: 'Developer Portal' },
	{ href: '/app/xr', label: 'WebXR' },
	{ href: '/app/vibrana', label: 'VIBRANA' }
];

export const healthInsightFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/brain-health', label: 'Brain Health' },
	{ href: '/app/therapy', label: 'Therapy' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
	{ href: '/app/predictive', label: 'Predictive Health' }
];

export const therapySupportFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' }
];

export const brainHealthFamilyLinks: readonly FamilyLink[] = [
	...healthInsightFamilyLinks,
	...monitoringFamilyLinks
];

export const brainHealthPrimaryHrefs: readonly string[] = [
	'/app/brain-health',
	'/app/closedloop-dashboard'
];

export const brainHealthSessionActionLinks: readonly FamilyLink[] = [
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }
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

export const settingsFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/reporting', label: 'Reports' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/mobile-pwa', label: 'Mobile App' },
	{ href: '/app/sync', label: 'Sync Center' },
	{ href: '/app/notifications', label: 'Notification Center' },
	{ href: '/app/cloud', label: 'Cloud Suite' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/onboarding', label: 'Onboarding' },
	{ href: '/app/tenant', label: 'Tenant Console' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/group', label: 'Group Session' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/billing', label: 'Billing' }
];

export const responseControlFamilyLinks: readonly FamilyLink[] = [
	{ href: '/app/alerts', label: 'Alerts' },
	{ href: '/app/notifications', label: 'Notifications' },
	{ href: '/app/messages', label: 'Messages' },
	{ href: '/app/monitor', label: 'Monitor' },
	{ href: '/app/recovery', label: 'Error Recovery' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/clinical', label: 'Clinical' },
	{ href: '/app/cgm', label: 'CGM' },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/coherence', label: 'Global Coherence' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/atlas', label: 'Body Atlas' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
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
