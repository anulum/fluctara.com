<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Billing Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { membershipApi, billingApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';

	const relatedSurfaces = [
		{ href: '/app/personalization', label: 'Personalisation' },
		{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/tenant', label: 'Tenant Console' },
	{ href: '/app/mobile-pwa', label: 'Mobile App' },
	{ href: '/app/onboarding', label: 'Onboarding' },
	{ href: '/app/profile', label: 'Profile' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' },
] as const;

	interface Plan {
		id: string;
		name: string;
		price: string;
		interval: string;
		features: string[];
		current: boolean;
		accent: string;
	}

	let plans = $state<Plan[]>([
		{
			id: 'free',
			name: 'Free',
			price: '$0',
			interval: 'forever',
			features: ['3 sessions/week', 'Basic protocols', 'Session history'],
			current: true,
			accent: 'var(--text-muted)'
		},
		{
			id: 'premium',
			name: 'Premium',
			price: '$9.99',
			interval: '/month',
			features: [
				'Unlimited sessions',
				'All protocols',
				'3 device integrations',
				'Questionnaires & analytics',
				'Cloud sync'
			],
			current: false,
			accent: 'var(--accent-cyan)'
		},
		{
			id: 'pro',
			name: 'Pro',
			price: '$19.99',
			interval: '/month',
			features: [
				'Everything in Premium',
				'Unlimited devices',
				'Clinical protocols',
				'EVS verification',
				'FHIR export',
				'Priority support'
			],
			current: false,
			accent: 'var(--accent-purple)'
		}
	]);

	let loading = $state(true);
	let upgrading = $state<string | null>(null);
	let currentTier = $state('FREE');
	let subscription = $state<Record<string, unknown> | null>(null);
	let invoices = $state<Record<string, unknown>[]>([]);
	let billingMode = $state<string>('unknown');
	let canceling = $state(false);

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }

		const results = await Promise.allSettled([
			billingApi.getTier(userId),
			billingApi.getSubscription(userId),
			billingApi.getInvoices(userId),
			billingApi.getMode(),
			membershipApi.tiers()
		]);

		if (results[0].status === 'fulfilled') {
			currentTier = results[0].value.tier;
		}
		if (results[1].status === 'fulfilled') {
			subscription = results[1].value;
		}
		if (results[2].status === 'fulfilled') {
			invoices = results[2].value;
		}
		if (results[3].status === 'fulfilled') {
			billingMode = results[3].value.mode;
		}

		// Mark current plan
		for (const plan of plans) {
			plan.current = plan.id.toUpperCase() === currentTier;
		}

		// Enrich from tiers API
		if (results[4].status === 'fulfilled') {
			const tiers = results[4].value;
			if (tiers && typeof tiers === 'object') {
				for (const plan of plans) {
					try {
						const limits = await membershipApi.limits(plan.id.toUpperCase());
						if (limits && typeof limits.sessions_per_week === 'number') {
							plan.features[0] = limits.sessions_per_week >= 999
								? 'Unlimited sessions'
								: `${limits.sessions_per_week} sessions/week`;
						}
					} catch { /* skip */ }
				}
			}
		}

		loading = false;
	});

	async function handleUpgrade(planId: string) {
		const userId = auth.user?.id;
		if (!userId) return;
		upgrading = planId;
		try {
			const result = await billingApi.createCheckout(userId, planId.toUpperCase());
			if (result.url) {
				if (result.url.startsWith('http')) {
					window.location.href = result.url;
				} else {
					// Demo mode — complete checkout directly
					const sub = await billingApi.completeCheckout(result.session_id);
					if (sub && !('error' in sub)) {
						currentTier = planId.toUpperCase();
						for (const plan of plans) {
							plan.current = plan.id.toUpperCase() === currentTier;
						}
						invoices = await billingApi.getInvoices(userId);
						subscription = await billingApi.getSubscription(userId);
						addToast(`Upgraded to ${planId}!`, 'success');
					} else {
						addToast('Checkout failed. Please try again.', 'error');
					}
				}
			}
		} catch {
			addToast('Checkout unavailable. Please try again later.', 'error');
		}
		upgrading = null;
	}

	async function handleCancel() {
		const userId = auth.user?.id;
		if (!userId) return;
		canceling = true;
		try {
			const result = await billingApi.cancelSubscription(userId);
			if (result.ok) {
				currentTier = 'FREE';
				for (const plan of plans) {
					plan.current = plan.id === 'free';
				}
				subscription = await billingApi.getSubscription(userId);
				addToast('Subscription canceled.', 'info');
			}
		} catch {
			addToast('Failed to cancel. Please try again.', 'error');
		}
		canceling = false;
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleDateString();
	}

	function formatAmount(cents: number) {
		return `$${(cents / 100).toFixed(2)}`;
	}
</script>

<svelte:head>
	<title>Billing — Fluctara</title>
</svelte:head>

