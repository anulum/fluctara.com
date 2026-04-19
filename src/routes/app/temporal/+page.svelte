<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Temporal Intelligence (CCW-parity: signal ingest, cycle detection, trend, correlate)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { temporalApi } from '$lib/api/endpoints';
	import { api } from '$lib/api/client';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	const relatedSurfaces = [
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
	] as const;

	let patterns = $state<Record<string, unknown>[]>([]);
	let trend = $state<Record<string, unknown> | null>(null);
	let cycles = $state<Record<string, unknown>[] | null>(null);
	let correlations = $state<Record<string, unknown>[] | null>(null);
	let loading = $state(true);
	let channelName = $state('evs_score');
	let ingestValue = $state(50);
	let detecting = $state('');

	onMount(async () => {
		const userId = auth.user?.id;
		if (userId) {
			await Promise.allSettled([
				temporalApi.patterns(userId).then(p => {
					patterns = (Array.isArray(p) ? p : (p as Record<string, unknown>).patterns ?? []) as Record<string, unknown>[];
				})
			]);
		}
		loading = false;
	});

	async function ingestSample() {
		try {
			await api.post('/api/v1/temporal/ingest', {
				channel: channelName,
				value: ingestValue,
				timestamp: Date.now() / 1000,
			});
			addToast(`Sample ingested: ${channelName}=${ingestValue}`, 'info');
		} catch { addToast('Ingest failed', 'error'); }
	}

	async function detectTrend() {
		detecting = 'trend';
		try {
			trend = await api.get(`/api/v1/temporal/trend/${channelName}`);
			addToast('Trend detected', 'success');
		} catch { addToast('Trend detection failed', 'error'); }
		detecting = '';
	}

	async function detectCycles() {
		detecting = 'cycles';
		try {
			const raw = await api.get<Record<string, unknown>>(`/api/v1/temporal/cycles/${channelName}`);
			const c = (raw as Record<string, unknown>).cycles ?? raw;
			cycles = (Array.isArray(c) ? c : []) as Record<string, unknown>[];
			addToast(`${cycles.length} cycles detected`, 'success');
		} catch { addToast('Cycle detection failed', 'error'); }
		detecting = '';
	}

	async function correlate() {
		detecting = 'correlate';
		try {
			const raw = await api.post<Record<string, unknown>>('/api/v1/temporal/correlate', {
				channels: [channelName, 'hrv'],
			});
			const c = (raw as Record<string, unknown>).correlations ?? raw;
			correlations = (Array.isArray(c) ? c : []) as Record<string, unknown>[];
			addToast(`${correlations.length} correlations found`, 'success');
		} catch { addToast('Correlation failed', 'error'); }
		detecting = '';
	}
</script>

