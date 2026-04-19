<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Realtime Ephemeris Panel
  Wires /api/v1/cgp/realtime/{positions,lunar,aspects,complete}
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { cgpApi } from '$lib/api/endpoints';

	type AnyRec = Record<string, unknown>;

	const ZODIAC_SYMBOLS: Record<string, string> = {
		aries: '\u2648', taurus: '\u2649', gemini: '\u264A', cancer: '\u264B',
		leo: '\u264C', virgo: '\u264D', libra: '\u264E', scorpio: '\u264F',
		sagittarius: '\u2650', capricorn: '\u2651', aquarius: '\u2652', pisces: '\u2653'
	};

	const PHASE_SYMBOL: Record<string, string> = {
		new_moon: '🌑',
		waxing_crescent: '🌒',
		first_quarter: '🌓',
		waxing_gibbous: '🌔',
		full_moon: '🌕',
		waning_gibbous: '🌖',
		last_quarter: '🌗',
		waning_crescent: '🌘'
	};

	let status = $state<AnyRec | null>(null);
	let positions = $state<AnyRec>({});
	let lunar = $state<AnyRec | null>(null);
	let aspects = $state<AnyRec[]>([]);
	let timestamp = $state<string>('');
	let error = $state<string | null>(null);
	let loading = $state(true);
	let includeMinor = $state(true);
	let refreshInterval: ReturnType<typeof setInterval> | null = null;

	function zodiacGlyph(sign: unknown): string {
		if (typeof sign !== 'string') return '';
		return ZODIAC_SYMBOLS[sign.toLowerCase()] ?? sign;
	}

	function pretty(sign: unknown): string {
		return typeof sign === 'string' && sign.length > 0
			? sign.charAt(0).toUpperCase() + sign.slice(1)
			: '—';
	}

	function num(val: unknown, digits = 2): string {
		return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : '—';
	}

	async function refresh() {
		try {
			const payload = (await cgpApi.realtimeComplete()) as AnyRec;
			if (payload && typeof payload === 'object') {
				positions = (payload.positions as AnyRec) ?? {};
				lunar = (payload.lunar as AnyRec) ?? null;
				aspects = Array.isArray(payload.current_aspects)
					? (payload.current_aspects as AnyRec[])
					: [];
				timestamp = typeof payload.timestamp === 'string' ? payload.timestamp : '';
				error = null;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to load realtime ephemeris';
		} finally {
			loading = false;
		}
	}

	async function refreshAspectsOnly() {
		try {
			const payload = (await cgpApi.realtimeAspects(includeMinor)) as AnyRec;
			aspects = Array.isArray(payload.current_aspects)
				? (payload.current_aspects as AnyRec[])
				: [];
		} catch {
			/* keep last data */
		}
	}

	onMount(async () => {
		try {
			status = (await cgpApi.realtimeStatus()) as AnyRec;
		} catch {
			status = null;
		}
		await refresh();
		refreshInterval = setInterval(refresh, 60_000);
	});

	onDestroy(() => {
		if (refreshInterval) clearInterval(refreshInterval);
	});

	function toggleMinor() {
		includeMinor = !includeMinor;
		void refreshAspectsOnly();
	}

	let planetEntries = $derived<Array<[string, AnyRec]>>(
		Object.entries(positions).filter(([, v]) => v && typeof v === 'object') as Array<[string, AnyRec]>
	);

	let harmonious = $derived.by<number>(() => {
		const set = new Set(['trine', 'sextile']);
		return aspects.filter((a) => typeof a.aspect_type === 'string' && set.has(a.aspect_type as string)).length;
	});
	let tense = $derived.by<number>(() => {
		const set = new Set(['square', 'opposition']);
		return aspects.filter((a) => typeof a.aspect_type === 'string' && set.has(a.aspect_type as string)).length;
	});
	let neutral = $derived.by<number>(() => aspects.length - harmonious - tense);
</script>

<section class="eph-panel">
	<header class="eph-header">
		<div>
			<h3>Realtime Ephemeris</h3>
			{#if status}
				<p class="muted">
					{status.method === 'skyfield' ? 'Skyfield high-precision' : 'Native low-precision'}
					· last update {timestamp.slice(0, 19).replace('T', ' ')} UTC
				</p>
			{/if}
		</div>
		<button class="eph-refresh" onclick={refresh} aria-label="Refresh ephemeris">↻</button>
	</header>

	{#if loading}
		<p class="muted">Loading live planetary data…</p>
	{:else if error}
		<p class="error">{error}</p>
	{:else}
		<div class="eph-grid">
			<div class="eph-card">
				<h4>Lunar</h4>
				{#if lunar}
					<div class="eph-lunar">
						<span class="eph-phase-icon">{PHASE_SYMBOL[lunar.phase_name as string] ?? '🌑'}</span>
						<div class="eph-lunar-text">
							<strong>{(lunar.phase_name as string ?? '').replace('_', ' ')}</strong>
							<span>{num(lunar.phase_angle_deg, 1)}° · {num((lunar.illumination as number ?? 0) * 100, 0)}% illuminated</span>
						</div>
					</div>
				{:else}
					<p class="muted">—</p>
				{/if}
			</div>

			<div class="eph-card eph-span-2">
				<div class="eph-card-head">
					<h4>Active Aspects ({aspects.length})</h4>
					<label class="toggle">
						<input type="checkbox" checked={includeMinor} onchange={toggleMinor} />
						<span>Include minor (quincunx, semisextile)</span>
					</label>
				</div>
				<div class="eph-aspect-summary">
					<span class="sev harm">{harmonious} harmonious</span>
					<span class="sev tense">{tense} tense</span>
					<span class="sev neutral">{neutral} neutral</span>
				</div>
				<div class="eph-aspect-list">
					{#each aspects as a}
						<div class="eph-aspect-row">
							<span class="eph-planet">{pretty(a.planet1)}</span>
							<span class="eph-aspect-type"
								class:harm={a.aspect_type === 'trine' || a.aspect_type === 'sextile'}
								class:tense={a.aspect_type === 'square' || a.aspect_type === 'opposition'}
							>{pretty(a.aspect_type)}</span>
							<span class="eph-planet">{pretty(a.planet2)}</span>
							<span class="eph-aspect-meta">{num(a.orb, 2)}° · str {num(((a.strength as number) ?? 0) * 100, 0)}%</span>
							<span class="eph-aspect-applying">{a.applying ? 'applying' : 'separating'}</span>
						</div>
					{/each}
					{#if aspects.length === 0}
						<p class="muted">No active aspects within orb.</p>
					{/if}
				</div>
			</div>
		</div>

		<div class="eph-positions">
			<h4>Planetary Positions</h4>
			<div class="eph-position-grid">
				{#each planetEntries as [planet, pos]}
					<div class="eph-pos-card">
						<div class="eph-pos-head">
							<span class="eph-planet-name">{pretty(planet)}</span>
							<span class="eph-zodiac" title={pretty(pos.sign)}>{zodiacGlyph(pos.sign)}</span>
						</div>
						<div class="eph-pos-deg">{num(pos.degree_in_sign, 2)}° {pretty(pos.sign)}</div>
						<div class="eph-pos-meta">
							<span>{num(pos.longitude, 2)}° ecliptic</span>
							{#if pos.retrograde}<span class="eph-retro">℞ retrograde</span>{/if}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/if}
</section>

<style>
	.eph-panel {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--bg-secondary) 92%, transparent);
	}
	.eph-header {
		display: flex; justify-content: space-between; align-items: flex-start;
		gap: 0.5rem;
	}
	.eph-header h3 { margin: 0; font-size: 1rem; font-weight: 600; }
	.eph-header p.muted { margin: 0.2rem 0 0; font-size: 0.72rem; color: var(--text-muted); }
	.eph-refresh {
		padding: 0.35rem 0.55rem;
		border: 1px solid var(--border);
		background: var(--bg-primary);
		color: var(--text-secondary);
		border-radius: var(--radius-md);
		cursor: pointer;
		font-size: 1rem;
	}
	.eph-refresh:hover { color: var(--accent-cyan); }

	.eph-grid {
		display: grid;
		grid-template-columns: 1fr 2fr;
		gap: 0.75rem;
	}
	.eph-card {
		padding: 0.85rem 1rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
	.eph-card h4 {
		margin: 0 0 0.4rem;
		font-size: 0.9rem; font-weight: 600;
		color: var(--accent-cyan);
	}
	.eph-span-2 { grid-column: span 1; }

	.eph-lunar { display: flex; align-items: center; gap: 0.8rem; }
	.eph-phase-icon { font-size: 2.2rem; }
	.eph-lunar-text { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.85rem; }
	.eph-lunar-text strong { text-transform: capitalize; color: var(--text-primary); }
	.eph-lunar-text span { color: var(--text-muted); font-size: 0.78rem; }

	.eph-card-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; }
	.eph-card-head h4 { margin: 0; }
	.toggle { display: flex; align-items: center; gap: 0.35rem; font-size: 0.75rem; color: var(--text-secondary); cursor: pointer; }

	.eph-aspect-summary { display: flex; gap: 0.4rem; margin-bottom: 0.4rem; }
	.sev {
		padding: 0.15rem 0.55rem;
		font-size: 0.7rem;
		border-radius: 999px;
		font-weight: 600;
	}
	.sev.harm { background: color-mix(in srgb, #2ecc71 22%, transparent); color: #2ecc71; }
	.sev.tense { background: color-mix(in srgb, #e74c3c 22%, transparent); color: #e74c3c; }
	.sev.neutral { background: color-mix(in srgb, var(--text-muted) 22%, transparent); color: var(--text-muted); }

	.eph-aspect-list { display: flex; flex-direction: column; gap: 0.25rem; max-height: 280px; overflow-y: auto; }
	.eph-aspect-row {
		display: grid;
		grid-template-columns: 1fr auto 1fr auto auto;
		gap: 0.5rem;
		padding: 0.3rem 0.5rem;
		font-size: 0.78rem;
		background: color-mix(in srgb, var(--bg-secondary) 60%, transparent);
		border-radius: var(--radius-sm, 4px);
		align-items: baseline;
	}
	.eph-planet { color: var(--text-primary); font-weight: 500; }
	.eph-aspect-type { font-family: monospace; font-size: 0.72rem; text-align: center; }
	.eph-aspect-type.harm { color: #2ecc71; }
	.eph-aspect-type.tense { color: #e74c3c; }
	.eph-aspect-meta { color: var(--text-muted); font-size: 0.72rem; font-family: monospace; }
	.eph-aspect-applying { color: var(--accent-cyan); font-size: 0.72rem; font-style: italic; }

	.eph-positions h4 { margin: 0 0 0.5rem; font-size: 0.9rem; font-weight: 600; color: var(--text-secondary); }
	.eph-position-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(155px, 1fr));
		gap: 0.5rem;
	}
	.eph-pos-card {
		padding: 0.6rem 0.75rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
	.eph-pos-head { display: flex; justify-content: space-between; align-items: center; }
	.eph-planet-name { text-transform: capitalize; font-weight: 600; font-size: 0.82rem; }
	.eph-zodiac { font-size: 1.3rem; color: var(--accent-cyan); }
	.eph-pos-deg { font-size: 0.82rem; color: var(--text-primary); text-transform: capitalize; margin: 0.2rem 0; font-variant-numeric: tabular-nums; }
	.eph-pos-meta { display: flex; justify-content: space-between; font-size: 0.7rem; color: var(--text-muted); }
	.eph-retro { color: #e67e22; font-weight: 600; }

	.muted { color: var(--text-muted); font-size: 0.85rem; }
	.error { color: var(--accent-red, #ef4444); font-size: 0.85rem; }

	@media (max-width: 760px) {
		.eph-grid { grid-template-columns: 1fr; }
	}
</style>
