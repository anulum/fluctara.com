// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Family Navigation Tests
import { describe, expect, it } from 'vitest';
import {
	collaborationFamilyLinks,
	collaborationMessagingFamilyLinks,
	familyLinkVariant,
	familyLinkVariantByHref,
	filterFamilyLinksByHref,
	firstFamilyLinkVariant,
	socialCollaborationFamilyLinks,
	communityGroupSessionActionLink,
	bodyMapFamilyLinks,
	somaticFamilyLinks,
	atlasFamilyLinks,
	chakraSystemFamilyLinks,
	experienceFamilyLinks,
	coherenceMultipersonActionLink,
	cloudFamilyLinks,
	intelligenceFamilyLinks,
	analyticsHubFamilyLinks,
	intelligenceWorkflowFamilyLinks,
	smartActionFamilyLinks,
	aiCoachFamilyLinks,
	protocolPlanningFamilyLinks,
	protocolLibraryPrimaryHref,
	protocolActionFamilyLinks,
	favoritesFamilyLinks,
	protocolLaunchActionLink,
	platformFamilyLinks,
	developerFamilyLinks,
	developerPortalFamilyLinks,
	researchFamilyLinks,
	discoveriesFamilyLinks,
	notificationFamilyLinks,
	notificationActionFamilyLinks,
	operationalFamilyLinks,
	recoveryFamilyLinks,
	recoveryOperationsFamilyLinks,
	profileFamilyLinks,
	profileActionFamilyLinks,
	profileHubFamilyLinks,
	personalisationFamilyLinks,
	engagementFamilyLinks,
	gamificationFamilyLinks,
	onboardingCalibrationActionLink,
	sessionOrchestrationFamilyLinks,
	vibranaFamilyLinks,
	xrFamilyLinks,
	docsLauncherLinks,
	docsHubLinks,
	docsFeaturedLinks,
	audioLabFamilyLinks,
	avStudioFamilyLinks,
	ssgfFamilyLinks,
	scpnFamilyLinks,
	playerLaunchFamilyLinks,
	monitoringFamilyLinks,
	biometricsMonitoringPrimaryHref,
	evsMonitoringPrimaryHref,
	deviceHubFamilyLinks,
	deviceHubPrimaryHref,
	closedLoopActionLinks,
	closedLoopActionPrimaryHref,
	closedLoopMonitoringPrimaryHref,
	hardwareFamilyLinks,
	cgmFamilyLinks,
	cgmPrimaryHref,
	biofeedbackFamilyLinks,
	brainHealthFamilyLinks,
	brainHealthPrimaryHrefs,
	brainHealthSessionActionLinks,
	clinicalFamilyLinks,
	healthInsightFamilyLinks,
	therapySupportFamilyLinks,
	sessionHubFamilyLinks,
	sessionHubPrimaryHref,
	sessionDetailActionLink,
	sessionNewActionLink,
	sessionReplayActionLink,
	sessionStartActionLink,
	profileTransferFamilyLinks,
	settingsFamilyLinks,
	responseControlFamilyLinks,
	voiceForecastFamilyLinks,
	wellnessFamilyLinks,
	sleepFamilyLinks,
	voiceSupportFamilyLinks,
	cymaticsFamilyLinks,
	syncFamilyLinks,
	cosmicGeometryFamilyLinks
} from '../families';

