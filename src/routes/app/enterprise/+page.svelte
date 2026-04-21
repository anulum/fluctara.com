<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Enterprise Hub Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { enterpriseApi } from '$lib/api/endpoints';

	type EnterpriseStatus = {
		phase: number;
		name: string;
		status: string;
		organizations: number;
		providers: number;
		features: string[];
	};

	let status = $state<EnterpriseStatus | null>(null);
	let loading = $state(true);
	let error = $state('');
	const relatedStations = [
		{ href: '/app/developer', label: 'Developer' },
		{ href: '/app/gamification', label: 'Gamification' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/onboarding', label: 'Onboarding' }
	];

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Unable to load enterprise status';
	}

	async function loadStatus() {
		loading = true;
		error = '';
		try {
			status = (await enterpriseApi.status()) as EnterpriseStatus;
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	onMount(loadStatus);
</script>

<svelte:head><title>Enterprise Hub — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Enterprise Hub</h2>
				<p class="lead">
					Telehealth readiness, provider operations, and EHR-facing status from the enterprise service layer.
				</p>
				<div class="quick-links">
					<a href="/app/research"><Button variant="secondary" size="sm">Research</Button></a>
					{#each relatedStations as station}
						<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
					{/each}
					<a href="/app/reporting"><Button variant="ghost" size="sm">Reporting</Button></a>
					<a href="/app/sessions"><Button variant="ghost" size="sm">Sessions</Button></a>
					<a href="/app/export"><Button variant="ghost" size="sm">Export</Button></a>
					<a href="/app/community"><Button variant="ghost" size="sm">Community</Button></a>
					<a href="/app/partners"><Button variant="ghost" size="sm">Partners</Button></a>
					<a href="/app/research-collab"><Button variant="ghost" size="sm">Research Collab</Button></a>
				</div>
			</div>
			<Button variant="secondary" onclick={loadStatus} loading={loading}>
				{#snippet children()}Refresh status{/snippet}
			</Button>
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Phase</p>
				<p class="metric">{status?.phase ?? '...'}</p>
				<p class="muted">{status?.name ?? 'Loading enterprise scope'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Organisations</p>
				<p class="metric">{status?.organizations ?? 0}</p>
				<p class="muted">Tracked via the contract-locked enterprise status envelope.</p>
			</Card>
			<Card>
				<p class="eyebrow">Providers</p>
				<p class="metric">{status?.providers ?? 0}</p>
				<p class="muted">Current compat surface is status-only, not a full provider registry.</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Service State</h3>
				<p class="status-chip" class:active={status?.status === 'active'}>
					{status?.status ?? 'loading'}
				</p>
				<p class="muted">
					The backend currently exposes the phase 25 status route only. Full enterprise lifecycle endpoints remain a later implementation slice.
				</p>
			</Card>

			<Card>
				<h3>Available Features</h3>
				{#if status?.features?.length}
					<div class="feature-list" aria-live="polite">
						{#each status.features as feature}
							<span class="feature-pill">{feature}</span>
						{/each}
					</div>
				{:else}
					<p class="muted">Loading feature catalogue…</p>
				{/if}
			</Card>
		</div>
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
	.muted {
		color: var(--text-secondary);
	}

	.hero-grid,
	.content-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 1rem;
	}

	.eyebrow {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.metric {
		font-size: clamp(1.875rem, 5vw, 2.75rem);
		font-weight: 600;
	}

	.status-chip,
	.feature-pill {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 0.375rem 0.75rem;
	}

	.status-chip {
		margin: 0.75rem 0;
		background: rgba(255, 255, 255, 0.03);
	}

	.status-chip.active {
		border-color: rgba(34, 197, 94, 0.45);
		color: #86efac;
	}

	.feature-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.625rem;
		margin-top: 1rem;
	}

	.feature-pill {
		background: rgba(0, 212, 255, 0.08);
		border-color: rgba(0, 212, 255, 0.2);
	}

	.error {
		color: var(--accent-red);
	}

	@media (max-width: 640px) {
		.page {
			padding-inline: 0.75rem;
		}

		.quick-links {
			justify-content: flex-start;
		}
	}
</style>
