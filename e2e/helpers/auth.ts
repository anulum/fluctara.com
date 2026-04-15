// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Playwright auth helpers
import crypto from 'node:crypto';
import type { Page } from '@playwright/test';

type TestUser = {
	id: string;
	email: string;
	display_name: string;
	created_at: string;
	preferences: Record<string, unknown>;
};

const DEFAULT_USER: TestUser = {
	id: '1',
	email: 'test@test.com',
	display_name: 'Test',
	created_at: '2026-01-01',
	preferences: {}
};

const TEST_AUTH_SECRET = process.env.FLUCTARA_AUTH_SECRET ?? 'fluctara-playwright-secret';
const SETTINGS_KEY = 'fluctara:settings';

function createToken(userId: string, secret: string) {
	const payload = {
		sub: userId,
		exp: Math.floor(Date.now() / 1000) + 60 * 60
	};
	const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
	const signature = crypto.createHmac('sha256', secret).update(payloadB64).digest('hex');
	return `${payloadB64}.${signature}`;
}

export async function authenticateViaLocalStorage(
	page: Page,
	{
		tier = 'pro',
		user = {
			...DEFAULT_USER,
			id: crypto.randomUUID(),
			email: `playwright+${Date.now()}-${crypto.randomBytes(4).toString('hex')}@test.local`
		},
		gates = {}
	}: {
		tier?: string;
		user?: TestUser;
		gates?: Record<string, string>;
	} = {}
) {
	const token = createToken(user.id, TEST_AUTH_SECRET);
	if (tier !== 'free') {
		const checkout = await page.request.post('http://localhost:8000/api/v1/billing/checkout/session', {
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json'
			},
			data: {
				tier: tier.toUpperCase(),
				interval: 'monthly'
			}
		});
		if (!checkout.ok()) {
			throw new Error(`Failed to create checkout session for ${tier}: ${checkout.status()}`);
		}
		const { session_id: sessionId } = await checkout.json();
		const complete = await page.request.post(`http://localhost:8000/api/v1/billing/checkout/complete/${sessionId}`, {
			headers: {
				Authorization: `Bearer ${token}`
			}
		});
		if (!complete.ok()) {
			throw new Error(`Failed to complete checkout session for ${tier}: ${complete.status()}`);
		}
	}
	await page.evaluate(
		({ tier, user, gates, token, settingsKey }) => {
			localStorage.setItem('fluctara:token', token);
			localStorage.setItem('fluctara:user', JSON.stringify(user));
			localStorage.setItem('fluctara:tier', tier);
			localStorage.setItem('fluctara:gates', JSON.stringify(gates));
			localStorage.setItem(settingsKey, JSON.stringify({ apiUrl: 'http://localhost:8000', audioOutputId: '' }));
		},
		{ tier, user, gates, token, settingsKey: SETTINGS_KEY }
	);
}

export async function authAndGo(page: Page, path: string) {
	await page.goto('/auth?tab=login');
	await authenticateViaLocalStorage(page);
	await page.goto(path);
}
