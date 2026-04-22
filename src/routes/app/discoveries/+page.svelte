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
	import { discoveryApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { researchFamilyLinks } from '$lib/ccw/core/navigation/families';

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
	let readinessResult = $state<Record<string, unknown> | null>(null);
	let doseInfo = $state<Record<string, unknown> | null>(null);
	let optimalTiming = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let checking = $state('');
	const relatedStations = researchFamilyLinks;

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

	async function checkReadiness() {
		checking = 'readiness';
		try {
			readinessResult = await discoveryApi.readiness({
				prior_sleep_quality: 70, pre_hrv_rmssd: 35, chronotype_alignment: 0.7,
				estimated_stress: 0.4, days_since_last_session: 1,
				total_session_count: insights.length, hour_of_day: new Date().getHours()
			});
			addToast('Readiness assessed', 'success');
		} catch { addToast('Readiness check failed', 'error'); }
		checking = '';
	}

	async function loadDose() {
		const userId = auth.user?.id;
		if (!userId) return;
		checking = 'dose';
		try {
			doseInfo = await discoveryApi.doseGet(userId);
			optimalTiming = await discoveryApi.doseOptimalTiming(userId);
			addToast('Dose data loaded', 'info');
		} catch { addToast('No dose data available', 'info'); }
		checking = '';
	}

	async function checkReproducibility() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to run reproducibility analysis', 'info');
			return;
		}
		checking = 'repro';
		try {
			await discoveryApi.reproducibility({ user_id: userId });
			addToast('Reproducibility analysis complete', 'info');
		} catch { addToast('Analysis failed', 'error'); }
		checking = '';
	}

	async function checkPolyvagal() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to run polyvagal analysis', 'info');
			return;
		}
		checking = 'polyvagal';
		try {
			await discoveryApi.polyvagal({ user_id: userId });
			addToast('Polyvagal analysis complete', 'info');
		} catch { addToast('Analysis failed', 'error'); }
		checking = '';
	}
</script>

<svelte:head><title>Discoveries — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="discoveries-page">
	<h2>Your Discoveries</h2>
	<p class="subtitle">Cross-domain patterns, dose tracking, readiness, and reproducibility</p>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
		<a href="/app/temporal"><Button variant="ghost" size="sm">Temporal Intelligence</Button></a>
		<a href="/app/sleep"><Button variant="ghost" size="sm">Sleep &amp; Dreams</Button></a>
		<a href="/app/spaceweather"><Button variant="ghost" size="sm">Space Weather</Button></a>
		<a href="/app/predictive"><Button variant="ghost" size="sm">Predictive Health</Button></a>
		<a href="/app/personalization"><Button variant="ghost" size="sm">Personalisation</Button></a>
	</div>

	<!-- Controls -->
	<Card>
		<div class="controls-panel">
			<Button variant="primary" size="sm" onclick={checkReadiness} loading={checking === 'readiness'}>Check Readiness</Button>
			<Button variant="secondary" size="sm" onclick={loadDose} loading={checking === 'dose'}>Dose Tracking</Button>
			<Button variant="secondary" size="sm" onclick={checkReproducibility} loading={checking === 'repro'}>Reproducibility</Button>
			<Button variant="secondary" size="sm" onclick={checkPolyvagal} loading={checking === 'polyvagal'}>Polyvagal</Button>
		</div>
		{#if readinessResult}
			<div class="result-row">
				<Badge variant={Number(readinessResult.readiness_score ?? 0) > 70 ? 'success' : 'warning'}>
					Readiness: {typeof readinessResult.readiness_score === 'number' ? readinessResult.readiness_score.toFixed(0) : '—'}%
				</Badge>
				<span class="result-detail">{readinessResult.recommendation ?? ''}</span>
			</div>
		{/if}
		{#if doseInfo}
			<div class="result-row">
				<Badge variant="info">Dose</Badge>
				{#each Object.entries(doseInfo).filter(([k]) => k !== 'user_id').slice(0, 4) as [key, val]}
					<span class="result-detail">{key.replace(/_/g, ' ')}: {typeof val === 'number' ? val.toFixed(1) : val}</span>
				{/each}
			</div>
		{/if}
	</Card>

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

	.controls-panel { padding: 1rem; display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0; }
	.result-row { padding: 0.5rem 1rem; display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; border-top: 1px solid var(--border); }
	.result-detail { color: var(--text-secondary); }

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
