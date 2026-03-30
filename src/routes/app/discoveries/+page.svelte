<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Discoveries Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { api } from '$lib/api/client';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	interface Insight {
		dimension: string;
		title: string;
		description: string;
		effect_size: number;
		confidence: number;
		sample_size: number;
		actionable: boolean;
		recommendation: string;
	}

	let insights: Insight[] = $state([]);
	let loading = $state(true);

	function effectBadge(size: number): 'success' | 'warning' | 'danger' | 'default' {
		const abs = Math.abs(size);
		if (abs >= 0.3) return 'success';
		if (abs >= 0.15) return 'warning';
		return 'default';
	}

	function dimensionLabel(d: string): string {
		const labels: Record<string, string> = {
			spacing_effect: 'Session Spacing',
			circadian_response: 'Time of Day',
			hrv_stratification: 'HRV Baseline',
			habituation: 'Habituation',
			frequency_response: 'Frequency Band',
			insufficient_data: 'Insufficient Data'
		};
		return labels[d] ?? d;
	}

	onMount(async () => {
		try {
			const userId = auth.user?.id;
			if (!userId) {
				loading = false;
				return;
			}
			const res = await api.get<{ insights: Insight[] }>(`/api/v1/discovery/insights/${userId}`);
			insights = res.insights;
		} catch {
			addToast('Failed to load discoveries', 'error');
		}
		loading = false;
	});
</script>

<svelte:head><title>Discoveries — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="discoveries-page">
	<h2>Your Discoveries</h2>
	<p class="subtitle">Cross-domain patterns found in your session data</p>

	{#if loading}
		<div class="centre"><Spinner /></div>
	{:else if insights.length === 0}
		<Card>
			<p class="empty">No discoveries yet. Complete more sessions to enable pattern detection.</p>
		</Card>
	{:else}
		<div class="insight-list" role="list">
			{#each insights as insight (insight.dimension)}
				<Card hover>
					<div class="insight" role="listitem">
						<div class="insight-header">
							<Badge variant={effectBadge(insight.effect_size)}>
								{#snippet children()}{dimensionLabel(insight.dimension)}{/snippet}
							</Badge>
							{#if insight.actionable}
								<span class="actionable" aria-label="Actionable insight">Actionable</span>
							{/if}
						</div>

						<h3>{insight.title}</h3>
						<p class="description">{insight.description}</p>

						<div class="metrics">
							<span class="metric">
								Effect: <strong>{(insight.effect_size * 100).toFixed(0)}%</strong>
							</span>
							<span class="metric">
								Confidence: <strong>{(insight.confidence * 100).toFixed(0)}%</strong>
							</span>
							<span class="metric">
								Samples: <strong>{insight.sample_size}</strong>
							</span>
						</div>

						{#if insight.recommendation}
							<div class="recommendation">
								{insight.recommendation}
							</div>
						{/if}
					</div>
				</Card>
			{/each}
		</div>
	{/if}
</div>
</TierGate>

<style>
	.discoveries-page {
		max-width: 800px;
		margin: 0 auto;
		padding: 2rem 1rem;
	}

	h2 { margin-bottom: 0.25rem; }

	.subtitle {
		color: var(--text-muted);
		font-size: 0.875rem;
		margin-bottom: 1.5rem;
	}

	.centre {
		display: flex;
		justify-content: center;
		padding: 4rem 0;
	}

	.empty {
		text-align: center;
		color: var(--text-muted);
		padding: 2rem;
	}

	.insight-list {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.insight-header {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 0.5rem;
	}

	.actionable {
		font-size: 0.6875rem;
		font-weight: 600;
		color: var(--accent-green);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	h3 {
		font-size: 1rem;
		margin: 0 0 0.5rem;
	}

	.description {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		line-height: 1.5;
		margin-bottom: 0.75rem;
	}

	.metrics {
		display: flex;
		gap: 1.25rem;
		font-size: 0.75rem;
		color: var(--text-muted);
		margin-bottom: 0.75rem;
	}

	.metric strong {
		color: var(--text-primary);
	}

	.recommendation {
		font-size: 0.8125rem;
		padding: 0.625rem 0.75rem;
		background: rgba(0, 212, 255, 0.06);
		border-left: 3px solid var(--accent-cyan);
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
		color: var(--text-secondary);
	}
</style>
