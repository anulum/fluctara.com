<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cosmic Entrainment (ephemeris, natal chart, pulsar mapping, cosmic session)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
import { cosmicApi, entrainmentApi } from '$lib/api/endpoints';
import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
import Button from '$lib/components/ui/Button.svelte';
import Badge from '$lib/components/ui/Badge.svelte';
import Spinner from '$lib/components/ui/Spinner.svelte';
import type { Protocol } from '$lib/types/api';
import {
	cosmicGeometryFamilyLinks,
	firstFamilyLinkVariant,
	sessionStartActionLink
} from '$lib/ccw/core/navigation/families';

	let positions = $state<Record<string, unknown> | null>(null);
	let bodies = $state<Record<string, unknown>>({});
	let frequencies = $state<Record<string, number>>({});
	let alignments = $state<Record<string, unknown>[]>([]);
	let chart = $state<Record<string, unknown> | null>(null);
	let pulsars = $state<Record<string, unknown> | null>(null);
	let selectedBody = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let computing = $state('');

	onMount(async () => {
		await Promise.allSettled([
			cosmicApi.positions().then(p => { positions = p; }),
			cosmicApi.bodies().then(b => {
				const d = b as unknown as Record<string, unknown>;
				bodies = (d.bodies ?? d) as unknown as Record<string, unknown>;
			}),
			cosmicApi.frequencies().then(f => {
				const d = f as unknown as Record<string, unknown>;
				frequencies = (d.all_mappings ?? d.frequencies ?? d) as Record<string, number>;
			}),
			cosmicApi.alignments().then(a => {
				const d = a as unknown as Record<string, unknown>;
				alignments = (d.alignments ?? a) as Record<string, unknown>[];
			}),
		]);
		loading = false;
	});

	async function refreshPositions() {
		computing = 'positions';
		try {
			positions = await cosmicApi.positions();
			addToast('Positions refreshed', 'success');
		} catch { addToast('Refresh failed', 'error'); }
		computing = '';
	}

	async function viewBody(name: string) {
		try {
			selectedBody = await cosmicApi.body(name);
		} catch { addToast('Body data unavailable', 'error'); }
	}

	async function loadChart() {
		computing = 'chart';
		try {
			chart = await cosmicApi.chart();
			addToast('Natal chart computed', 'success');
		} catch { addToast('Chart unavailable', 'error'); }
		computing = '';
	}

	async function loadPulsars() {
		computing = 'pulsars';
		try {
			pulsars = await cosmicApi.pulsarBrainwave();
			addToast('Pulsar brainwave mapping loaded', 'success');
		} catch { addToast('Pulsar data unavailable', 'error'); }
		computing = '';
	}

	async function startCosmicEntrainment() {
		if (!positions) { addToast('Load positions first', 'info'); return; }
		computing = 'entrainment';
		try {
			devicesRuntime.captureCurrentSnapshot();
			if (sessionRuntime.isActive) {
				addToast('An entrainment session is already active — opening Player', 'info');
				await goto(sessionStartActionLink.href);
				return;
			}

			const protocols = await entrainmentApi.protocols();
			const freqEntries = Object.entries(frequencies).filter(([, hz]) => typeof hz === 'number');
			const dominantHz = freqEntries.length > 0
				? Math.max(...freqEntries.map(([, hz]) => hz))
				: 10;
			const targetCategory = dominantHz < 4 ? 'delta'
				: dominantHz < 8 ? 'theta'
				: dominantHz < 12 ? 'alpha'
				: 'focus';
			const protocol = protocols.find((p: Protocol) => p.category === targetCategory) ?? protocols[0];

			if (!protocol) {
				throw new Error('No entrainment protocols available');
			}

			await sessionRuntime.start(protocol);
			addToast(`Cosmic entrainment started with ${protocol.name}`, 'success');
			await goto(sessionStartActionLink.href);
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to start entrainment';
			addToast(msg, 'error');
		}
		computing = '';
	}

	function closeBody() { selectedBody = null; }

	let positionEntries = $derived(() => {
		if (!positions) return [];
		return Object.entries(positions).filter(([k]) => !k.startsWith('_') && k !== 'timestamp');
	});

	let dominantPlanet = $derived(() => {
		if (!positions) return null;
		const entries = Object.entries(positions).filter(([k]) => !k.startsWith('_') && k !== 'timestamp');
		return entries.length > 0 ? entries[0] : null;
	});
