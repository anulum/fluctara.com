// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend-wired page functionality E2E tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';
import { trackApiTraffic, waitForApiPrefix, waitForNoApiFailures } from './helpers/api';

test.describe('backend-wired page functionality', () => {
	test('atlas loads live data and opens a chakra detail', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/atlas');
			await expect(page.getByRole('heading', { level: 2, name: 'Body Atlas' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/atlas/chakras');
			await waitForApiPrefix(traffic, '/api/v1/atlas/meridians');
			await waitForApiPrefix(traffic, '/api/v1/atlas/acupoints');
			await waitForApiPrefix(traffic, '/api/v1/atlas/active-meridian');
			await waitForApiPrefix(traffic, '/api/v1/atlas/scpn-mapping/5');
			await expect(page.locator('[data-test="body-atlas-workspace"]')).toBeVisible();

			await page.locator('.chakra-card').first().click();
			await waitForApiPrefix(traffic, '/api/v1/atlas/chakras/');
			await expect(page.locator('.detail-panel h4').first()).toBeVisible();

			await page.locator('.layer-grid').getByRole('button', { name: 'L7' }).click();
			await waitForApiPrefix(traffic, '/api/v1/atlas/scpn-mapping/7');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('predictive page loads risk data and computes a forecast', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/predictive');
			await expect(page.getByRole('heading', { level: 2, name: 'Predictive Health' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/predictive/metrics');
			await waitForApiPrefix(traffic, '/api/v1/predictive/risk/');
			await waitForApiPrefix(traffic, '/api/v1/predictive/interventions');

			await page.getByRole('button', { name: 'Forecast' }).click();
			await waitForApiPrefix(traffic, '/api/v1/predictive/forecast/');
			await expect(page.locator('.forecast-result')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('protocol generator loads data and produces an efficacy result', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/protocolgen');
			await expect(page.getByRole('heading', { level: 2, name: 'Protocol Generator' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/protocolgen/goals');
			await waitForApiPrefix(traffic, '/api/v1/protocolgen/templates');
			await waitForApiPrefix(traffic, '/api/v1/protocolgen/blueprints');
			await waitForApiPrefix(traffic, '/api/v1/protocolgen/recommendations/');

			await page.getByRole('button', { name: 'Generate' }).click();
			await waitForApiPrefix(traffic, '/api/v1/protocolgen/efficacy/');
			await expect(page.getByText('Efficacy Analysis', { exact: false })).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('voice ai loads twin data and runs voice analysis', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/voice');
			await expect(page.getByRole('heading', { level: 2, name: 'Voice AI' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/voiceai/twin/');
			await waitForApiPrefix(traffic, '/api/v1/voiceai/voice/history/');
			await waitForApiPrefix(traffic, '/api/v1/voiceai/soundscape/types');

			await page.getByRole('button', { name: 'Analyse Voice' }).click();
			await waitForApiPrefix(traffic, '/api/v1/voiceai/voice/analyze');
			await expect(page.locator('.analysis-result')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('wellness ai loads dashboard data and records a metric', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/wellness');
			await expect(page.getByRole('heading', { level: 2, name: 'Wellness AI' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/wellnessai/dashboard/');
			await waitForApiPrefix(traffic, '/api/v1/wellnessai/predict');
			await waitForApiPrefix(traffic, '/api/v1/wellnessai/risk/');
			await waitForApiPrefix(traffic, '/api/v1/wellnessai/recommendations');

			await page.locator('.score-btn').first().click();
			await waitForApiPrefix(traffic, '/api/v1/wellnessai/data/record');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('sleep page loads profiles and starts a sleep session', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/sleep');
			await expect(page.getByRole('heading', { level: 2, name: 'Sleep & Dreams' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/sleep/sessions');
			await waitForApiPrefix(traffic, '/api/v1/sleep/circadian/');
			await waitForApiPrefix(traffic, '/api/v1/sleep/stages');

			await page.locator('.stage-card').nth(2).click();
			await waitForApiPrefix(traffic, '/api/v1/sleep/sessions/start');
			await expect(page.getByText('Session Active')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('settings page loads privacy and sync state, then creates a backup', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/settings');
			await expect(page.getByRole('heading', { level: 2, name: 'Settings' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/privacy/consent/');
			await waitForApiPrefix(traffic, '/api/v1/sync/backups/');

			await page.getByRole('button', { name: 'Create backup' }).click();
			await waitForApiPrefix(traffic, '/api/v1/sync/backup');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('billing page loads subscription state without backend errors', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/billing');
			await expect(page.getByRole('heading', { level: 2, name: 'Billing & Subscription' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/billing/tier/');
			await waitForApiPrefix(traffic, '/api/v1/billing/subscription/');
			await waitForApiPrefix(traffic, '/api/v1/billing/invoices/');
			await waitForApiPrefix(traffic, '/api/v1/billing/mode');
			await waitForApiPrefix(traffic, '/api/v1/membership/limits/');
			await expect(page.locator('.plan.current')).toHaveCount(1);
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('enterprise page loads enterprise status and refreshes it', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/enterprise');
			await expect(page.getByRole('heading', { level: 2, name: 'Enterprise Hub' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v3/enterprise/status');

			const refreshResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v3/enterprise/status') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Refresh status' }).click();
			await refreshResponse;

			await expect(page.getByText('hipaa_compliance')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('developer portal issues a compat API key and loads usage', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const keyName = `Playwright SDK ${Date.now()}`;
		try {
			await authAndGo(page, '/app/developer');
			await expect(page.getByRole('heading', { level: 2, name: 'Developer Portal' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v3/developer/catalogue');
			await waitForApiPrefix(traffic, '/api/v3/developer/tiers');
			await waitForApiPrefix(traffic, '/api/v3/developer/keys');

			await page.getByLabel('Key name').fill(keyName);
			await page.locator('select').first().selectOption('pro');

			const issueResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v3/developer/keys') &&
				response.status() === 200
			);
			const usageResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v3\/developer\/keys\/[^/]+\/usage$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Issue key' }).click();
			await issueResponse;
			await usageResponse;

			await expect(page.locator('.developer-key-card').first()).toContainText(keyName);
			await expect(page.getByText('Save this key now', { exact: false })).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('partners hub registers a partner and configures a webhook', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		try {
			await authAndGo(page, '/app/partners');
			await expect(page.getByRole('heading', { level: 2, name: 'Partners Hub' })).toBeVisible();

			await page.getByLabel('Partner name').fill(`Partner ${suffix}`);
			await page.getByLabel('Email').fill(`partner+${suffix}@test.local`);
			await page.getByLabel('Company').fill(`Company ${suffix}`);

			const registerResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v4/partners') &&
				response.status() === 200
			);
			const usageResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v4/partners/') &&
				response.url().includes('/usage') &&
				response.status() === 200
			);
			const rateLimitResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v4/partners/') &&
				response.url().includes('/rate-limit') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Register partner' }).click();
			await registerResponse;
			await usageResponse;
			await rateLimitResponse;

			const webhookResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v4/partners/') &&
				response.url().includes('/webhooks') &&
				!response.url().includes('/history') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Configure webhook' }).click();
			await webhookResponse;

			await expect(page.locator('.partner-summary')).toContainText('Partner ID');
			await expect(page.getByText('Events:', { exact: false })).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('tenant console creates a tenant, saves branding, adds a member, and exports data', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		try {
			await authAndGo(page, '/app/tenant');
			await expect(page.getByRole('heading', { level: 2, name: 'Tenant Console' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v3/tenant/status');
			await waitForApiPrefix(traffic, '/api/v3/tenant/tenants');

			await page.getByLabel('Tenant name').fill(`Tenant ${suffix}`);
			await page.getByLabel('Contact email').fill(`tenant+${suffix}@test.local`);
			await page.locator('select').first().selectOption('professional');

			const createResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v3/tenant/tenants') &&
				response.status() === 200
			);
			const brandingLoad = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v3/tenant/tenants/') &&
				response.url().includes('/branding') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Create tenant' }).click();
			await createResponse;
			await brandingLoad;

			const saveBranding = page.waitForResponse((response) =>
				response.request().method() === 'PUT' &&
				response.url().includes('/api/v3/tenant/tenants/') &&
				response.url().includes('/branding') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Save branding' }).click();
			await saveBranding;

			await page.getByLabel('Member email').fill(`member+${suffix}@test.local`);
			await page.getByLabel('Member name').fill(`Member ${suffix}`);
			const addMember = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v3/tenant/tenants/') &&
				response.url().includes('/members') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Add member' }).click();
			await addMember;

			const exportResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v3/tenant/tenants/') &&
				response.url().includes('/export') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Export tenant' }).click();
			await exportResponse;

			await expect(page.locator('.tenant-export')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('multiperson page rejoins a persisted room, starts a session, applies sync mode, and updates biometrics', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		try {
			await authAndGo(page, '/app/multiperson');
			await expect(page.getByRole('heading', { level: 2, name: 'Multiperson Session' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v2/multiperson/status');

			await page.getByLabel('Room name').fill(`Room ${suffix}`);
			await page.getByLabel('Host name').fill(`Host ${suffix}`);

			const createRoom = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v2/multiperson/rooms') &&
				response.status() === 200
			);
			const roomLoad = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/multiperson\/rooms\/[^/]+$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Create room' }).click();
			await createRoom;
			await roomLoad;
			const joinCode = ((await page.locator('code').first().textContent()) ?? '').trim();
			expect(joinCode).toHaveLength(6);

			await page.reload();
			await expect(page.getByRole('heading', { level: 2, name: 'Multiperson Session' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v2/multiperson/status');
			await page.getByLabel('Guest name').fill(`Guest ${suffix}`);
			await page.getByLabel('Existing join code').fill(joinCode);
			const joinRoom = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v2/multiperson/rooms/join/') &&
				response.status() === 200
			);
			const restoredRoom = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/multiperson\/rooms\/[^/]+$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Join existing room' }).click();
			await joinRoom;
			await restoredRoom;
			await expect(page.locator('.participant-list').getByText(`Guest ${suffix}`)).toBeVisible();

			const startSession = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v2/multiperson/rooms/') &&
				response.url().includes('/start?user_id=') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Start session' }).click();
			await startSession;

			await page.getByLabel('Control sync mode').selectOption('democratic');
			const syncMode = page.waitForResponse((response) =>
				response.request().method() === 'PUT' &&
				response.url().includes('/api/v2/multiperson/rooms/') &&
				response.url().includes('/sync-mode?') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Apply sync mode' }).click();
			await syncMode;

			await page.getByLabel('Heart rate').fill('72');
			await page.getByLabel('HRV').fill('58');
			await page.getByLabel('Breath rate').fill('7');
			await page.getByLabel('Coherence').fill('0.91');
			const biometrics = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v2/multiperson/rooms/') &&
				response.url().includes('/biometrics?user_id=') &&
				response.status() === 200
			);
			const coherenceResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v2/multiperson/rooms/') &&
				response.url().includes('/coherence') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Update biometrics' }).click();
			await biometrics;
			await coherenceResponse;

			await expect(page.getByText('0.91')).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('monitor page saves a baseline, starts a session, submits a sample, acknowledges an alert, and stops', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/monitor');
			await expect(page.getByRole('heading', { level: 2, name: 'Continuous Monitor' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v2/monitor/status');
			await waitForApiPrefix(traffic, '/api/v2/monitor/baseline/');

			const baselineResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v2/monitor/baseline') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Save baseline' }).click();
			await baselineResponse;

			const startResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v2/monitor/session/start') &&
				response.status() === 200
			);
			const stateResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/monitor\/session\/[^/]+\/state$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Start monitor session' }).click();
			await startResponse;
			await stateResponse;

			const sampleResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v2\/monitor\/session\/[^/]+\/sample$/.test(response.url()) &&
				response.status() === 200
			);
			const sampleStateResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/monitor\/session\/[^/]+\/state$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Submit sample' }).click();
			await sampleResponse;
			await sampleStateResponse;

			await expect(page.locator('.monitor-alert').first()).toBeVisible();

			const acknowledgeResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v2\/monitor\/session\/[^/]+\/alert\/[^/]+\/acknowledge$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Acknowledge alert' }).first().click();
			await acknowledgeResponse;

			const stopResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v2\/monitor\/session\/[^/]+\/stop$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Stop session' }).click();
			await stopResponse;

			await expect(page.locator('.monitor-summary')).toContainText('completed');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('breath pacer page recommends a pattern, starts a session, updates HRV, and stops cleanly', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		try {
			await authAndGo(page, '/app/breathpacer');
			await expect(page.getByRole('heading', { level: 2, name: 'Breath Pacer' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v2/breath-pacer/status');
			await waitForApiPrefix(traffic, '/api/v2/breath-pacer/patterns');
			await waitForApiPrefix(traffic, '/api/v2/breath-pacer/resonance/user/');

			const recommendResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v2/breath-pacer/recommend?') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Recommend pattern' }).click();
			await recommendResponse;
			await expect(page.locator('.recommendation')).toContainText('Physiological Sigh');

			const startResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().includes('/api/v2/breath-pacer/session/start?user_id=') &&
				response.status() === 200
			);
			const stateResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/breath-pacer\/session\/[^/?]+$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Start breath session' }).click();
			await startResponse;
			await stateResponse;

			const hrvResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v2\/breath-pacer\/session\/[^/]+\/hrv$/.test(response.url()) &&
				response.status() === 200
			);
			const hrvStateResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				/\/api\/v2\/breath-pacer\/session\/[^/?]+$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Update HRV' }).click();
			await hrvResponse;
			await hrvStateResponse;

			await expect(page.locator('.breath-hrv-result')).toBeVisible();

			const stopResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v2\/breath-pacer\/session\/[^/]+\/stop$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Stop session' }).click();
			await stopResponse;

			await expect(page.locator('.breath-session-summary')).toContainText('Duration');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('research collaboration page provisions a workspace and drives DSA, access, comments, sites, and dataset versions', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		const studyTitle = `Phase 57 Workspace ${suffix}`;
		const dsaTitle = `Cross-site Sharing ${suffix}`;
		const requester = `auditor+${suffix}@test.local`;
		const siteName = `Coordination Node ${suffix}`;
		const versionTag = `v${suffix}`;
		try {
			await authAndGo(page, '/app/research-collab');
			await expect(page.getByRole('heading', { level: 2, name: 'Research Collaboration' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v1/research/studies');
			await waitForApiPrefix(traffic, '/api/v1/researchcollab/dsa');
			await waitForApiPrefix(traffic, '/api/v1/researchcollab/sites');
			await waitForApiPrefix(traffic, '/api/v1/researchcollab/activity');

			await page.getByLabel('Study title').fill(studyTitle);
			const studyResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v1/research/studies') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Provision workspace' }).click();
			await studyResponse;

			await page.getByLabel('DSA title').fill(dsaTitle);
			const dsaResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v1/researchcollab/dsa') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Create DSA' }).click();
			await dsaResponse;

			const dsaCard = page.locator('.dsa-card').filter({ hasText: dsaTitle }).first();
			const activateResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v1\/researchcollab\/dsa\/[^/]+\/activate$/.test(response.url()) &&
				response.status() === 200
			);
			await dsaCard.getByRole('button', { name: 'Activate' }).click();
			await activateResponse;

			await page.getByLabel('Requester').fill(requester);
			const accessResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v1/researchcollab/access') &&
				response.status() === 200
			);
			await dsaCard.getByRole('button', { name: 'Request access' }).click();
			await accessResponse;

			const approveResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v1\/researchcollab\/access\/[^/]+\/review$/.test(response.url()) &&
				response.status() === 200
			);
			await page.locator('.access-request-card').filter({ hasText: requester }).first().getByRole('button', { name: 'Approve request' }).click();
			await approveResponse;

			await page.getByLabel('Comment').fill(`Dataset handoff ${suffix} is ready.`);
			const commentResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v1\/researchcollab\/studies\/[^/]+\/comments$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Add study comment' }).click();
			await commentResponse;

			await page.getByLabel('Site name').fill(siteName);
			const siteResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v1/researchcollab/sites') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Add site' }).click();
			await siteResponse;

			const activateSiteResponse = page.waitForResponse((response) =>
				response.request().method() === 'PATCH' &&
				/\/api\/v1\/researchcollab\/sites\/[^/]+\/status\?status=active$/.test(response.url()) &&
				response.status() === 200
			);
			const enrollmentResponse = page.waitForResponse((response) =>
				response.request().method() === 'PATCH' &&
				/\/api\/v1\/researchcollab\/sites\/[^/]+\/enrollment\?count=24$/.test(response.url()) &&
				response.status() === 200
			);
			await page.locator('.site-card').filter({ hasText: siteName }).first().getByRole('button', { name: 'Activate site' }).click();
			await activateSiteResponse;
			await enrollmentResponse;

			await page.getByLabel('Version tag').fill(versionTag);
			const versionResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v1\/researchcollab\/datasets\/dataset-[^/]+\/versions$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Publish dataset version' }).click();
			await versionResponse;

			await expect(dsaCard).toContainText('active');
			await expect(page.locator('.access-request-card').filter({ hasText: requester }).first()).toContainText('approved');
			await expect(page.locator('.comment-card').filter({ hasText: `Dataset handoff ${suffix}` }).first()).toBeVisible();
			await expect(page.locator('.site-card').filter({ hasText: siteName }).first()).toContainText('active');
			await expect(page.locator('.version-card').filter({ hasText: versionTag }).first()).toBeVisible();
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('realtime collaboration page creates a channel and wires messaging, search, pins, reactions, and notifications', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		const channelName = `Realtime Ops ${suffix}`;
		const messageBody = `validation-${suffix}`;
		const editedBody = `edited-validation-${suffix}`;
		try {
			await authAndGo(page, '/app/messages');
			await expect(page.getByRole('heading', { level: 2, name: 'Realtime Collaboration' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v3/collab-msg/status');
			await waitForApiPrefix(traffic, '/api/v3/collab-msg/channels');
			await waitForApiPrefix(traffic, '/api/v3/collab-msg/presence');

			await page.getByLabel('Channel name').fill(channelName);
			const createChannelResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v3/collab-msg/channels') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Create channel' }).click();
			await createChannelResponse;

			await expect(page.locator('.channel-card').filter({ hasText: channelName }).first()).toBeVisible();

			const typingResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v3\/collab-msg\/channels\/[^/]+\/typing$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Signal typing' }).click();
			await typingResponse;
			await expect(page.locator('.typing-summary .badge')).toHaveCount(1);

			await page.getByLabel('Message draft').fill(messageBody);
			const sendMessageResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v3\/collab-msg\/channels\/[^/]+\/messages$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Send message' }).click();
			await sendMessageResponse;

			await page.getByLabel('Edited content').fill(editedBody);
			const editResponse = page.waitForResponse((response) =>
				response.request().method() === 'PUT' &&
				/\/api\/v3\/collab-msg\/messages\/[^/]+$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Edit latest' }).click();
			await editResponse;

			const reactionResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v3\/collab-msg\/messages\/[^/]+\/reactions$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'React to latest' }).click();
			await reactionResponse;

			const pinResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				/\/api\/v3\/collab-msg\/messages\/[^/]+\/pin$/.test(response.url()) &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Pin latest' }).click();
			await pinResponse;

			await page.getByLabel('Search query').fill(editedBody);
			const searchResponse = page.waitForResponse((response) =>
				response.request().method() === 'GET' &&
				response.url().includes('/api/v3/collab-msg/messages/search?') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Search messages' }).click();
			await searchResponse;

			const notificationResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v3/collab-msg/notifications') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Save notification level' }).click();
			await notificationResponse;

			await expect(page.locator('.message-row').first()).toContainText(editedBody);
			await expect(page.locator('.pin-card').first()).toContainText(editedBody);
			await expect(page.locator('.search-result-card').first()).toContainText(editedBody);
			await expect(page.locator('.notification-summary')).toContainText('mentions');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});

	test('mobile app page loads PWA compat data, registers the shell, and registers a device', async ({ page }) => {
		const traffic = trackApiTraffic(page);
		const suffix = Date.now();
		try {
			await authAndGo(page, '/app/mobile-pwa');
			await expect(page.getByRole('heading', { level: 2, name: 'Mobile App' })).toBeVisible();
			await waitForApiPrefix(traffic, '/api/v3/mobile-pwa/manifest.json');
			await waitForApiPrefix(traffic, '/api/v3/mobile-pwa/config');
			await waitForApiPrefix(traffic, '/api/v3/mobile-pwa/health');
			await waitForApiPrefix(traffic, '/api/v3/mobile-pwa/quick-session');

			await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
			await expect(page.locator('.pwa-state')).toHaveText('registered');
			await expect(page.locator('.preset-card').first()).toBeVisible();

			await page.getByLabel('Device ID').fill(`mobile-${suffix}`);
			await page.getByLabel('Push token').fill(`push-${suffix}`);

			const registerResponse = page.waitForResponse((response) =>
				response.request().method() === 'POST' &&
				response.url().endsWith('/api/v3/mobile-pwa/register-device') &&
				response.status() === 200
			);
			await page.getByRole('button', { name: 'Register device' }).click();
			await registerResponse;

			await expect(page.locator('.registration-result')).toContainText('Registration successful');
			await waitForNoApiFailures(page, traffic);
		} finally {
			traffic.stop();
		}
	});
});
