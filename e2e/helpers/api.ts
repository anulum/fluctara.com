// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Playwright API traffic helpers
import { expect, type Page, type Request, type Response } from '@playwright/test';

type ApiResponseRecord = {
	method: string;
	path: string;
	status: number;
};

type ApiRequestRecord = {
	method: string;
	path: string;
};

type ApiFailureRecord = {
	method: string;
	path: string;
	reason: string;
};

function toApiPath(rawUrl: string) {
	try {
		const url = new URL(rawUrl);
		return `${url.pathname}${url.search}`;
	} catch {
		return rawUrl;
	}
}

function isApiRequest(request: Request) {
	const path = toApiPath(request.url());
	return path.startsWith('/api/');
}

export function trackApiTraffic(page: Page) {
	const requests: ApiRequestRecord[] = [];
	const responses: ApiResponseRecord[] = [];
	const failures: ApiFailureRecord[] = [];

	const onRequest = (request: Request) => {
		if (!isApiRequest(request)) return;
		requests.push({
			method: request.method(),
			path: toApiPath(request.url())
		});
	};

	const onResponse = (response: Response) => {
		const request = response.request();
		if (!isApiRequest(request)) return;

		const record = {
			method: request.method(),
			path: toApiPath(response.url()),
			status: response.status()
		};
		responses.push(record);

		if (record.status >= 400) {
			failures.push({
				method: record.method,
				path: record.path,
				reason: `HTTP ${record.status}`
			});
		}
	};

	const onRequestFailed = (request: Request) => {
		if (!isApiRequest(request)) return;
		failures.push({
			method: request.method(),
			path: toApiPath(request.url()),
			reason: request.failure()?.errorText ?? 'request failed'
		});
	};

	page.on('request', onRequest);
	page.on('response', onResponse);
	page.on('requestfailed', onRequestFailed);

	return {
		requests,
		responses,
		failures,
		stop() {
			page.off('request', onRequest);
			page.off('response', onResponse);
			page.off('requestfailed', onRequestFailed);
		}
	};
}

export async function waitForApiPrefix(
	traffic: ReturnType<typeof trackApiTraffic>,
	prefix: string,
	timeout = 10000
) {
	await expect
		.poll(
			() => traffic.requests.some((request) => request.path.startsWith(prefix)),
			{ timeout }
		)
		.toBe(true);
}

export async function waitForNoApiFailures(
	page: Page,
	traffic: ReturnType<typeof trackApiTraffic>,
	timeout = 10000
) {
	await page.waitForLoadState('networkidle').catch(() => {});
	await expect
		.poll(
			() => traffic.failures.map((failure) => `${failure.method} ${failure.path} -> ${failure.reason}`),
			{ timeout }
		)
		.toEqual([]);
}
