<script lang="ts">
	import { onMount } from 'svelte';
	import { membershipApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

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
			price: '$9',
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
			price: '$29',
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

	onMount(async () => {
		try {
			const tiers = await membershipApi.tiers();
			if (tiers && Object.keys(tiers).length > 0) {
				// Enrich plans with backend tier data if available
				for (const plan of plans) {
					const tierKey = plan.id.toUpperCase();
					if (tiers[tierKey]) {
						const limits = await membershipApi.limits(tierKey);
						if (limits && typeof limits.sessions_per_week === 'number') {
							plan.features[0] = limits.sessions_per_week >= 999
								? 'Unlimited sessions'
								: `${limits.sessions_per_week} sessions/week`;
						}
					}
				}
			}
		} catch {
			/* API unavailable — use defaults */
		}
		loading = false;
	});

	async function handleUpgrade(planId: string) {
		upgrading = planId;
		try {
			const allowed = await membershipApi.checkFeature('upgrade', planId.toUpperCase());
			if (allowed.allowed) {
				addToast(`Upgrade to ${planId} initiated. Payment integration coming soon.`, 'info');
			} else {
				addToast('Upgrade not available for this tier.', 'warning');
			}
		} catch {
			addToast('Payment integration coming soon.', 'info');
		}
		upgrading = null;
	}
</script>

<svelte:head>
	<title>Billing — Fluctara</title>
</svelte:head>

<div class="page">
	<h2>Billing & Subscription</h2>
	<p class="subtitle">Manage your plan and payment method</p>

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

	<Card>
		<div class="section">
			<h3>Payment Method</h3>
			<p class="empty-state">No payment method on file. Add one when upgrading your plan.</p>
		</div>
	</Card>

	<Card>
		<div class="section">
			<h3>Billing History</h3>
			<p class="empty-state">No invoices yet.</p>
		</div>
	</Card>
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

	@media (max-width: 768px) {
		.plans { grid-template-columns: 1fr; }
	}
</style>
