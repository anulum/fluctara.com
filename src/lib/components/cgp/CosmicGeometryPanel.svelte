<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cosmic Geometry Panel
  Ported from CCW_STANDALONE/ccw_application/static/js/cosmic-geometry-panel.js
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { cosmicCompatApi } from '$lib/api/endpoints';

	type AnyRec = Record<string, unknown>;
	type CosmicView =
		| 'overview'
		| 'galactic'
		| 'galaxies'
		| 'clusters'
		| 'stars'
		| 'pulsars'
		| 'frequencies';

	const VIEWS: ReadonlyArray<{ id: CosmicView; label: string }> = [
		{ id: 'overview', label: 'Overview' },
		{ id: 'galactic', label: 'Galactic' },
		{ id: 'galaxies', label: 'Galaxies' },
		{ id: 'clusters', label: 'Clusters' },
		{ id: 'stars', label: 'Stars' },
		{ id: 'pulsars', label: 'Pulsars' },
		{ id: 'frequencies', label: 'Frequencies' }
	];

	const ZODIAC_SYMBOLS: Record<string, string> = {
		Aries: '\u2648',
		Taurus: '\u2649',
		Gemini: '\u264A',
		Cancer: '\u264B',
		Leo: '\u264C',
		Virgo: '\u264D',
		Libra: '\u264E',
		Scorpio: '\u264F',
		Sagittarius: '\u2650',
		Capricorn: '\u2651',
		Aquarius: '\u2652',
		Pisces: '\u2653'
	};

	const BAND_COLOURS: Record<string, string> = {
		sub_delta: '#9b59b6',
		delta: '#3498db',
		theta: '#2ecc71',
		alpha: '#f1c40f',
		beta: '#e67e22',
		gamma: '#e74c3c'
	};

	const BAND_LABELS: Record<string, string> = {
		sub_delta: 'Sub-Delta (<0.5 Hz)',
		delta: 'Delta (0.5-4 Hz)',
		theta: 'Theta (4-8 Hz)',
		alpha: 'Alpha (8-13 Hz)',
		beta: 'Beta (13-30 Hz)',
		gamma: 'Gamma (30-100 Hz)'
	};

	let currentView = $state<CosmicView>('overview');
	let loading = $state(false);
	let error = $state<string | null>(null);

	let stats = $state<AnyRec | null>(null);
	let galacticCenter = $state<AnyRec | null>(null);
	let earthPosition = $state<AnyRec | null>(null);
	let galacticFeatures = $state<AnyRec | null>(null);
	let galaxies = $state<AnyRec[]>([]);
	let clusters = $state<AnyRec[]>([]);
	let pleiades = $state<AnyRec | null>(null);
	let royalStars = $state<AnyRec[]>([]);
	let pulsars = $state<AnyRec[]>([]);
	let frequencies = $state<AnyRec | null>(null);

	function zodiacSymbol(sign: unknown): string {
		if (typeof sign !== 'string') return '';
		return ZODIAC_SYMBOLS[sign] ?? sign;
	}

	function num(val: unknown, digits = 2): string {
		return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : '—';
	}

	function intFmt(val: unknown): string {
		return typeof val === 'number' && Number.isFinite(val)
			? Math.round(val).toLocaleString()
			: '—';
	}

	function txt(val: unknown, fallback = '—'): string {
		return typeof val === 'string' && val.length > 0 ? val : fallback;
	}

	function shortName(name: unknown): string {
		if (typeof name !== 'string') return '—';
		const idx = name.indexOf('(');
		return (idx === -1 ? name : name.slice(0, idx)).trim();
	}

	function asArray<T = AnyRec>(val: unknown, key?: string): T[] {
		if (Array.isArray(val)) return val as T[];
		if (val && typeof val === 'object' && key && Array.isArray((val as AnyRec)[key])) {
			return (val as AnyRec)[key] as T[];
		}
		return [];
	}

	function ecliptic(body: AnyRec): AnyRec {
		const e = body.ecliptic;
		return e && typeof e === 'object' ? (e as AnyRec) : {};
	}

	function prop(body: AnyRec, key: string): unknown {
		const p = body.properties;
		return p && typeof p === 'object' ? (p as AnyRec)[key] : undefined;
	}

	async function loadAll() {
		loading = true;
		error = null;
		try {
			const results = await Promise.allSettled([
				cosmicCompatApi.stats(),
				cosmicCompatApi.galacticCenter(),
				cosmicCompatApi.galacticPosition(),
				cosmicCompatApi.galacticFeatures(),
				cosmicCompatApi.galaxies(),
				cosmicCompatApi.clusters(),
				cosmicCompatApi.pleiades(),
				cosmicCompatApi.royalStars(),
				cosmicCompatApi.pulsars(),
				cosmicCompatApi.cosmicFrequencies()
			]);
			const [
				statsResult,
				gcResult,
				earthResult,
				featResult,
				galaxiesResult,
				clustersResult,
				pleiadesResult,
				royalResult,
				pulsarsResult,
				freqResult
			] = results;

			if (statsResult.status === 'fulfilled') stats = statsResult.value as AnyRec;
			if (gcResult.status === 'fulfilled') galacticCenter = gcResult.value as AnyRec;
			if (earthResult.status === 'fulfilled') earthPosition = earthResult.value as AnyRec;
			if (featResult.status === 'fulfilled') galacticFeatures = featResult.value as AnyRec;
			if (galaxiesResult.status === 'fulfilled')
				galaxies = asArray(galaxiesResult.value, 'galaxies');
			if (clustersResult.status === 'fulfilled')
				clusters = asArray(clustersResult.value, 'clusters');
			if (pleiadesResult.status === 'fulfilled') pleiades = pleiadesResult.value as AnyRec;
			if (royalResult.status === 'fulfilled') royalStars = asArray(royalResult.value, 'stars');
			if (pulsarsResult.status === 'fulfilled') pulsars = asArray(pulsarsResult.value, 'pulsars');
			if (freqResult.status === 'fulfilled') frequencies = freqResult.value as AnyRec;

			// Surface an aggregated error if everything rejected
			if (results.every((r) => r.status === 'rejected')) {
				error = 'Failed to load cosmic geometry data.';
			}
		} catch {
			error = 'Failed to load cosmic geometry data.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadAll();
	});

	function switchView(v: CosmicView) {
		currentView = v;
	}

	// Derived helpers for template readability
	let pleiadesStars = $derived.by<AnyRec[]>(() => {
		if (!pleiades) return [];
		const s = pleiades.stars;
		if (s && typeof s === 'object' && !Array.isArray(s)) {
			return Object.values(s as AnyRec) as AnyRec[];
		}
		if (Array.isArray(s)) return s as AnyRec[];
		return [];
	});

	let freqBands = $derived.by<Array<[string, Record<string, number>]>>(() => {
		if (!frequencies) return [];
		const byBand = frequencies.by_band;
		if (!byBand || typeof byBand !== 'object') return [];
		return Object.entries(byBand as Record<string, Record<string, number>>).filter(
			([, mappings]) => mappings && Object.keys(mappings).length > 0
		);
	});
