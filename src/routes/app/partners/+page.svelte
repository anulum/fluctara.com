<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Partners Hub Page
-->
<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { partnersApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	type PartnerDetails = {
		partner_id: string;
		name: string;
		company: string;
		tier: string;
		rate_limit: number;
		active: boolean;
	};

	type RegisterResponse = {
		partner_id: string;
		api_key: string;
		tier: string;
		rate_limit: number;
	};

	type RateLimitResponse = {
		rate_limit: number;
		remaining: number;
		window_seconds: number;
		tier: string;
	};

	type UsageResponse = {
		total_requests: number;
		total_errors: number;
		days: number;
		rate_limit: number;
		tier: string;
	};

	type WebhookResponse = {
		configured: boolean;
		url: string;
		events: string[];
		ignored_events: string[];
	};

	let partnerName = $state(auth.user?.display_name ? `${auth.user.display_name} Integration` : 'Fluctara Partner');
	let partnerEmail = $state(auth.user?.email ?? 'partner@test.local');
	let partnerCompany = $state('Prototype Lab');
	let webhookUrl = $state('https://partner.test/webhooks/fluctara');
	let webhookEvents = $state('session.started, session.completed');
	let desiredTier = $state('growth');
	let registering = $state(false);
	let error = $state('');

	let partner = $state<PartnerDetails | null>(null);
	let latestCredentials = $state<RegisterResponse | null>(null);
	let usage = $state<UsageResponse | null>(null);
	let rateLimit = $state<RateLimitResponse | null>(null);
	let webhookResult = $state<WebhookResponse | null>(null);
	let webhookHistory = $state<Record<string, unknown>[]>([]);
	let rotatedKey = $state('');
	const relatedStations = [
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group' },
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/onboarding', label: 'Onboarding' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' }
	];

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Partner hub request failed';
	}

	async function loadPartnerWorkspace(partnerId: string) {
		const [detailsResult, usageResult, rateLimitResult, historyResult] = await Promise.all([
			partnersApi.details(partnerId),
			partnersApi.usage(partnerId),
			partnersApi.rateLimit(partnerId),
			partnersApi.webhookHistory(partnerId)
		]);
		partner = detailsResult as PartnerDetails;
		usage = usageResult as UsageResponse;
		rateLimit = rateLimitResult as RateLimitResponse;
		webhookHistory = ((historyResult as { history?: Record<string, unknown>[] }).history ?? []);
	}

	async function registerPartner() {
		registering = true;
		error = '';
		try {
			latestCredentials = (await partnersApi.register({
				name: partnerName,
				email: partnerEmail,
				company: partnerCompany
			})) as RegisterResponse;
			await loadPartnerWorkspace(latestCredentials.partner_id);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			registering = false;
		}
	}

	async function configureWebhook() {
		if (!partner) return;
		error = '';
		try {
			webhookResult = (await partnersApi.configureWebhook(
				partner.partner_id,
				webhookUrl,
				webhookEvents
					.split(',')
					.map((item) => item.trim())
					.filter(Boolean)
			)) as WebhookResponse;
			await loadPartnerWorkspace(partner.partner_id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function updateTier() {
		if (!partner) return;
		error = '';
		try {
			await partnersApi.updateTier(partner.partner_id, desiredTier);
			await loadPartnerWorkspace(partner.partner_id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function rotateKey() {
		if (!partner) return;
		error = '';
		try {
			const result = (await partnersApi.regenerateKey(partner.partner_id)) as { api_key: string };
			rotatedKey = result.api_key;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}
</script>

<svelte:head><title>Partners Hub — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Partners Hub</h2>
				<p class="lead">
					Register partner access, inspect rate limits, and configure outbound webhooks against the compatibility-layer contract.
				</p>
				<div class="quick-links">
					<a href="/app/enterprise"><Button variant="secondary">Open Enterprise</Button></a>
					{#each relatedStations as station}
						<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
					{/each}
				</div>
			</div>
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Partner Tier</p>
				<p class="metric">{partner?.tier ?? latestCredentials?.tier ?? 'sandbox'}</p>
				<p class="muted">Sandbox on registration, then upgrade in-place for higher rate limits.</p>
			</Card>
			<Card>
				<p class="eyebrow">Rate Limit</p>
				<p class="metric">{rateLimit?.rate_limit ?? latestCredentials?.rate_limit ?? 0}</p>
				<p class="muted">Requests per hour from the partner compat module.</p>
			</Card>
			<Card>
				<p class="eyebrow">Remaining</p>
				<p class="metric">{rateLimit?.remaining ?? latestCredentials?.rate_limit ?? 0}</p>
				<p class="muted">Derived from recent compat traffic and partner workspace actions.</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Register Partner</h3>
				<form class="stack" onsubmit={(event) => {
					event.preventDefault();
					void registerPartner();
				}}>
					<Input label="Partner name" bind:value={partnerName} placeholder="Therapy Lab Europe" />
					<Input label="Email" bind:value={partnerEmail} type="email" placeholder="ops@partner.test" />
					<Input label="Company" bind:value={partnerCompany} placeholder="Partner Company" />
					<Button variant="primary" loading={registering} disabled={!partnerName.trim() || !partnerEmail.trim() || !partnerCompany.trim()}>
						{#snippet children()}Register partner{/snippet}
					</Button>
				</form>

				{#if latestCredentials}
					<div class="result partner-summary" aria-live="polite">
						<p class="eyebrow">Latest Credentials</p>
						<p class="muted">Partner ID</p>
						<code>{latestCredentials.partner_id}</code>
						<p class="muted">API key</p>
						<code>{rotatedKey || latestCredentials.api_key}</code>
					</div>
				{/if}
			</Card>

			<Card>
				<h3>Operational Snapshot</h3>
				{#if partner}
					<div class="stats-grid">
						<div>
							<p class="eyebrow">Company</p>
							<p>{partner.company}</p>
						</div>
						<div>
							<p class="eyebrow">Status</p>
							<p>{partner.active ? 'active' : 'inactive'}</p>
						</div>
						<div>
							<p class="eyebrow">Requests</p>
							<p>{usage?.total_requests ?? 0}</p>
						</div>
						<div>
							<p class="eyebrow">Errors</p>
							<p>{usage?.total_errors ?? 0}</p>
						</div>
					</div>
				{:else}
					<p class="muted">Register a partner to load rate-limit and usage data.</p>
				{/if}
			</Card>
		</div>

		{#if partner}
			<div class="content-grid">
				<Card>
					<h3>Partner Controls</h3>
					<div class="stack">
						<label class="field">
							<span class="label">Desired tier</span>
							<select bind:value={desiredTier}>
								<option value="sandbox">sandbox</option>
								<option value="starter">starter</option>
								<option value="growth">growth</option>
								<option value="enterprise">enterprise</option>
								<option value="strategic">strategic</option>
							</select>
						</label>
						<div class="actions">
							<Button variant="secondary" onclick={updateTier}>
								{#snippet children()}Apply tier{/snippet}
							</Button>
							<Button variant="ghost" onclick={rotateKey}>
								{#snippet children()}Rotate key{/snippet}
							</Button>
						</div>
					</div>
				</Card>

				<Card>
					<h3>Webhook Configuration</h3>
					<div class="stack">
						<Input label="Webhook URL" bind:value={webhookUrl} placeholder="https://partner.test/webhooks/fluctara" />
						<Input label="Events" bind:value={webhookEvents} placeholder="session.started, session.completed" />
						<Button variant="secondary" onclick={configureWebhook}>
							{#snippet children()}Configure webhook{/snippet}
						</Button>
					</div>

					{#if webhookResult}
						<div class="result" aria-live="polite">
							<p class="eyebrow">Webhook</p>
							<p>{webhookResult.url}</p>
							<p class="muted">Events: {webhookResult.events.join(', ') || 'none'}</p>
						</div>
					{/if}
				</Card>
			</div>

			<Card>
				<h3>Integration History</h3>
				{#if webhookHistory.length}
					<div class="history-list">
						{#each webhookHistory as item}
							<code>{JSON.stringify(item)}</code>
						{/each}
					</div>
				{:else}
					<p class="muted">No integration events yet. Configure a webhook or rotate/update partner settings to seed the audit stream.</p>
				{/if}
			</Card>
		{/if}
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

	.page-header,
	.actions {
		display: flex;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.quick-links {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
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
	.content-grid,
	.stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 1rem;
	}

	.stack,
	.history-list {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	.metric {
		font-size: clamp(1.875rem, 5vw, 2.75rem);
		font-weight: 600;
	}

	.eyebrow,
	.label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	select {
		padding: 0.5rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	.result {
		margin-top: 1rem;
		padding: 0.875rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: rgba(255, 255, 255, 0.02);
	}

	code {
		display: block;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--accent-red);
	}

	@media (max-width: 640px) {
		.page {
			padding-inline: 0.75rem;
		}
	}

	@media (max-width: 768px) {
		.page-header {
			flex-direction: column;
		}

		.quick-links {
			justify-content: flex-start;
		}
	}
</style>