describe('family navigation links', () => {
	it('returns button variants for active family hrefs', () => {
		expect(familyLinkVariant('/app/sessions', '/app/sessions')).toBe('secondary');
		expect(familyLinkVariant('/app/export', '/app/sessions')).toBe('ghost');
		expect(familyLinkVariant('/app/brain-health', ['/app/brain-health', '/app/closedloop-dashboard'])).toBe(
			'secondary'
		);
		expect(familyLinkVariant('/app/recovery', '/app/recovery', 'primary', 'secondary')).toBe(
			'primary'
		);
		expect(familyLinkVariant('/app/clinical', '/app/recovery', 'primary', 'secondary')).toBe(
			'secondary'
		);
		expect(
			familyLinkVariantByHref('/app/protocols', {
				'/app/protocols': 'primary',
				'/app/player': 'secondary'
			})
		).toBe('primary');
		expect(
			familyLinkVariantByHref('/app/player', {
				'/app/protocols': 'primary',
				'/app/player': 'secondary'
			})
		).toBe('secondary');
		expect(
			familyLinkVariantByHref(
				'/app/favorites',
				{
					'/app/protocols': 'primary',
					'/app/player': 'secondary'
				},
				'secondary'
			)
		).toBe('secondary');
		expect(firstFamilyLinkVariant('/app/player', cosmicGeometryFamilyLinks)).toBe('secondary');
		expect(firstFamilyLinkVariant('/app/protocols', cosmicGeometryFamilyLinks)).toBe('ghost');
		expect(firstFamilyLinkVariant(settingsFamilyLinks[0]?.href ?? '', settingsFamilyLinks, 'primary')).toBe(
			'primary'
		);
		expect(filterFamilyLinksByHref(sessionHubFamilyLinks, ['/app/export', '/app/sessions'])).toEqual([
			expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
			expect.objectContaining({ href: '/app/export', label: 'Export' })
		]);
		expect(filterFamilyLinksByHref(sessionHubFamilyLinks, ['/app/unknown'])).toEqual([]);
	});

	it('keeps collaboration surfaces grouped', () => {
		expect(collaborationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/onboarding', label: 'Onboarding' })
			])
		);
	});

	it('keeps social collaboration surfaces grouped', () => {
		expect(socialCollaborationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/group', label: 'Group Session' }),
				expect.objectContaining({ href: '/app/multiperson', label: 'Multiperson Session' }),
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' }),
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/research-collab', label: 'Research Collab' })
			])
		);
		expect(communityGroupSessionActionLink).toEqual(
			expect.objectContaining({ href: '/app/group', label: 'Join' })
		);
	});

	it('keeps collaboration messaging surfaces grouped', () => {
		expect(collaborationMessagingFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/notifications', label: 'Notifications' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' }),
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/partners', label: 'Partners' })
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
		expect(notificationActionFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/messages', label: 'Message prefs' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync' })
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

	it('keeps CGM surfaces grouped', () => {
		expect(cgmFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' })
			])
		);
		expect(cgmPrimaryHref).toBe('/app/cgm');
	});

	it('keeps biofeedback surfaces grouped', () => {
		expect(biofeedbackFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' })
			])
		);
	});

	it('keeps clinical surfaces grouped', () => {
		expect(clinicalFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/gamification', label: 'Gamification' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer Portal' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' })
			])
		);
	});

	it('keeps brain health surfaces grouped', () => {
		expect(brainHealthFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/sleep', label: 'Sleep & Dreams' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' })
			])
		);
		expect(brainHealthPrimaryHrefs).toEqual(['/app/brain-health', '/app/closedloop-dashboard']);
		expect(brainHealthSessionActionLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' })
			])
		);
	});

	it('keeps recovery shortcuts grouped', () => {
		expect(recoveryFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/coherence', label: 'Global Coherence' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' })
			])
		);
	});

	it('keeps recovery operations surfaces grouped', () => {
		expect(recoveryOperationsFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Continuous Monitor' }),
				expect.objectContaining({ href: '/app/recovery', label: 'Error Recovery' }),
				expect.objectContaining({ href: '/app/spaceweather', label: 'Space Weather' }),
				expect.objectContaining({ href: '/app/notifications', label: 'Notifications' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' }),
				expect.objectContaining({ href: '/app/coherence', label: 'Global Coherence' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' })
			])
		);
	});

	it('keeps the voice and forecasting surfaces grouped', () => {
		expect(voiceForecastFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/voice', label: 'Voice AI' }),
				expect.objectContaining({ href: '/app/voice-commands', label: 'Voice Commands' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/temporal', label: 'Temporal Intelligence' })
			])
		);
		expect(wellnessFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/lazarus', label: 'Lazarus' }),
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' })
			])
		);
		expect(sleepFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' })
			])
		);
		expect(voiceSupportFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/lazarus', label: 'Lazarus' }),
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' })
			])
		);
		expect(cymaticsFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/cosmic', label: 'Cosmic' }),
				expect.objectContaining({ href: '/app/cgp', label: 'Cosmogram' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' }),
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' })
			])
		);
		expect(intelligenceFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/voice', label: 'Voice AI' })
			])
		);
	});

	it('keeps intelligence workflow surfaces grouped', () => {
		expect(intelligenceWorkflowFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/ai-gen', label: 'AI Generator' }),
				expect.objectContaining({ href: '/app/natural-language', label: 'Natural Language' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/presets', label: 'Presets' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' })
			])
		);
	});

	it('keeps smart action launcher surfaces grouped', () => {
		expect(smartActionFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' })
			])
		);
	});

	it('keeps AI coach launcher surfaces grouped', () => {
		expect(aiCoachFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/presets', label: 'Presets' }),
				expect.objectContaining({ href: '/app/marketplace-browse', label: 'Marketplace' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' })
			])
		);
	});

	it('keeps the analytics hub surfaces grouped', () => {
		expect(analyticsHubFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/ai-gen', label: 'AI Generator' }),
				expect.objectContaining({ href: '/app/natural-language', label: 'Natural Language' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/temporal', label: 'Temporal Intelligence' }),
				expect.objectContaining({ href: '/app/voice-commands', label: 'Voice Commands' }),
				expect.objectContaining({ href: '/app/voice', label: 'Voice AI' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' }),
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' })
			])
		);
	});

	it('keeps research and protocol planning surfaces grouped', () => {
		expect(researchFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/export', label: 'Export' })
			])
		);
		expect(discoveriesFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/temporal', label: 'Temporal Intelligence' }),
				expect.objectContaining({ href: '/app/sleep', label: 'Sleep & Dreams' }),
				expect.objectContaining({ href: '/app/spaceweather', label: 'Space Weather' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' })
			])
		);
		expect(protocolPlanningFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/ai-gen', label: 'AI Generator' }),
				expect.objectContaining({ href: '/app/marketplace-browse', label: 'Marketplace' })
			])
		);
		expect(protocolLibraryPrimaryHref).toBe('/app/protocols');
	});

	it('keeps protocol action shortcuts grouped', () => {
		expect(protocolActionFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' })
			])
		);
	});

	it('keeps favorites launcher surfaces grouped', () => {
		expect(favoritesFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/presets', label: 'Presets' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Gen' }),
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/marketplace-browse', label: 'Marketplace' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' })
			])
		);
		expect(protocolLaunchActionLink('protocol/id 1')).toEqual(
			expect.objectContaining({ href: '/app/player?protocol=protocol%2Fid%201', label: 'Launch' })
		);
		expect(protocolLaunchActionLink('missing-protocol', false)).toEqual(
			expect.objectContaining({ href: '/app/player', label: 'Launch' })
		);
	});

	it('keeps body mapping surfaces grouped', () => {
		expect(bodyMapFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/cgp', label: 'Cosmogram' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/somatic', label: 'Somatic' })
			])
		);
		expect(somaticFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' })
			])
		);
		expect(atlasFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' })
			])
		);
	});

	it('keeps chakra system launcher surfaces grouped', () => {
		expect(chakraSystemFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/atlas', label: 'Atlas' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' })
			])
		);
	});

	it('keeps cosmic geometry surfaces grouped', () => {
		expect(cosmicGeometryFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/cosmic', label: 'Cosmic' }),
				expect.objectContaining({ href: '/app/cgp', label: 'Cosmogram' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' }),
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/somatic', label: 'Somatic' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' }),
				expect.objectContaining({ href: '/app/chakra-system', label: 'Chakra System' }),
				expect.objectContaining({ href: '/app/lazarus', label: 'Lazarus' })
			])
		);
	});

	it('keeps platform surfaces grouped', () => {
		expect(platformFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/billing', label: 'Billing' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/partners', label: 'Partners' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer Portal' })
			])
		);
	});

	it('keeps developer surfaces grouped', () => {
		expect(developerFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' })
			])
		);
	});

	it('keeps developer portal surfaces grouped', () => {
		expect(developerPortalFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/billing', label: 'Billing' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/partners', label: 'Partners' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/marketplace-browse', label: 'Marketplace' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer Portal' }),
				expect.objectContaining({ href: '/app/tenant', label: 'Tenant Console' }),
				expect.objectContaining({ href: '/app/mobile-pwa', label: 'Mobile App' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' })
			])
		);
	});

	it('keeps immersive experience surfaces grouped', () => {
		expect(experienceFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/immersive', label: 'Immersive Audio' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' }),
				expect.objectContaining({ href: '/app/sleep', label: 'Sleep & Dreams' }),
				expect.objectContaining({ href: '/app/coherence', label: 'Global Coherence' })
			])
		);
		expect(coherenceMultipersonActionLink).toEqual(
			expect.objectContaining({ href: '/app/multiperson', label: 'Open multiperson' })
		);
	});

	it('keeps WebXR launcher surfaces grouped', () => {
		expect(xrFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/immersive', label: 'Immersive Audio' }),
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' }),
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' }),
				expect.objectContaining({ href: '/app/gamification', label: 'Gamification' })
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
		expect(profileActionFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/settings', label: 'Open settings' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Open personalization' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Open analytics' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Open profile transfer' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Open privacy' })
			])
		);
		expect(profileTransferFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' })
			])
		);
	});

	it('keeps profile hub surfaces grouped', () => {
		expect(profileHubFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/billing', label: 'Billing' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' }),
				expect.objectContaining({ href: '/app/settings', label: 'Open settings' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Open personalization' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Open analytics' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Open profile transfer' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Open privacy' })
			])
		);
	});

	it('keeps settings surfaces grouped', () => {
		expect(settingsFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reports' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/mobile-pwa', label: 'Mobile App' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' }),
				expect.objectContaining({ href: '/app/notifications', label: 'Notification Center' }),
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/onboarding', label: 'Onboarding' }),
				expect.objectContaining({ href: '/app/tenant', label: 'Tenant Console' }),
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/group', label: 'Group Session' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/export', label: 'Export' }),
				expect.objectContaining({ href: '/app/billing', label: 'Billing' })
			])
		);
	});

	it('keeps response control surfaces grouped', () => {
		expect(responseControlFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/notifications', label: 'Notifications' }),
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/recovery', label: 'Error Recovery' }),
				expect.objectContaining({ href: '/app/spaceweather', label: 'Space Weather' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' }),
				expect.objectContaining({ href: '/app/sleep', label: 'Sleep & Dreams' }),
				expect.objectContaining({ href: '/app/temporal', label: 'Temporal Intelligence' }),
				expect.objectContaining({ href: '/app/coherence', label: 'Global Coherence' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/personalization', label: 'Personalisation' }),
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' }),
				expect.objectContaining({ href: '/app/favorites', label: 'Favorites' })
			])
		);
	});

	it('keeps personalisation surfaces grouped', () => {
		expect(personalisationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/billing', label: 'Billing' }),
				expect.objectContaining({ href: '/app/ai', label: 'AI Coach' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/studies', label: 'Studies' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' })
			])
		);
	});

	it('keeps session orchestration surfaces grouped', () => {
		expect(sessionOrchestrationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/presets', label: 'Presets' }),
				expect.objectContaining({ href: '/app/onboarding', label: 'Onboarding' }),
				expect.objectContaining({ href: '/app/group', label: 'Group Session' }),
				expect.objectContaining({ href: '/app/federated', label: 'Federated' }),
				expect.objectContaining({ href: '/app/lazarus', label: 'Lazarus' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' })
			])
		);
		expect(onboardingCalibrationActionLink).toEqual(
			expect.objectContaining({ href: '/app/calibration', label: 'Start Calibration' })
		);
	});

	it('keeps engagement surfaces grouped', () => {
		expect(engagementFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/developer', label: 'Developer' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/research-collab', label: 'Research Collab' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' })
			])
		);
		expect(gamificationFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/developer', label: 'Developer' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/profile', label: 'Profile' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/research-collab', label: 'Research Collab' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' })
			])
		);
	});

	it('keeps vibrana surfaces grouped', () => {
		expect(vibranaFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/cgp', label: 'Cosmogram' }),
				expect.objectContaining({ href: '/app/cosmic', label: 'Cosmic' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/fnirs', label: 'fNIRS' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/somatic', label: 'Somatic' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/player', label: 'Player' })
			])
		);
	});

	it('keeps docs hub surfaces grouped', () => {
		expect(docsLauncherLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/protocolgen', label: 'Protocol Generator' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer' }),
				expect.objectContaining({ href: '/app/gamification', label: 'Gamification' }),
				expect.objectContaining({ href: '/app/mobile-pwa', label: 'Mobile App' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/voice-commands', label: 'Voice Commands' }),
				expect.objectContaining({ href: '/app/natural-language', label: 'Natural Language' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/somatic', label: 'Somatic' })
			])
		);
		expect(docsHubLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/mobile-pwa', label: 'Mobile App' }),
				expect.objectContaining({ href: '/app/privacy', label: 'Privacy' }),
				expect.objectContaining({ href: '/app/voice-commands', label: 'Voice Commands' }),
				expect.objectContaining({ href: '/app/natural-language', label: 'Natural Language' }),
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/onboarding', label: 'Onboarding' })
			])
		);
		expect(docsFeaturedLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/profile-transfer', label: 'Profile Transfer' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' })
			])
		);
	});

	it('keeps audio lab surfaces grouped', () => {
		expect(audioLabFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Atlas' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/immersive', label: 'Immersive' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' })
			])
		);
	});

	it('keeps AV Studio launcher surfaces grouped', () => {
		expect(avStudioFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' }),
				expect.objectContaining({ href: '/app/immersive', label: 'Immersive' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' })
			])
		);
	});

	it('keeps SSGF launcher surfaces grouped', () => {
		expect(ssgfFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/scpn', label: 'SCPN' }),
				expect.objectContaining({ href: '/app/player', label: 'Player' }),
				expect.objectContaining({ href: '/app/xr', label: 'WebXR' }),
				expect.objectContaining({ href: '/app/vibrana', label: 'VIBRANA' }),
				expect.objectContaining({ href: '/app/atlas', label: 'Body Atlas' }),
				expect.objectContaining({ href: '/app/developer', label: 'Developer' }),
				expect.objectContaining({ href: '/app/docs', label: 'Docs' }),
				expect.objectContaining({ href: '/app/gamification', label: 'Gamification' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' })
			])
		);
	});

	it('keeps SCPN launcher surfaces grouped', () => {
		expect(scpnFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/ssgf', label: 'SSGF' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' })
			])
		);
	});

	it('keeps player launch surfaces grouped', () => {
		expect(playerLaunchFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/protocols', label: 'Protocols' }),
				expect.objectContaining({ href: '/app/cosmic', label: 'Cosmic' }),
				expect.objectContaining({ href: '/app/cgp', label: 'CGP' }),
				expect.objectContaining({ href: '/app/crossmodal', label: 'Cross-Modal' }),
				expect.objectContaining({ href: '/app/cymatics', label: 'Cymatics' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' })
			])
		);
	});

	it('keeps monitoring surfaces grouped', () => {
		expect(monitoringFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/monitor', label: 'Monitor' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' }),
				expect.objectContaining({ href: '/app/biofeedback', label: 'Biofeedback' })
			])
		);
		expect(biometricsMonitoringPrimaryHref).toBe('/app/biometrics');
		expect(evsMonitoringPrimaryHref).toBe('/app/evs-dashboard');
		expect(deviceHubFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/hardware', label: 'Hardware' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' })
			])
		);
		expect(deviceHubPrimaryHref).toBe('/app/devices');
		expect(closedLoopActionLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/workflows', label: 'Workflows' }),
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' })
			])
		);
		expect(closedLoopMonitoringPrimaryHref).toBe('/app/closedloop-dashboard');
		expect(closedLoopActionPrimaryHref).toBe('/app/workflows');
	});

	it('keeps hardware launcher surfaces grouped', () => {
		expect(hardwareFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/clinical', label: 'Clinical' }),
				expect.objectContaining({ href: '/app/devices', label: 'Devices' }),
				expect.objectContaining({ href: '/app/biometrics', label: 'Biometrics' }),
				expect.objectContaining({ href: '/app/cgm', label: 'CGM' }),
				expect.objectContaining({ href: '/app/av-studio', label: 'AV Studio' }),
				expect.objectContaining({ href: '/app/calibration', label: 'Calibration' }),
				expect.objectContaining({ href: '/app/alerts', label: 'Alerts' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/closedloop-dashboard', label: 'Closed-Loop' })
			])
		);
	});

	it('keeps health insight surfaces grouped', () => {
		expect(healthInsightFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' }),
				expect.objectContaining({ href: '/app/therapy', label: 'Therapy' }),
				expect.objectContaining({ href: '/app/analytics', label: 'Analytics' }),
				expect.objectContaining({ href: '/app/smart', label: 'Smart' }),
				expect.objectContaining({ href: '/app/wellness', label: 'Wellness AI' }),
				expect.objectContaining({ href: '/app/sleep', label: 'Sleep & Dreams' }),
				expect.objectContaining({ href: '/app/breathpacer', label: 'Breath Pacer' }),
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/evs-dashboard', label: 'EVS Dashboard' }),
				expect.objectContaining({ href: '/app/predictive', label: 'Predictive Health' })
			])
		);
		expect(therapySupportFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/education', label: 'Learn' }),
				expect.objectContaining({ href: '/app/discoveries', label: 'Discoveries' })
			])
		);
	});

	it('keeps session hub surfaces grouped', () => {
		expect(sessionHubFamilyLinks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ href: '/app/sessions', label: 'Sessions' }),
				expect.objectContaining({ href: '/app/workflows', label: 'Workflows' }),
				expect.objectContaining({ href: '/app/audio', label: 'Audio Lab' }),
				expect.objectContaining({ href: '/app/brain-health', label: 'Brain Health' }),
				expect.objectContaining({ href: '/app/export', label: 'Export' }),
				expect.objectContaining({ href: '/app/research', label: 'Research' }),
				expect.objectContaining({ href: '/app/reporting', label: 'Reporting' }),
				expect.objectContaining({ href: '/app/enterprise', label: 'Enterprise' }),
				expect.objectContaining({ href: '/app/community', label: 'Community' }),
				expect.objectContaining({ href: '/app/group', label: 'Group' }),
				expect.objectContaining({ href: '/app/partners', label: 'Partners' }),
				expect.objectContaining({ href: '/app/messages', label: 'Messages' }),
				expect.objectContaining({ href: '/app/research-collab', label: 'Research Collab' }),
				expect.objectContaining({ href: '/app/coherence', label: 'Global Coherence' }),
				expect.objectContaining({ href: '/app/recovery', label: 'Error Recovery' }),
				expect.objectContaining({ href: '/app/sync', label: 'Sync Center' }),
				expect.objectContaining({ href: '/app/notifications', label: 'Notifications' }),
				expect.objectContaining({ href: '/app/cloud', label: 'Cloud Suite' }),
				expect.objectContaining({ href: '/app/settings', label: 'Settings' }),
				expect.objectContaining({ href: '/app/profile', label: 'Profile' })
			])
		);
		expect(sessionHubPrimaryHref).toBe('/app/sessions');
		expect(sessionNewActionLink).toEqual(
			expect.objectContaining({ href: '/app/player', label: 'New Session' })
		);
		expect(sessionStartActionLink).toEqual(
			expect.objectContaining({ href: '/app/player', label: 'Start Session' })
		);
		expect(sessionReplayActionLink('session/id 1')).toEqual(
			expect.objectContaining({ href: '/app/player?replay=session%2Fid%201', label: 'Replay' })
		);
		expect(sessionDetailActionLink('session/id 1')).toEqual(
			expect.objectContaining({ href: '/app/sessions/session%2Fid%201', label: 'Full Detail' })
		);
	});
});