</script>

<section class="cg-panel">
	<header class="cg-header">
		<div class="cg-title">
			<span class="cg-icon" aria-hidden="true">★</span>
			<h3>Cosmic Geometry</h3>
		</div>
		<div class="cg-tabs" role="tablist">
			{#each VIEWS as v}
				<button
					class="cg-tab"
					class:active={currentView === v.id}
					role="tab"
					aria-selected={currentView === v.id}
					onclick={() => switchView(v.id)}
				>{v.label}</button>
			{/each}
		</div>
		<button class="cg-refresh" aria-label="Refresh cosmic data" title="Refresh" onclick={loadAll}
			>↻</button>
	</header>

	{#if loading}
		<div class="cg-loading" role="status">Loading cosmic data…</div>
	{/if}
	{#if error}
		<div class="cg-error" role="alert">{error}</div>
	{/if}

	{#if currentView === 'overview'}
		<div class="cg-view">
			<div class="cg-stats-grid">
				<div class="cg-stat-card"><div class="cg-stat-value">{intFmt(stats?.total_bodies)}</div><div class="cg-stat-label">Cosmic Bodies</div></div>
				<div class="cg-stat-card"><div class="cg-stat-value">{intFmt(stats?.local_group_galaxies)}</div><div class="cg-stat-label">Galaxies</div></div>
				<div class="cg-stat-card"><div class="cg-stat-value">{intFmt(stats?.fixed_stars)}</div><div class="cg-stat-label">Fixed Stars</div></div>
				<div class="cg-stat-card"><div class="cg-stat-value">{intFmt(stats?.pulsars)}</div><div class="cg-stat-label">Pulsars</div></div>
			</div>

			<div class="cg-overview-grid">
				<div class="cg-card">
					<h4>Galactic Center</h4>
					{#if galacticCenter}
						<div class="cg-gc-position">
							<span class="cg-zodiac-symbol">{zodiacSymbol(ecliptic(galacticCenter).zodiac_sign)}</span>
							<span>{txt(ecliptic(galacticCenter).zodiac_sign)} {num(ecliptic(galacticCenter).degree_in_sign, 1)}°</span>
						</div>
						<p><strong>Distance:</strong> {intFmt(galacticCenter.distance_ly)} light years</p>
						<p><strong>Mass:</strong> ~4 million solar masses</p>
						<p><strong>Frequency:</strong> {num(galacticCenter.frequency_mapping, 3)} Hz</p>
					{:else}
						<p class="muted">—</p>
					{/if}
				</div>

				<div class="cg-card">
					<h4>Royal Stars (Watchers)</h4>
					{#if royalStars.length > 0}
						<div class="cg-royal-list">
							{#each royalStars as star}
								<div class="cg-royal-row">
									<span class="cg-star-name">{shortName(star.name)}</span>
									<span class="cg-star-watcher">{prop(star, 'watcher') ? `Watcher of ${prop(star, 'watcher')}` : ''}</span>
									<span class="cg-star-position">{zodiacSymbol(ecliptic(star).zodiac_sign)} {num(ecliptic(star).degree_in_sign, 1)}°</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="muted">—</p>
					{/if}
				</div>

				<div class="cg-card">
					<h4>Earth's Galactic Position</h4>
					{#if earthPosition}
						<p><strong>Distance from Centre:</strong> {intFmt(earthPosition.distance_from_center_ly)} ly</p>
						<p><strong>Spiral Arm:</strong> {txt(earthPosition.spiral_arm)}</p>
						<p><strong>Orbital Velocity:</strong> {txt(earthPosition.velocity_around_center_kms)} km/s</p>
						<p><strong>Orbital Period:</strong> {txt(earthPosition.orbital_period_my)} million years</p>
						<p><strong>Supercluster:</strong> {txt(earthPosition.position_in_supercluster)}</p>
						<p><strong>Moving Toward:</strong> {txt(earthPosition.movement_toward)}</p>
					{:else}
						<p class="muted">—</p>
					{/if}
				</div>

				<div class="cg-card">
					<h4>Cosmic Metronomes</h4>
					{#if pulsars.length > 0}
						<div class="cg-pulsar-quick">
							{#each pulsars.slice(0, 3) as p}
								<div class="cg-pulsar-row">
									<span class="cg-pulsar-name">{shortName(p.name)}</span>
									<span class="cg-pulsar-freq">{num(p.frequency_hz, 3)} Hz</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="muted">—</p>
					{/if}
				</div>
			</div>
		</div>
	{:else if currentView === 'galactic'}
		<div class="cg-view">
			<div class="cg-galactic-map">
				<div class="cg-galactic-diagram" aria-hidden="true">
					<div class="cg-galaxy-spiral">
						<div class="cg-galaxy-center" title="Galactic Center">◉</div>
						<div class="cg-earth-marker" title="Earth/Sun">☉</div>
					</div>
				</div>
				<div class="cg-overview-grid">
					<div class="cg-card">
						<h4>Galactic Center (Sgr A*)</h4>
						{#if galacticCenter}
							<p><strong>Type:</strong> Supermassive Black Hole</p>
							<p><strong>Ecliptic Position:</strong> {txt(ecliptic(galacticCenter).zodiac_sign)} {num(ecliptic(galacticCenter).degree_in_sign, 1)}°</p>
							<p><strong>Distance:</strong> {intFmt(galacticCenter.distance_ly)} ly</p>
							<p><strong>CCW Frequency:</strong> {num(galacticCenter.frequency_mapping, 3)} Hz</p>
							{#if typeof galacticCenter.description === 'string'}
								<p class="muted">{galacticCenter.description}</p>
							{/if}
						{:else}
							<p class="muted">Loading…</p>
						{/if}
					</div>
					<div class="cg-card">
						<h4>Our Position</h4>
						{#if earthPosition}
							<p><strong>Location:</strong> {txt(earthPosition.spiral_arm)}</p>
							<p><strong>Environment:</strong> {txt(earthPosition.local_environment)}</p>
							<p><strong>Distance from Centre:</strong> {intFmt(earthPosition.distance_from_center_ly)} ly</p>
							<p><strong>Orbital Speed:</strong> {txt(earthPosition.velocity_around_center_kms)} km/s</p>
							<p><strong>Galactic Year:</strong> {txt(earthPosition.orbital_period_my)} million years</p>
						{:else}
							<p class="muted">Loading…</p>
						{/if}
					</div>
					{#if galacticFeatures}
						<div class="cg-card cg-span-2">
							<h4>Galactic Features</h4>
							<div class="cg-kv-list">
								{#each Object.entries(galacticFeatures).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [k, v]}
									<div class="cg-kv-row"><span>{k.replace(/_/g, ' ')}</span><strong>{typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v)}</strong></div>
								{/each}
							</div>
						</div>
					{/if}
				</div>
			</div>
		</div>
	{:else if currentView === 'galaxies'}
		<div class="cg-view">
			<h4 class="view-heading">Local Group Galaxies</h4>
			{#if galaxies.length === 0}
				<p class="muted">No galaxy data available.</p>
			{:else}
				<div class="cg-grid">
					{#each galaxies as g}
						<div class="cg-card">
							<h4>{shortName(g.name)}</h4>
							<p><strong>Distance:</strong> {intFmt(g.distance_ly)} ly</p>
							{#if g.magnitude != null}
								<p><strong>Magnitude:</strong> {txt(g.magnitude)}</p>
							{/if}
							<p><strong>Ecliptic:</strong> {txt(ecliptic(g).zodiac_sign)} {num(ecliptic(g).degree_in_sign, 1)}°</p>
							{#if prop(g, 'diameter_ly') != null}
								<p><strong>Diameter:</strong> {intFmt(prop(g, 'diameter_ly'))} ly</p>
							{/if}
							{#if prop(g, 'approach_velocity_kms') != null}
								<p><strong>Approaching at:</strong> {txt(prop(g, 'approach_velocity_kms'))} km/s</p>
							{/if}
							{#if typeof g.description === 'string'}
								<p class="muted">{g.description}</p>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else if currentView === 'clusters'}
		<div class="cg-view">
			<h4 class="view-heading">Star Clusters</h4>
			{#if clusters.length === 0}
				<p class="muted">No cluster data available.</p>
			{:else}
				<div class="cg-grid">
					{#each clusters as c}
						<div class="cg-card">
							<h4>{shortName(c.name)}</h4>
							<p><strong>Distance:</strong> {intFmt(c.distance_ly)} ly</p>
							<p><strong>Position:</strong> {txt(ecliptic(c).zodiac_sign)} {num(ecliptic(c).degree_in_sign, 1)}°</p>
							{#if prop(c, 'age_my') != null}
								<p><strong>Age:</strong> {txt(prop(c, 'age_my'))} million years</p>
							{/if}
							<p><strong>Frequency:</strong> {num(c.frequency_mapping, 3)} Hz</p>
							{#if typeof c.description === 'string'}
								<p class="muted">{c.description}</p>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
			{#if pleiadesStars.length > 0}
				<div class="cg-card cg-pleiades">
					<h4>The Seven Sisters (Pleiades)</h4>
					<div class="cg-pleiades-grid">
						{#each pleiadesStars as s}
							<div class="cg-pleiad">
								<span class="cg-star-name">{shortName(s.name)}</span>
								<span class="cg-pleiad-mag">mag {txt(s.magnitude)}</span>
								<span class="cg-pleiad-freq">{num(s.frequency_mapping, 3)} Hz</span>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{:else if currentView === 'stars'}
		<div class="cg-view">
			<h4 class="view-heading">Royal Stars (The Four Watchers)</h4>
			{#if royalStars.length === 0}
				<p class="muted">No royal star data available.</p>
			{:else}
				<div class="cg-grid">
					{#each royalStars as star}
						<div class="cg-card cg-royal">
							<div class="cg-star-header">
								<span class="cg-star-name">{shortName(star.name)}</span>
								<span class="cg-zodiac-symbol">{zodiacSymbol(ecliptic(star).zodiac_sign)}</span>
							</div>
							<p><strong>Position:</strong> {txt(ecliptic(star).zodiac_sign)} {num(ecliptic(star).degree_in_sign, 1)}°</p>
							<p><strong>Watcher:</strong> {txt(prop(star, 'watcher'))}</p>
							<p><strong>Archangel:</strong> {txt(prop(star, 'archangel'))}</p>
							<p><strong>Distance:</strong> {txt(star.distance_ly)} ly</p>
							<p><strong>Magnitude:</strong> {txt(star.magnitude)}</p>
							<p><strong>Frequency:</strong> {num(star.frequency_mapping, 3)} Hz</p>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else if currentView === 'pulsars'}
		<div class="cg-view">
			<h4 class="view-heading">Pulsars — Cosmic Timing</h4>
			{#if pulsars.length === 0}
				<p class="muted">No pulsar data available.</p>
			{:else}
				<div class="cg-grid">
					{#each pulsars as p}
						<div class="cg-card">
							<h4>{txt(p.name)}</h4>
							<div class="cg-pulsar-timing">
								<div class="cg-timing-item">
									<span class="cg-timing-value">{num(p.period_ms, 3)}</span>
									<span class="cg-timing-label">ms period</span>
								</div>
								<div class="cg-timing-item">
									<span class="cg-timing-value">{num(p.frequency_hz, 3)}</span>
									<span class="cg-timing-label">Hz</span>
								</div>
							</div>
							{#if p.age_years != null}
								<p><strong>Age:</strong> {intFmt(p.age_years)} years</p>
							{/if}
							{#if Array.isArray(p.harmonics) && p.harmonics.length > 0}
								<div class="cg-harmonics">
									<strong>Harmonics:</strong>
									{#each (p.harmonics as number[]).slice(0, 4) as h}
										<span class="cg-harmonic">{num(h, 2)} Hz</span>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
			<p class="muted cg-note">Pulsar frequencies mapped to brainwave bands for CCW entrainment protocols.</p>
		</div>
	{:else if currentView === 'frequencies'}
		<div class="cg-view">
			<h4 class="view-heading">CCW Frequency Mappings</h4>
			{#if freqBands.length === 0}
				<p class="muted">No frequency data available.</p>
			{:else}
				<div class="cg-freq-list">
					{#each freqBands as [band, mappings]}
						<div class="cg-freq-band" style:border-left="4px solid {BAND_COLOURS[band] ?? '#999'}">
							<div class="cg-freq-band-header">
								<h4>{BAND_LABELS[band] ?? band}</h4>
								<span class="cg-freq-count">{Object.keys(mappings).length} cosmic bodies</span>
							</div>
							<div class="cg-freq-items">
								{#each Object.entries(mappings).slice(0, 10) as [name, freq]}
									<div class="cg-freq-item">
										<span class="cg-freq-name">{name.replace(/_/g, ' ')}</span>
										<span class="cg-freq-value">{num(freq, 3)} Hz</span>
									</div>
								{/each}
								{#if Object.keys(mappings).length > 10}
									<div class="cg-freq-more">+{Object.keys(mappings).length - 10} more</div>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>

<style>
	.cg-panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--bg-secondary) 92%, transparent);
	}
	.cg-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.cg-title { display: flex; align-items: center; gap: 0.5rem; }
	.cg-title h3 { margin: 0; font-size: 1rem; font-weight: 600; }
	.cg-icon { color: var(--accent-cyan); font-size: 1.15rem; }
	.cg-tabs { display: flex; gap: 0.25rem; flex-wrap: wrap; }
	.cg-tab {
		padding: 0.35rem 0.65rem;
		font-size: 0.78rem;
		border: 1px solid var(--border);
		background: var(--bg-primary);
		color: var(--text-secondary);
		border-radius: var(--radius-md);
		cursor: pointer;
		transition: all 0.15s;
	}
	.cg-tab:hover { color: var(--text-primary); }
	.cg-tab.active { background: var(--accent-cyan); color: var(--bg-primary); border-color: var(--accent-cyan); }
	.cg-refresh {
		padding: 0.35rem 0.55rem;
		border: 1px solid var(--border);
		background: var(--bg-primary);
		color: var(--text-secondary);
		border-radius: var(--radius-md);
		cursor: pointer;
		font-size: 1rem;
	}
	.cg-refresh:hover { color: var(--accent-cyan); }

	.cg-loading { font-size: 0.85rem; color: var(--text-muted); padding: 0.5rem 0; font-style: italic; }
	.cg-error {
		font-size: 0.85rem;
		color: var(--accent-red, #ef4444);
		padding: 0.5rem 0.75rem;
		background: rgba(239, 68, 68, 0.08);
		border-radius: var(--radius-md);
	}

	.cg-view { display: flex; flex-direction: column; gap: 1rem; }
	.view-heading { margin: 0 0 0.25rem; font-size: 0.9rem; font-weight: 600; color: var(--text-secondary); }

	.cg-stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 0.6rem;
	}
	.cg-stat-card {
		padding: 0.85rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		text-align: center;
	}
	.cg-stat-value {
		font-size: 1.45rem;
		font-weight: 700;
		color: var(--accent-cyan);
		font-variant-numeric: tabular-nums;
	}
	.cg-stat-label {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
		margin-top: 0.25rem;
	}

	.cg-overview-grid,
	.cg-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 0.75rem;
	}
	.cg-card {
		padding: 0.85rem 1rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.cg-card h4 {
		margin: 0 0 0.4rem;
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--accent-cyan);
	}
	.cg-card p { margin: 0; font-size: 0.82rem; color: var(--text-secondary); }
	.cg-card p strong { color: var(--text-primary); }
	.cg-card .muted { color: var(--text-muted); font-style: italic; }
	.cg-span-2 { grid-column: span 2; }

	.cg-gc-position { display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.35rem; }
	.cg-zodiac-symbol { font-size: 1.2rem; color: var(--accent-cyan); }

	.cg-royal-list, .cg-pulsar-quick { display: flex; flex-direction: column; gap: 0.3rem; }
	.cg-royal-row, .cg-pulsar-row {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 0.4rem;
		align-items: baseline;
		font-size: 0.78rem;
	}
	.cg-star-name, .cg-pulsar-name { font-weight: 600; color: var(--text-primary); }
	.cg-star-watcher { color: var(--text-muted); font-style: italic; font-size: 0.72rem; }
	.cg-star-position, .cg-pulsar-freq { color: var(--accent-cyan); font-family: monospace; }

	.cg-galactic-map { display: flex; flex-direction: column; gap: 1rem; }
	.cg-galactic-diagram { display: flex; justify-content: center; padding: 1.5rem 0; }
	.cg-galaxy-spiral {
		position: relative;
		width: 220px;
		height: 220px;
		border-radius: 50%;
		background:
			radial-gradient(circle at 50% 50%, rgba(0, 212, 255, 0.18) 0%, rgba(0, 212, 255, 0.02) 40%, transparent 70%),
			conic-gradient(from 0deg, rgba(155, 89, 182, 0.35), rgba(0, 212, 255, 0.2), rgba(155, 89, 182, 0.35));
		border: 1px solid rgba(0, 212, 255, 0.3);
	}
	.cg-galaxy-center {
		position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
		font-size: 1.8rem; color: var(--accent-cyan);
	}
	.cg-earth-marker {
		position: absolute; top: 32%; right: 16%;
		font-size: 1.4rem; color: #f1c40f;
	}

	.cg-kv-list { display: flex; flex-direction: column; gap: 0.3rem; }
	.cg-kv-row {
		display: flex; justify-content: space-between; gap: 0.75rem;
		font-size: 0.78rem; text-transform: capitalize;
	}
	.cg-kv-row span { color: var(--text-muted); }
	.cg-kv-row strong { color: var(--text-primary); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; }

	.cg-pleiades { margin-top: 0.5rem; grid-column: 1 / -1; }
	.cg-pleiades-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 0.4rem;
	}
	.cg-pleiad {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 0.4rem;
		padding: 0.4rem 0.6rem;
		background: color-mix(in srgb, var(--bg-secondary) 70%, transparent);
		border-radius: var(--radius-md);
		font-size: 0.78rem;
	}
	.cg-pleiad-mag { color: var(--text-muted); font-family: monospace; }
	.cg-pleiad-freq { color: var(--accent-cyan); font-family: monospace; }

	.cg-royal { border-left: 3px solid #f1c40f; }
	.cg-star-header {
		display: flex; justify-content: space-between; align-items: center;
		margin-bottom: 0.3rem;
	}
	.cg-star-header .cg-star-name { font-size: 0.95rem; }
	.cg-star-header .cg-zodiac-symbol { font-size: 1.5rem; }

	.cg-pulsar-timing {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
		margin: 0.4rem 0;
	}
	.cg-timing-item {
		text-align: center;
		padding: 0.5rem;
		background: color-mix(in srgb, var(--bg-secondary) 80%, transparent);
		border-radius: var(--radius-md);
	}
	.cg-timing-value {
		display: block;
		font-size: 1.05rem; font-weight: 700;
		color: var(--accent-cyan);
		font-variant-numeric: tabular-nums;
	}
	.cg-timing-label {
		font-size: 0.68rem; color: var(--text-muted);
		text-transform: uppercase; letter-spacing: 0.06em;
	}
	.cg-harmonics { font-size: 0.78rem; color: var(--text-secondary); }
	.cg-harmonic {
		display: inline-block; margin: 0.15rem 0.2rem 0 0;
		padding: 0.15rem 0.4rem;
		background: color-mix(in srgb, var(--accent-cyan) 18%, transparent);
		border-radius: 999px;
		font-family: monospace;
		font-size: 0.72rem;
	}
	.cg-note { font-size: 0.78rem; font-style: italic; margin-top: 0.5rem; }

	.cg-freq-list { display: flex; flex-direction: column; gap: 0.6rem; }
	.cg-freq-band {
		padding: 0.75rem 1rem;
		background: var(--bg-primary);
		border-radius: var(--radius-md);
	}
	.cg-freq-band-header {
		display: flex; justify-content: space-between; align-items: baseline;
		margin-bottom: 0.4rem;
	}
	.cg-freq-band-header h4 { margin: 0; font-size: 0.9rem; color: var(--text-primary); }
	.cg-freq-count { font-size: 0.72rem; color: var(--text-muted); }
	.cg-freq-items {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
		gap: 0.3rem;
	}
	.cg-freq-item {
		display: flex; justify-content: space-between;
		padding: 0.3rem 0.5rem;
		font-size: 0.78rem;
		background: color-mix(in srgb, var(--bg-secondary) 70%, transparent);
		border-radius: var(--radius-sm, 4px);
	}
	.cg-freq-name { color: var(--text-secondary); text-transform: capitalize; }
	.cg-freq-value { color: var(--accent-cyan); font-family: monospace; }
	.cg-freq-more { font-size: 0.72rem; color: var(--text-muted); padding: 0.2rem 0.5rem; font-style: italic; }

	@media (max-width: 640px) {
		.cg-span-2 { grid-column: auto; }
		.cg-tabs { gap: 0.2rem; }
		.cg-tab { padding: 0.3rem 0.5rem; font-size: 0.72rem; }
	}
</style>
