// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API Client
import { settings } from '$lib/stores/settings.svelte';
import { auth } from '$lib/stores/auth.svelte';
import type { ApiError } from '$lib/types/api';

export class ApiClientError extends Error {
	constructor(public status: number, public detail: string) {
		super(detail);
	}
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
	const url = `${settings.apiUrl}${path}`;
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };

	if (auth.token) {
		headers['Authorization'] = `Bearer ${auth.token}`;
	}

	const res = await fetch(url, {
		method,
		headers,
		body: body ? JSON.stringify(body) : undefined
	});

	if (!res.ok) {
		let detail = res.statusText;
		try {
			const err: ApiError = await res.json();
			detail = err.detail;
		} catch { /* non-json error body */ }
		throw new ApiClientError(res.status, detail);
	}

	if (res.status === 204) return undefined as T;

	const ct = res.headers.get('content-type') ?? '';
	if (ct.includes('application/json')) return res.json();
	return undefined as T;
}

export async function fetchBlob(path: string, body?: unknown): Promise<Blob> {
	const url = `${settings.apiUrl}${path}`;
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;

	const res = await fetch(url, {
		method: 'POST',
		headers,
		body: body ? JSON.stringify(body) : undefined
	});

	if (!res.ok) {
		throw new ApiClientError(res.status, res.statusText);
	}

	return res.blob();
}

export const api = {
	get: <T>(path: string) => request<T>('GET', path),
	post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
	put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
	patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
	delete: <T>(path: string) => request<T>('DELETE', path)
};