<svelte:head><title>Temporal Intelligence — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Temporal Intelligence</h2>
			<p class="subtitle">Signal analysis, cycle detection, trend forecasting, and cross-correlation</p>
		</div>
	</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
		<a href="/app/sleep"><Button variant="ghost" size="sm">Sleep &amp; Dreams</Button></a>
		<a href="/app/spaceweather"><Button variant="ghost" size="sm">Space Weather</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Ingest controls -->
		<Card>
			<div class="control-panel">
				<h3>Signal Ingest</h3>
				<div class="control-row">
					<label for="channel">Channel:</label>
					<select id="channel" bind:value={channelName}>
						{#each ['evs_score', 'hrv_rmssd', 'heart_rate', 'coherence', 'alpha_power', 'stress'] as ch}
							<option value={ch}>{ch.replace(/_/g, ' ')}</option>
						{/each}
					</select>
				</div>
				<div class="control-row">
					<label for="val">Value:</label>
					<input id="val" type="number" bind:value={ingestValue} min="0" max="200" step="0.1" />
					<Button variant="primary" size="sm" onclick={ingestSample}>Ingest</Button>
				</div>
				<div class="action-row">
					<Button variant="secondary" size="sm" onclick={detectTrend} loading={detecting === 'trend'}>Detect Trend</Button>
					<Button variant="secondary" size="sm" onclick={detectCycles} loading={detecting === 'cycles'}>Detect Cycles</Button>
					<Button variant="secondary" size="sm" onclick={correlate} loading={detecting === 'correlate'}>Correlate</Button>
				</div>
			</div>
		</Card>

		<!-- Trend result -->
		{#if trend}
			<Card>
				<div class="trend-panel">
					<h3>Trend: {channelName}</h3>
					<div class="trend-grid">
						<div class="trend-item">
							<span class="t-label">Direction</span>
							<Badge variant={trend.direction === 'rising' ? 'success' : trend.direction === 'falling' ? 'warning' : 'info'}>{String(trend.direction ?? 'stable')}</Badge>
						</div>
						<div class="trend-item">
							<span class="t-label">Strength</span>
							<span class="t-val">{typeof trend.strength === 'number' ? (trend.strength as number).toFixed(3) : '—'}</span>
						</div>
						<div class="trend-item">
							<span class="t-label">Slope</span>
							<span class="t-val">{typeof trend.slope === 'number' ? (trend.slope as number).toFixed(4) : '—'}</span>
						</div>
					</div>
				</div>
			</Card>
		{/if}

		<!-- Detected patterns -->
		{#if patterns.length > 0}
			<section>
				<h3>Detected Patterns</h3>
				<div class="pattern-list">
					{#each patterns as pat}
						<Card>
							<div class="pat-row">
								<strong>{pat.name ?? pat.type ?? 'Pattern'}</strong>
								<span class="meta">{pat.frequency_hz ? `${pat.frequency_hz} Hz` : ''} {pat.period_s ? `· ${pat.period_s}s period` : ''}</span>
								<Badge>{String(pat.time_scale ?? pat.category ?? 'temporal')}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
		<!-- Cycles -->
		{#if cycles && cycles.length > 0}
			<section>
				<h3>Detected Cycles ({cycles.length})</h3>
				<div class="pattern-list">
					{#each cycles as c}
						<Card>
							<div class="pat-row">
								<strong>{typeof c.frequency_hz === 'number' ? (c.frequency_hz as number).toFixed(4) + ' Hz' : '—'}</strong>
								<span class="meta">period {typeof c.period_s === 'number' ? (c.period_s as number).toFixed(1) + 's' : '—'} · power {typeof c.power === 'number' ? (c.power as number).toFixed(1) : '—'}</span>
								{#if c.time_scale}
									<Badge>{c.time_scale}</Badge>
								{/if}
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Correlations -->
		{#if correlations && correlations.length > 0}
			<section>
				<h3>Cross-Correlations ({correlations.length})</h3>
				<div class="pattern-list">
					{#each correlations as corr}
						<Card>
							<div class="pat-row">
								<strong>{corr.source ?? '—'} ↔ {corr.target ?? '—'}</strong>
								<span class="meta">r = {typeof corr.coefficient === 'number' ? (corr.coefficient as number).toFixed(4) : '—'} · lag {corr.lag_samples ?? 0}</span>
								<Badge variant={typeof corr.coefficient === 'number' && Math.abs(corr.coefficient as number) > 0.5 ? 'success' : 'info'}>{corr.type ?? 'direct'}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.control-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1rem; }
	.control-row { display: flex; align-items: center; gap: 0.75rem; }
	.control-row label { font-size: 0.8125rem; min-width: 70px; color: var(--text-secondary); }
	.control-row select, .control-row input { padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.875rem; }
	.control-row input { width: 100px; }
	.action-row { display: flex; gap: 0.5rem; }
	.trend-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.trend-grid { display: flex; gap: 2rem; }
	.trend-item { display: flex; flex-direction: column; gap: 0.25rem; }
	.t-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); }
	.t-val { font-size: 1rem; font-weight: 600; font-family: monospace; }
	.pattern-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.pat-row { padding: 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.pat-row strong { flex: 1; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
