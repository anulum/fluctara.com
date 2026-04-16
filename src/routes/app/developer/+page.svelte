<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Developer Portal Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { developerApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	type DeveloperCatalogue = {
		total_endpoints: number;
		categories: string[];
		endpoints: Array<{
			method: string;
			path: string;
			category: string;
			summary: string;
			tier_required: string;
		}>;
	};

	type TierInfo = {
		requests_per_hour: number;
		websocket_streams: number;
		scopes: string[];
	};

	type DeveloperTiers = Record<string, TierInfo>;

	type DeveloperKey = {
		key_id: string;
		name: string;
		tier: string;
		key_prefix: string;
		created_at: string;
		revoked: boolean;
	};

	type IssuedKey = {
		key: string;
		key_id: string;
		name: string;
		tier: string;
		scopes: string[];
		rate_limit: number;
		warning: string;
	};

	type DeveloperUsage = {
		key_id: string;
		name: string;
		tier: string;
		request_count: number;
		rate_limit: number;
		revoked: boolean;
	};

	let catalogue = $state<DeveloperCatalogue | null>(null);
	let tiers = $state<DeveloperTiers>({});
	let keys = $state<DeveloperKey[]>([]);
	let issuedKey = $state<IssuedKey | null>(null);
	let keyUsage = $state<DeveloperUsage | null>(null);
	let loading = $state(true);
	let issuing = $state(false);
	let error = $state('');
	let newKeyName = $state(auth.user?.display_name ? `${auth.user.display_name} SDK Key` : 'Platform SDK Key');
	let newKeyTier = $state('starter');
	const relatedStations = [
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/gamification', label: 'Gamification' },
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/onboarding', label: 'Onboarding' }
	];

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Developer portal request failed';
	}

	async function loadKeys() {
		keys = (await developerApi.keys()) as DeveloperKey[];
	}

	async function loadPortal() {
		loading = true;
		error = '';
		try {
			const [catalogueResult, tiersResult] = await Promise.all([
				developerApi.catalogue(),
				developerApi.tiers(),
				loadKeys()
			]);
			catalogue = catalogueResult as DeveloperCatalogue;
			tiers = (tiersResult as { tiers: DeveloperTiers }).tiers;
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function issueKey() {
		issuing = true;
		error = '';
		try {
			issuedKey = (await developerApi.createKey(newKeyName, newKeyTier)) as IssuedKey;
			keyUsage = (await developerApi.usage(issuedKey.key_id)) as DeveloperUsage;
			await loadKeys();
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			issuing = false;
		}
	}

	async function revokeKey(keyId: string) {
		error = '';
		try {
			await developerApi.revokeKey(keyId);
			await loadKeys();
			if (keyUsage?.key_id === keyId) {
				keyUsage = (await developerApi.usage(keyId)) as DeveloperUsage;
			}
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(loadPortal);
</script>

<svelte:head><title>Developer Portal — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Developer Portal</h2>
				<p class="lead">
					Issue sandbox keys, review the contract-locked API catalogue, and inspect tier limits from the developer compatibility layer.
				</p>
				<div class="quick-links">
					<a href="/app/clinical"><Button variant="secondary" size="sm">Clinical</Button></a>
					{#each relatedStations as station}
						<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
					{/each}
					<a href="/app/xr"><Button variant="ghost" size="sm">WebXR</Button></a>
					<a href="/app/vibrana"><Button variant="ghost" size="sm">VIBRANA</Button></a>
					<a href="/app/ssgf"><Button variant="ghost" size="sm">SSGF</Button></a>
				</div>
			</div>
			<Button variant="secondary" onclick={loadPortal} loading={loading}>
				{#snippet children()}Refresh portal{/snippet}
			</Button>
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Catalogue Endpoints</p>
				<p class="metric">{catalogue?.total_endpoints ?? '...'}</p>
				<p class="muted">Live router catalogue derived from the current backend contract surface.</p>
			</Card>
			<Card>
				<p class="eyebrow">Categories</p>
				<p class="metric">{catalogue?.categories?.length ?? 0}</p>
				<p class="muted">{catalogue?.categories?.join(', ') ?? 'Loading categories…'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Issued Keys</p>
				<p class="metric">{keys.length}</p>
				<p class="muted">In-memory keys reset on backend restart.</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Issue Key</h3>
				<form class="stack" onsubmit={(event) => {
					event.preventDefault();
					void issueKey();
				}}>
					<Input label="Key name" bind:value={newKeyName} placeholder="Clinical dashboard integration" />
					<label class="field">
						<span class="label">Tier</span>
						<select bind:value={newKeyTier}>
							{#each Object.keys(tiers).length ? Object.keys(tiers) : ['free', 'starter', 'pro', 'enterprise'] as tierName}
								<option value={tierName}>{tierName}</option>
							{/each}
						</select>
					</label>
					<Button variant="primary" loading={issuing} disabled={!newKeyName.trim()}>
						{#snippet children()}Issue key{/snippet}
					</Button>
				</form>

				{#if issuedKey}
					<div class="result developer-key-card" aria-live="polite">
						<p class="eyebrow">Latest Key</p>
						<p class="tier-name">{issuedKey.name}</p>
						<code>{issuedKey.key}</code>
						<p class="warning">{issuedKey.warning}</p>
						<p class="muted">
							{issuedKey.tier} tier · {issuedKey.rate_limit.toLocaleString()} req/h · {issuedKey.scopes.join(', ')}
						</p>
					</div>
				{/if}
			</Card>

			<Card>
				<h3>Usage Snapshot</h3>
				{#if keyUsage}
					<div class="usage-grid">
						<div>
							<p class="eyebrow">Key</p>
							<p>{keyUsage.name}</p>
						</div>
						<div>
							<p class="eyebrow">Requests</p>
							<p>{keyUsage.request_count}</p>
						</div>
						<div>
							<p class="eyebrow">Rate limit</p>
							<p>{keyUsage.rate_limit.toLocaleString()}</p>
						</div>
						<div>
							<p class="eyebrow">State</p>
							<p>{keyUsage.revoked ? 'revoked' : 'active'}</p>
						</div>
					</div>
				{:else}
					<p class="muted">Issue a key to inspect the associated usage envelope.</p>
				{/if}
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Tier Limits</h3>
				<div class="tier-grid">
					{#each Object.entries(tiers) as [tierName, info]}
						<div class="tier-card">
							<p class="tier-name">{tierName}</p>
							<p class="muted">{info.requests_per_hour.toLocaleString()} req/h · {info.websocket_streams} streams</p>
							<p class="scopes">{info.scopes.join(', ')}</p>
						</div>
					{/each}
				</div>
			</Card>

			<Card>
				<h3>Catalogue Preview</h3>
				<div class="catalogue-list">
					{#each catalogue?.endpoints ?? [] as endpoint}
						<div class="catalogue-item">
							<div class="method-path">
								<span class="method">{endpoint.method}</span>
								<code>{endpoint.path}</code>
							</div>
							<p class="muted">{endpoint.summary} · {endpoint.category} · tier {endpoint.tier_required}</p>
						</div>
					{/each}
				</div>
			</Card>
		</div>

		<Card>
			<h3>Existing Keys</h3>
			<div class="key-list">
				{#if keys.length}
					{#each keys as key}
						<div class="key-item developer-key-card">
							<div>
								<p class="tier-name">{key.name}</p>
								<p class="muted">{key.key_prefix}… · {key.tier} · {key.revoked ? 'revoked' : 'active'}</p>
							</div>
							<Button variant="ghost" onclick={() => revokeKey(key.key_id)} disabled={key.revoked}>
								{#snippet children()}Revoke{/snippet}
							</Button>
						</div>
					{/each}
				{:else}
					<p class="muted">No keys issued yet.</p>
				{/if}
			</div>
		</Card>
	</div>
</TierGate>

<style>
	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.quick-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	h2,
	h3,
	p {
		margin: 0;
	}

	.lead,
	.muted,
	.scopes,
	.warning {
		color: var(--text-secondary);
	}

	.hero-grid,
	.content-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 1rem;
	}

	.stack,
	.key-list,
	.catalogue-list {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.label,
	.eyebrow {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	select {
		padding: 0.5rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	.metric {
		font-size: clamp(1.875rem, 5vw, 2.75rem);
		font-weight: 600;
	}

	.result,
	.tier-card,
	.catalogue-item,
	.key-item {
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 0.875rem;
		background: rgba(255, 255, 255, 0.02);
	}

	code {
		display: block;
		overflow-wrap: anywhere;
		margin: 0.5rem 0;
	}

	.tier-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
		margin-top: 1rem;
	}

	.tier-name,
	.method-path {
		font-weight: 600;
	}

	.method-path {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		flex-wrap: wrap;
	}

	.method {
		display: inline-flex;
		padding: 0.2rem 0.45rem;
		border-radius: 999px;
		background: rgba(0, 212, 255, 0.12);
		color: var(--accent-cyan);
		font-size: 0.75rem;
	}

	.key-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.usage-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 1rem;
		margin-top: 1rem;
	}

	.error {
		color: var(--accent-red);
	}

	@media (max-width: 640px) {
		.page {
			padding-inline: 0.75rem;
		}

		.key-item {
			flex-direction: column;
			align-items: stretch;
		}
	}
</style>
