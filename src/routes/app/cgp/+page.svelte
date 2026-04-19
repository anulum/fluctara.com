<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cosmogram (CGP score, temporal evolution, transit-based entrainment)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { cgpApi, cosmicApi, entrainmentApi } from '$lib/api/endpoints';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { buildHarmonyDigest, normaliseTransit } from '$lib/ccw/runtime/transit-harmony/harmony';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import CosmicGeometryPanel from '$lib/components/cgp/CosmicGeometryPanel.svelte';
	import RealtimeEphemerisPanel from '$lib/components/cgp/RealtimeEphemerisPanel.svelte';
	import type { Protocol } from '$lib/types/api';

	let score = $state<Record<string, unknown> | null>(null);
	let transits = $state<Record<string, unknown>[]>([]);
	let temporal = $state<Record<string, unknown> | null>(null);
	let frequencies = $state<Record<string, number>>({});
	let fixedStars = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	let computing = $state('');
	const relatedStations = [
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/vibrana', label: 'VIBRANA' },
		{ href: '/app/xr', label: 'WebXR' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/cymatics', label: 'Cymatics' }
	];

	onMount(async () => {
		await Promise.allSettled([
			cgpApi.score().then(s => { score = s; }),
			cgpApi.transits().then(t => {
				const d = t as unknown as Record<string, unknown>;
				transits = (d.transits ?? t) as Record<string, unknown>[];
			}),
			cosmicApi.fixedStars().then(fs => { fixedStars = fs; }),
			cosmicApi.frequencies().then(f => {
				const d = f as unknown as Record<string, unknown>;
				frequencies = (d.all_mappings ?? d.frequencies ?? d) as Record<string, number>;
			}),
		]);
		loading = false;
	});

	async function refreshScore() {
		computing = 'score';
		try {
			score = await cgpApi.score();
			addToast('CGP score refreshed', 'success');
		} catch { addToast('Failed to refresh', 'error'); }
		computing = '';
	}

	async function computeTemporal() {
		computing = 'temporal';
		try {
			temporal = await cgpApi.temporal();
			addToast('Temporal evolution computed', 'success');
		} catch { addToast('Temporal computation failed', 'error'); }
		computing = '';
	}

	async function startCosmicEntrainment() {
		if (!score) { addToast('Compute CGP score first', 'info'); return; }
		computing = 'entrainment';
		try {
			if (sessionRuntime.isActive) {
				addToast('An entrainment session is already active — opening Player', 'info');
				await goto('/app/player');
				return;
			}

			const protocols = await entrainmentApi.protocols();
			const harmony = harmonyPct();
			const transitHint = transits.find(
				(transit) => typeof transit.recommended_protocol === 'string'
					&& String(transit.recommended_protocol).trim().length > 0
			);
			const targetCategory = harmony >= 75 ? 'alpha' : harmony >= 50 ? 'theta' : 'focus';
			const hint = String(transitHint?.recommended_protocol ?? '').toLowerCase();
			const protocol = protocols.find((p: Protocol) => p.category === hint || p.name.toLowerCase() === hint)
				?? protocols.find((p: Protocol) => p.category === targetCategory)
				?? protocols[0];

			if (!protocol) {
				throw new Error('No entrainment protocols available');
			}

			await sessionRuntime.start(protocol);
			addToast(`Cosmic entrainment started with ${protocol.name}`, 'success');
			await goto('/app/player');
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to start entrainment';
			addToast(msg, 'error');
		}
		computing = '';
	}

	let harmonyPct = $derived(() => {
		if (!score || typeof score.harmony !== 'number' || typeof score.total !== 'number') return 0;
		return score.total > 0 ? Math.round((score.harmony as number / (score.total as number)) * 100) : 0;
	});

	let harmonyDigest = $derived.by(() =>
		buildHarmonyDigest(transits.map((t) => normaliseTransit(t)))
	);
</script>

<svelte:head><title>Cosmogram — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Cosmogram</h2>
			<p class="subtitle">Cosmic Geometry Protocol — planetary transit scoring and entrainment</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={refreshScore} loading={computing === 'score'}>Refresh Score</Button>
			<Button variant="secondary" size="sm" onclick={computeTemporal} loading={computing === 'temporal'}>Temporal</Button>
			<Button variant="secondary" size="sm" onclick={startCosmicEntrainment}>Cosmic Entrainment</Button>
		</div>
	</div>
	<div class="launcher-strip">
		<a href="/app/player"><Button variant="secondary" size="sm">Player</Button></a>
		<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
		<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Score -->
		{#if score}
			<div class="score-grid">
				<Card>
					<div class="score-card">
						<span class="score-label">Total CGP</span>
						<span class="score-value">{typeof score.total === 'number' ? (score.total as number).toFixed(1) : '—'}</span>
					</div>
				</Card>
				<Card>
					<div class="score-card">
						<span class="score-label">Harmony</span>
						<span class="score-value harmony">{typeof score.harmony === 'number' ? (score.harmony as number).toFixed(1) : '—'}</span>
					</div>
				</Card>
				<Card>
					<div class="score-card">
						<span class="score-label">Tension</span>
						<span class="score-value tension">{typeof score.tension === 'number' ? (score.tension as number).toFixed(1) : '—'}</span>
					</div>
				</Card>
				<Card>
					<div class="score-card">
						<span class="score-label">Dominant</span>
						<span class="score-value">{score.dominant_planet ?? '—'}</span>
					</div>
				</Card>
			</div>

			<!-- Harmony bar -->
			<div class="harmony-bar-wrap">
				<div class="harmony-bar"><div class="harmony-fill" style:width="{harmonyPct()}%"></div></div>
				<span class="harmony-label">{harmonyPct()}% harmony · {100 - harmonyPct()}% tension</span>
			</div>
		{/if}

		<!-- Realtime ephemeris (positions + lunar + aspects) -->
		<RealtimeEphemerisPanel />

		<!-- Multi-view cosmic geometry (Overview / Galactic / Galaxies / Clusters / Stars / Pulsars / Frequencies) -->
		<CosmicGeometryPanel />

		<!-- Temporal -->
		{#if temporal}
			<section>
				<h3>Temporal Evolution</h3>
				<Card>
					<div class="temporal-panel">
						{#each Object.entries(temporal).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? val.toFixed(2) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Local harmony digest -->
		{#if harmonyDigest.total > 0}
			<section>
				<h3>Harmony Digest</h3>
				<Card>
					<div class="digest-panel">
						<div class="digest-row">
							<span class="digest-label">Classified</span>
							<div class="sev-row">
								<span class="sev-chip sev-harm">{harmonyDigest.harmoniousCount} harmonious</span>
								<span class="sev-chip sev-tense">{harmonyDigest.tenseCount} tense</span>
								<span class="sev-chip sev-neutral">{harmonyDigest.neutralCount} neutral</span>
							</div>
						</div>
						<div class="digest-row">
							<span class="digest-label">Weighted score</span>
							<span class="digest-val">{harmonyDigest.harmonyScore.toFixed(0)} / 100</span>
						</div>
						<div class="digest-row">
							<span class="digest-label">Suggested band</span>
							<span class="digest-val">{harmonyDigest.suggestedBand.label} ({harmonyDigest.suggestedBand.lowHz}–{harmonyDigest.suggestedBand.highHz} Hz)</span>
						</div>
						{#if harmonyDigest.strongest}
							<div class="digest-row">
								<span class="digest-label">Strongest</span>
								<span class="digest-val">
									{harmonyDigest.strongest.planet1}
									{#if harmonyDigest.strongest.planet2}
										{harmonyDigest.strongest.aspect} {harmonyDigest.strongest.planet2}
									{:else}
										{harmonyDigest.strongest.aspect}
									{/if}
								</span>
							</div>
						{/if}
						{#if harmonyDigest.byPlanet.length > 0}
							<div class="planet-chips">
								{#each harmonyDigest.byPlanet.slice(0, 6) as p}
									<span class="planet-chip">
										<strong>{p.planet}</strong>
										<span class="planet-meta">{p.occurrences}×</span>
										{#if p.harmoniousCount > 0}<span class="planet-harm">+{p.harmoniousCount}</span>{/if}
										{#if p.tenseCount > 0}<span class="planet-tense">−{p.tenseCount}</span>{/if}
									</span>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Transits -->
		<section>
			<h3>Active Transits ({transits.length})</h3>
			{#if transits.length > 0}
				<div class="transit-grid">
					{#each transits as transit}
						<Card>
							<div class="transit-card">
								<div class="transit-header">
									<strong>{transit.planet1 ?? transit.planet ?? '—'}</strong>
									<Badge variant={transit.harmony ? 'success' : 'warning'}>{transit.aspect ?? transit.transit_type ?? '—'}</Badge>
								</div>
								{#if transit.planet2}
									<span class="transit-target">{transit.aspect ?? ''} {transit.planet2}</span>
								{/if}
								{#if transit.recommended_protocol}
									<span class="transit-rec">{transit.recommended_protocol}</span>
								{/if}
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No active transits.</div></Card>
			{/if}
		</section>

		<!-- Fixed stars -->
		{#if fixedStars.length > 0}
			<section>
				<h3>Fixed Stars ({fixedStars.length})</h3>
				<div class="star-grid">
					{#each fixedStars.slice(0, 12) as star}
						<Card>
							<div class="star-card">
								<strong>{star.name ?? '—'}</strong>
								{#if star.constellation}
									<span class="constellation">{star.constellation}</span>
								{/if}
								<div class="star-meta">
									{#if typeof star.magnitude === 'number'}
										<span>mag {(star.magnitude as number).toFixed(1)}</span>
									{/if}
									{#if typeof star.frequency_hz === 'number'}
										<span>{(star.frequency_hz as number).toFixed(1)} Hz</span>
									{/if}
								</div>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Planetary frequencies -->
		{#if Object.keys(frequencies).length > 0}
			<section>
				<h3>Planetary Frequencies</h3>
				<div class="freq-grid">
					{#each Object.entries(frequencies) as [name, hz]}
						<span class="freq-chip">{name}: {typeof hz === 'number' ? hz.toFixed(1) : hz} Hz</span>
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
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }

	.score-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-bottom: 1rem; }
	.score-card { padding: 1rem; text-align: center; }
	.score-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.score-value { font-size: 1.5rem; font-weight: 700; text-transform: capitalize; }
	.score-value.harmony { color: var(--accent-green); }
	.score-value.tension { color: var(--accent-red); }

	.harmony-bar-wrap { margin-bottom: 1.5rem; }
	.harmony-bar { height: 8px; background: var(--accent-red); border-radius: 4px; overflow: hidden; }
	.harmony-fill { height: 100%; background: var(--accent-green); border-radius: 4px; transition: width 0.5s; }
	.harmony-label { font-size: 0.75rem; color: var(--text-muted); margin-top: 0.25rem; display: block; }

	.temporal-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }

	/* Harmony digest */
	.digest-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.55rem; }
	.digest-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; font-size: 0.82rem; }
	.digest-label { color: var(--text-muted); text-transform: uppercase; font-size: 0.66rem; letter-spacing: 0.06em; }
	.digest-val { font-family: monospace; font-weight: 600; color: var(--text-primary); }
	.sev-row { display: flex; gap: 0.4rem; flex-wrap: wrap; }
	.sev-chip { font-size: 0.72rem; font-weight: 600; padding: 0.15rem 0.5rem; border-radius: 999px; font-family: monospace; }
	.sev-chip.sev-harm { background: rgba(34, 197, 94, 0.15); color: #86efac; }
	.sev-chip.sev-tense { background: rgba(239, 68, 68, 0.15); color: #fca5a5; }
	.sev-chip.sev-neutral { background: rgba(148, 163, 184, 0.15); color: #cbd5e1; }
	.planet-chips { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.25rem; }
	.planet-chip { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; padding: 0.18rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-card); font-family: monospace; }
	.planet-chip strong { color: var(--text-primary); text-transform: capitalize; }
	.planet-meta { color: var(--text-muted); }
	.planet-harm { color: #86efac; }
	.planet-tense { color: #fca5a5; }

	.transit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.transit-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.transit-header { display: flex; justify-content: space-between; align-items: center; }
	.transit-target { font-size: 0.8125rem; color: var(--text-secondary); text-transform: capitalize; }
	.transit-rec { font-size: 0.75rem; color: var(--accent-cyan); }

	        .star-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.75rem; }
        .star-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.25rem; }
        .constellation { font-size: 0.75rem; color: var(--text-muted); }
        .star-meta { display: flex; justify-content: space-between; align-items: center; font-size: 0.6875rem; color: var(--text-secondary); margin-top: 0.25rem; }
        .freq-grid { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.freq-chip { font-size: 0.75rem; padding: 0.25rem 0.5rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: monospace; text-transform: capitalize; }

	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .score-grid { grid-template-columns: repeat(2, 1fr); } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