<div class="page">
	<div class="page-header">
		<div>
			<h2>Billing & Subscription</h2>
			<p class="subtitle">Manage your plan and payment method</p>
		</div>
	</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{/if}

	<section class="plans" aria-label="Subscription plans">
		{#each plans as plan}
			<Card>
				<div class="plan" class:current={plan.current}>
					<div class="plan-header">
						<h3 style:color={plan.accent}>{plan.name}</h3>
						<div class="price">
							<span class="amount">{plan.price}</span>
							<span class="interval">{plan.interval}</span>
						</div>
					</div>
					<ul class="features" role="list">
						{#each plan.features as feature}
							<li>
								<span class="check" aria-hidden="true">&#10003;</span>
								{feature}
							</li>
						{/each}
					</ul>
					<div class="plan-action">
						{#if plan.current}
							<Button variant="secondary" disabled>Current plan</Button>
						{:else}
							<Button
								variant={plan.id === 'pro' ? 'primary' : 'secondary'}
								loading={upgrading === plan.id}
								onclick={() => handleUpgrade(plan.id)}
							>
								{upgrading === plan.id ? 'Processing…' : `Upgrade to ${plan.name}`}
							</Button>
						{/if}
					</div>
				</div>
			</Card>
		{/each}
	</section>

	{#if subscription && subscription.status === 'active'}
		<Card>
			<div class="section">
				<h3>Active Subscription</h3>
				<div class="sub-details">
					<div class="sub-row">
						<span class="sub-label">Plan</span>
						<Badge>{subscription.tier}</Badge>
					</div>
					<div class="sub-row">
						<span class="sub-label">Billing</span>
						<span>{subscription.interval}</span>
					</div>
					{#if typeof subscription.current_period_end === 'string'}
						<div class="sub-row">
							<span class="sub-label">Renews</span>
							<span>{formatDate(subscription.current_period_end)}</span>
						</div>
					{/if}
				</div>
				<Button variant="ghost" loading={canceling} onclick={handleCancel}>
					Cancel subscription
				</Button>
			</div>
		</Card>
	{/if}

	<Card>
		<div class="section">
			<h3>Billing History</h3>
			{#if invoices.length === 0}
				<p class="empty-state">No invoices yet.</p>
			{:else}
				<div class="invoice-list" role="list">
					{#each invoices as inv}
						<div class="invoice-row" role="listitem">
							<span class="inv-date">
								{typeof inv.created_at === 'string' ? formatDate(inv.created_at) : '—'}
							</span>
							<span class="inv-amount">
								{typeof inv.amount_cents === 'number' ? formatAmount(inv.amount_cents) : '—'}
							</span>
							<Badge>{inv.status}</Badge>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</Card>

	{#if billingMode === 'demo'}
		<p class="demo-notice">
			Running in sandbox mode. Upgrades are simulated without real payment processing.
			Set <code>STRIPE_SECRET_KEY</code> environment variable to enable live payments.
		</p>
	{/if}
</div>

<style>
	.page { max-width: 960px; }

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		margin-bottom: 0.25rem;
	}

	.subtitle {
		color: var(--text-secondary);
		font-size: 0.875rem;
		margin-bottom: 1.5rem;
	}

	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.header-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin-bottom: 1.25rem;
	}

	h3 {
		font-size: 1rem;
		font-weight: 600;
	}

	.plans {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.plan {
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		min-height: 320px;
	}

	.plan.current {
		border: 1px solid var(--accent-cyan);
		border-radius: var(--radius-lg);
	}

	.plan-header {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.price {
		display: flex;
		align-items: baseline;
		gap: 0.25rem;
	}

	.amount {
		font-size: 2rem;
		font-weight: 700;
	}

	.interval {
		font-size: 0.875rem;
		color: var(--text-muted);
	}

	.features {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		flex: 1;
	}

	.features li {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.check {
		color: var(--accent-green);
		font-size: 0.75rem;
	}

	.plan-action {
		margin-top: auto;
	}

	.plan-action :global(button) {
		width: 100%;
	}

	.section {
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.empty-state {
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	.sub-details {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}

	.sub-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.sub-label {
		font-size: 0.8125rem;
		color: var(--text-muted);
		min-width: 5rem;
	}

	.invoice-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.invoice-row {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--border);
		font-size: 0.8125rem;
	}

	.invoice-row:last-child { border-bottom: none; }

	.inv-date { color: var(--text-secondary); min-width: 6rem; }
	.inv-amount { font-weight: 600; font-variant-numeric: tabular-nums; }

	.demo-notice {
		margin-top: 1rem;
		padding: 0.75rem 1rem;
		background: color-mix(in srgb, var(--accent-amber) 10%, transparent);
		border: 1px solid color-mix(in srgb, var(--accent-amber) 30%, transparent);
		border-radius: var(--radius-md);
		color: var(--accent-amber);
		font-size: 0.8125rem;
		line-height: 1.5;
	}

	.demo-notice code {
		background: var(--bg-input);
		padding: 0.125rem 0.375rem;
		border-radius: var(--radius-sm);
		font-size: 0.75rem;
	}

	@media (max-width: 768px) {
		.plans { grid-template-columns: 1fr; }
	}
</style>
