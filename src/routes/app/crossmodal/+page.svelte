<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cross-Modal Sync (register, tick, state, frequency references)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { crossmodalApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let patterns = $state<Record<string, unknown>[]>([]);
	let solfeggio = $state<Record<string, unknown>[]>([]);
	let schumann = $state<Record<string, unknown>[]>([]);
	let syncState = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let ticking = $state(false);

	onMount(async () => {
		await Promise.allSettled([
			crossmodalApi.patterns().then(r => {
				const d = r as unknown as Record<string, unknown>;
				patterns = (d.patterns ?? r) as Record<string, unknown>[];
			}),
			crossmodalApi.solfeggio().then(r => {
				const d = r as unknown as Record<string, unknown>;
				solfeggio = (d.frequencies ?? r) as Record<string, unknown>[];
			}),
			crossmodalApi.schumann().then(r => {
				const d = r as unknown as Record<string, unknown>;
				schumann = (d.frequencies ?? r) as Record<string, unknown>[];
			}),
			crossmodalApi.state().then(r => { syncState = r; }),
		]);
		loading = false;
	});

	async function registerModality() {
		try {
			await crossmodalApi.register({ modality_id: 'audio_binaural', frequency: 10.0 });
			syncState = await crossmodalApi.state();
			addToast('Modality registered', 'success');
		} catch { addToast('Registration failed', 'error'); }
	}

	async function tick() {
		ticking = true;
		try {
			const result = await crossmodalApi.tick({});
			syncState = result;
		} catch { addToast('Tick failed', 'error'); }
		ticking = false;
	}

	async function getMaster() {
		try {
			const m = await crossmodalApi.master();
			syncState = { ...syncState, ...m };
			addToast('Master clock loaded', 'success');
		} catch { addToast('Master unavailable', 'info'); }
	}
</script>

<svelte:head><title>Cross-Modal Sync — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Cross-Modal Sync</h2>
	<p class="subtitle">Phase-locked audio, visual, and haptic entrainment synchronisation</p>
	<div class="launcher-strip">
		<a href="/app/player"><Button variant="secondary" size="sm">Player</Button></a>
		<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
		<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
		<a href="/app/cgp"><Button variant="ghost" size="sm">CGP</Button></a>
		<a href="/app/cymatics"><Button variant="ghost" size="sm">Cymatics</Button></a>
	</div>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		<a href="/app/av-studio"><Button variant="secondary" size="sm">AV Studio</Button></a>
		<a href="/app/xr"><Button variant="ghost" size="sm">WebXR</Button></a>
		<a href="/app/vibrana"><Button variant="ghost" size="sm">VIBRANA</Button></a>
		<a href="/app/ssgf"><Button variant="ghost" size="sm">SSGF</Button></a>
		<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<Card>
			<div class="control-panel">
				<h3>Controls</h3>
				<div class="btn-row">
					<Button variant="primary" size="sm" onclick={registerModality}>Register Modality</Button>
					<Button variant="secondary" size="sm" onclick={tick} loading={ticking}>Tick</Button>
					<Button variant="secondary" size="sm" onclick={getMaster}>Master Clock</Button>
				</div>
				{#if syncState}
					<div class="state-row">
						<Badge variant={syncState.quality === 'excellent' ? 'success' : 'info'}>{String(syncState.quality ?? syncState.sync_mode ?? 'idle')}</Badge>
						<span class="state-val">Phase: {typeof syncState.master_phase === 'number' ? (syncState.master_phase as number).toFixed(3) : '—'}</span>
						<span class="state-val">Freq: {syncState.master_frequency ?? '—'} Hz</span>
					</div>
				{/if}
			</div>
		</Card>

		<div class="grid-2">
			<section>
				<h3>Patterns ({patterns.length})</h3>
				{#each patterns as pat}
					<Card>
						<div class="freq-card">
							<strong>{pat.name ?? pat.id ?? '—'}</strong>
							<span class="meta">{pat.base_freq ? `${pat.base_freq} Hz` : ''} {pat.sync_mode ?? ''}</span>
						</div>
					</Card>
				{/each}
				{#if patterns.length === 0}<p class="empty">No patterns loaded.</p>{/if}
			</section>
			<section>
				<h3>Frequency References</h3>
				{#if solfeggio.length > 0}
					<h4>Solfeggio</h4>
					<div class="freq-list">
						{#each solfeggio as f}
							<span class="freq-chip">{f.name ?? f.note ?? ''}: {f.frequency ?? f.hz ?? ''} Hz</span>
						{/each}
					</div>
				{/if}
				{#if schumann.length > 0}
					<h4>Schumann Resonances</h4>
					<div class="freq-list">
						{#each schumann as f}
							<span class="freq-chip">{f.harmonic ?? f.name ?? ''}: {f.frequency ?? f.hz ?? ''} Hz</span>
						{/each}
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	.control-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.btn-row { display: flex; gap: 0.5rem; margin-bottom: 0.75rem; }
	.state-row { display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; }
	.state-val { font-family: monospace; color: var(--text-secondary); }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.freq-card { padding: 0.75rem; }
	.freq-card strong { font-size: 0.875rem; display: block; }
	.freq-list { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.freq-chip { font-size: 0.75rem; padding: 0.25rem 0.5rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: monospace; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