</script>

<svelte:head><title>Cosmic Entrainment — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Cosmic Entrainment</h2>
			<p class="subtitle">Planetary positions, stellar frequencies, and cosmic rhythm entrainment</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={refreshPositions} loading={computing === 'positions'}>Refresh</Button>
			<Button variant="secondary" size="sm" onclick={loadChart} loading={computing === 'chart'}>Natal Chart</Button>
			<Button variant="secondary" size="sm" onclick={loadPulsars} loading={computing === 'pulsars'}>Pulsars</Button>
			<Button variant="secondary" size="sm" onclick={startCosmicEntrainment} loading={computing === 'entrainment'}>Start Entrainment</Button>
		</div>
	</div>
	<div class="launcher-strip">
		{#each cosmicGeometryFamilyLinks as station}
			<a href={station.href}>
				<Button variant={firstFamilyLinkVariant(station.href, cosmicGeometryFamilyLinks)} size="sm">{station.label}</Button>
			</a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Body detail overlay -->
		{#if selectedBody}
			<Card>
				<div class="body-detail">
					<div class="detail-header">
						<h3>{selectedBody.name ?? '—'}</h3>
						<button class="close-btn" onclick={closeBody}>×</button>
					</div>
					<div class="detail-grid">
						{#each Object.entries(selectedBody).filter(([k]) => k !== 'name').slice(0, 10) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? val.toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
							</div>
						{/each}
					</div>
					{#if selectedBody.frequency_hz}
						<div class="body-freq">
							<span class="freq-label">Entrainment Frequency</span>
							<span class="freq-value">{(selectedBody.frequency_hz as number).toFixed(2)} Hz</span>
						</div>
					{/if}
				</div>
			</Card>
		{/if}

		<!-- Natal Chart -->
		{#if chart}
			<section>
				<h3>Natal Chart</h3>
				<Card>
					<div class="chart-panel">
						<div class="chart-grid">
							{#each Object.entries(chart).filter(([k]) => !k.startsWith('_')).slice(0, 12) as [key, val]}
								<div class="chart-item">
									<span class="chart-key">{key.replace(/_/g, ' ')}</span>
									{#if typeof val === 'object' && val !== null}
										{@const obj = val as Record<string, unknown>}
										<span class="chart-val">{obj.sign ?? obj.house ?? JSON.stringify(val).slice(0, 40)}</span>
										{#if obj.degree != null}
											<span class="chart-degree">{(obj.degree as number).toFixed(1)}°</span>
										{/if}
									{:else}
										<span class="chart-val">{typeof val === 'number' ? (val as number).toFixed(2) : String(val)}</span>
									{/if}
								</div>
							{/each}
						</div>
						{#if chart.ascendant}
							{@const asc = chart.ascendant as Record<string, unknown>}
							<div class="ascendant-row">
								<Badge variant="info">Ascendant</Badge>
								<span>{asc.sign ?? ''} {typeof asc.degree === 'number' ? (asc.degree as number).toFixed(1) + '°' : ''}</span>
							</div>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Pulsar Brainwave Mapping -->
		{#if pulsars}
			<section>
				<h3>Pulsar Brainwave Mapping</h3>
				<Card>
					<div class="pulsar-panel">
						{#each Object.entries(pulsars).filter(([k]) => !k.startsWith('_')).slice(0, 10) as [key, val]}
							{@const p = (typeof val === 'object' && val !== null) ? val as Record<string, unknown> : { value: val }}
							<div class="pulsar-row">
								<span class="pulsar-name">{key.replace(/_/g, ' ')}</span>
								{#if p.frequency_hz != null}
									<span class="pulsar-freq">{(p.frequency_hz as number).toFixed(3)} Hz</span>
								{/if}
								{#if p.brainwave_band}
									<Badge variant={p.brainwave_band === 'alpha' ? 'success' : p.brainwave_band === 'theta' ? 'info' : 'warning'}>{p.brainwave_band}</Badge>
								{:else}
									<span class="pulsar-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
								{/if}
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<div class="grid-2">
			<!-- Positions -->
			<section>
				<h3>Current Positions</h3>
				{#if positionEntries().length > 0}
					<Card>
						<div class="positions-panel">
							{#each positionEntries() as [planet, data]}
								{@const d = data as Record<string, unknown>}
								<div class="pos-row">
									<span class="planet">{planet}</span>
									<span class="lon">{typeof d.longitude === 'number' ? (d.longitude as number).toFixed(1) + '°' : d.sign ?? String(data)}</span>
									<span class="sign">{d.sign ?? ''}</span>
								</div>
							{/each}
						</div>
					</Card>
				{:else}
					<Card><div class="empty">No position data.</div></Card>
				{/if}
			</section>

			<!-- Bodies catalog -->
			<section>
				<h3>Celestial Bodies</h3>
				<div class="body-grid">
					{#each Object.entries(bodies).slice(0, 16) as [name, body]}
						{@const b = body as Record<string, unknown>}
						<Card hover>
							<button class="body-card" onclick={() => viewBody(name)}>
								<strong>{name}</strong>
								<span class="freq">{b.frequency_hz ? `${b.frequency_hz} Hz` : ''}</span>
							</button>
						</Card>
					{/each}
				</div>
			</section>
		</div>

		<!-- Frequencies -->
		{#if Object.keys(frequencies).length > 0}
			<section>
				<h3>Entrainment Frequencies</h3>
				<div class="freq-grid">
					{#each Object.entries(frequencies) as [name, hz]}
						<span class="freq-chip">{name}: {typeof hz === 'number' ? hz.toFixed(1) : hz} Hz</span>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Alignments -->
		{#if alignments.length > 0}
			<section>
				<h3>Current Alignments</h3>
				{#each alignments as align}
					<Card>
						<div class="align-row">
							<strong>{align.body ?? align.planet ?? '—'}</strong>
							{#if align.target}
								<span class="align-target">{align.aspect ?? ''} {align.target}</span>
							{/if}
							<Badge>{align.aspect ?? 'conjunction'}</Badge>
							<span class="align-sig">{typeof align.significance === 'number' ? ((align.significance as number) * 100).toFixed(0) + '%' : ''}</span>
						</div>
					</Card>
				{/each}
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }

	.body-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.detail-header h3 { margin: 0; text-transform: capitalize; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.detail-grid { display: flex; flex-direction: column; gap: 0.25rem; }
	.body-freq { margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; }
	.freq-label { font-size: 0.8125rem; color: var(--text-secondary); }
	.freq-value { font-size: 1.125rem; font-weight: 700; color: var(--accent-cyan); font-family: monospace; }

	.chart-panel { padding: 1rem; }
	.chart-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.5rem; margin-bottom: 0.75rem; }
	.chart-item { padding: 0.5rem; background: var(--bg-primary); border-radius: var(--radius-sm); }
	.chart-key { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.chart-val { font-size: 0.875rem; font-weight: 600; text-transform: capitalize; }
	.chart-degree { font-size: 0.75rem; color: var(--accent-cyan); font-family: monospace; margin-left: 0.25rem; }
	.ascendant-row { display: flex; align-items: center; gap: 0.5rem; padding-top: 0.5rem; border-top: 1px solid var(--border); font-size: 0.875rem; text-transform: capitalize; }

	.pulsar-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.pulsar-row { display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; }
	.pulsar-name { font-weight: 600; text-transform: capitalize; min-width: 120px; }
	.pulsar-freq { font-family: monospace; color: var(--accent-cyan); }
	.pulsar-val { font-family: monospace; color: var(--text-secondary); }

	.positions-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.pos-row { display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; text-transform: capitalize; }
	.planet { font-weight: 600; min-width: 80px; }
	.lon { font-family: monospace; min-width: 60px; }
	.sign { color: var(--text-secondary); }
	.body-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 0.5rem; }
	.body-card { padding: 0.5rem; width: 100%; text-align: center; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); text-transform: capitalize; }
	.body-card .freq { font-size: 0.75rem; color: var(--accent-cyan); display: block; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
	.freq-grid { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.freq-chip { font-size: 0.75rem; padding: 0.25rem 0.5rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: monospace; text-transform: capitalize; }
	.align-row { padding: 0.75rem; display: flex; align-items: center; gap: 0.75rem; text-transform: capitalize; }
	.align-target { font-size: 0.8125rem; color: var(--text-secondary); }
	.align-sig { font-size: 0.75rem; color: var(--accent-cyan); margin-left: auto; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
