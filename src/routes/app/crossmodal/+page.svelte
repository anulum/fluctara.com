<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cross-Modal Sync (local runtime + server references)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { crossmodalApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { crossmodal } from '$lib/ccw/runtime/crossmodal/crossmodal-runtime.svelte';
	import type { ModalityKind } from '$lib/ccw/runtime/crossmodal/types';

	let patterns = $state<Record<string, unknown>[]>([]);
	let solfeggio = $state<Record<string, unknown>[]>([]);
	let schumann = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	let masterHz = $state(10);
	let newModalityId = $state('');
	let newModalityKind = $state<ModalityKind>('audio');
	let newModalityFreqHz = $state(10);
	let pulseLog = $state<string[]>([]);

	let unsubscribePulse: (() => void) | null = null;

	onMount(async () => {
		await Promise.allSettled([
			crossmodalApi.patterns().then((r) => {
				const d = r as unknown as Record<string, unknown>;
				patterns = (d.patterns ?? r) as Record<string, unknown>[];
			}),
			crossmodalApi.solfeggio().then((r) => {
				const d = r as unknown as Record<string, unknown>;
				solfeggio = (d.frequencies ?? r) as Record<string, unknown>[];
			}),
			crossmodalApi.schumann().then((r) => {
				const d = r as unknown as Record<string, unknown>;
				schumann = (d.frequencies ?? r) as Record<string, unknown>[];
			})
		]);
		loading = false;
	});

	onDestroy(() => {
		unsubscribePulse?.();
		crossmodal.stop();
	});

	function startClock() {
		crossmodal.start(masterHz);
		unsubscribePulse?.();
		unsubscribePulse = crossmodal.onPulse((event) => {
			const line = `${new Date(performance.timeOrigin + event.atMs)
				.toISOString()
				.slice(11, 19)} ${event.kind}:${event.modalityId} #${event.cycleIndex}`;
			pulseLog = [line, ...pulseLog].slice(0, 8);
		});
		addToast(`Master clock running at ${masterHz} Hz`, 'success');
	}

	function stopClock() {
		unsubscribePulse?.();
		unsubscribePulse = null;
		crossmodal.stop();
		pulseLog = [];
		addToast('Master clock stopped', 'info');
	}

	function updateMasterFreq() {
		crossmodal.setMasterFrequency(masterHz);
	}

	function addModality() {
		if (!newModalityId.trim()) {
			addToast('Enter a modality id', 'error');
			return;
		}
		if (!crossmodal.running) {
			addToast('Start the master clock first', 'error');
			return;
		}
		crossmodal.register({
			id: newModalityId.trim(),
			kind: newModalityKind,
			frequencyHz: newModalityFreqHz
		});
		addToast(`Registered ${newModalityId}`, 'success');
		newModalityId = '';
	}

	function removeModality(id: string) {
		crossmodal.unregister(id);
	}

	function qualityBadge(): 'success' | 'info' | 'warning' | 'default' {
		switch (crossmodal.quality) {
			case 'locked':
				return 'success';
			case 'searching':
				return 'info';
			case 'drift':
				return 'warning';
			default:
				return 'default';
		}
	}

	function formatRad(value: number | null | undefined): string {
		if (value == null || !Number.isFinite(value)) return '—';
		return value.toFixed(3);
	}
</script>

<svelte:head><title>Cross-Modal Sync — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<h2>Cross-Modal Sync</h2>
		<p class="subtitle">
			Phase-locked audio / visual / haptic entrainment — driven by a local master clock so sync
			keeps running even when the server is unreachable.
		</p>
		<div class="launcher-strip">
			<a href="/app/player"><Button variant="secondary" size="sm">Player</Button></a>
			<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
			<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
			<a href="/app/cgp"><Button variant="ghost" size="sm">CGP</Button></a>
			<a href="/app/cymatics"><Button variant="ghost" size="sm">Cymatics</Button></a>
			<a href="/app/av-studio"><Button variant="secondary" size="sm">AV Studio</Button></a>
			<a href="/app/xr"><Button variant="ghost" size="sm">WebXR</Button></a>
			<a href="/app/vibrana"><Button variant="ghost" size="sm">VIBRANA</Button></a>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<Card>
				<div class="control-panel">
					<div class="panel-head">
						<div>
							<h3>Master oscillator</h3>
							<p class="muted">Shared phase clock that every modality locks on to.</p>
						</div>
						<Badge variant={qualityBadge()}>{crossmodal.quality}</Badge>
					</div>
					<div class="master-row">
						<label class="field">
							<span class="label">Frequency (Hz)</span>
							<input
								type="number"
								min="0.1"
								max="60"
								step="0.01"
								bind:value={masterHz}
							/>
						</label>
						<div class="btn-row">
							{#if crossmodal.running}
								<Button variant="secondary" size="sm" onclick={updateMasterFreq}>
									{#snippet children()}Retune{/snippet}
								</Button>
								<Button variant="danger" size="sm" onclick={stopClock}>
									{#snippet children()}Stop{/snippet}
								</Button>
							{:else}
								<Button variant="primary" size="sm" onclick={startClock}>
									{#snippet children()}Start{/snippet}
								</Button>
							{/if}
						</div>
					</div>
					{#if crossmodal.master}
						<div class="state-row">
							<span class="state-val">Master Hz: {crossmodal.master.frequencyHz.toFixed(2)}</span>
							<span class="state-val">Phase: {formatRad(crossmodal.masterPhase)}</span>
							<span class="state-val">Modalities: {crossmodal.modalities.length}</span>
						</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="modality-panel">
					<h3>Register modality</h3>
					<div class="register-row">
						<label class="field">
							<span class="label">Id</span>
							<input type="text" bind:value={newModalityId} placeholder="audio_alpha" />
						</label>
						<label class="field">
							<span class="label">Kind</span>
							<select bind:value={newModalityKind}>
								<option value="audio">audio</option>
								<option value="visual">visual</option>
								<option value="haptic">haptic</option>
								<option value="custom">custom</option>
							</select>
						</label>
						<label class="field">
							<span class="label">Frequency (Hz)</span>
							<input
								type="number"
								min="0.1"
								max="60"
								step="0.01"
								bind:value={newModalityFreqHz}
							/>
						</label>
						<Button
							variant="primary"
							size="sm"
							onclick={addModality}
							disabled={!crossmodal.running}
						>
							{#snippet children()}Register{/snippet}
						</Button>
					</div>

					<h3>Registered modalities ({crossmodal.modalities.length})</h3>
					{#if crossmodal.modalities.length === 0}
						<p class="empty">No modalities yet. Register one to start tracking phase delta.</p>
					{:else}
						<div class="modality-list">
							{#each crossmodal.modalities as modality}
								{@const report = crossmodal.reports.find((r) => r.modalityId === modality.id)}
								<div class="modality-card">
									<div class="mod-head">
										<div>
											<strong>{modality.id}</strong>
											<span class="meta">{modality.kind} · {modality.frequencyHz.toFixed(2)} Hz</span>
										</div>
										<Button
											variant="ghost"
											size="sm"
											onclick={() => removeModality(modality.id)}
										>
											{#snippet children()}Remove{/snippet}
										</Button>
									</div>
									<div class="mod-metrics">
										<span>phase Δ {formatRad(report?.phaseDeltaRad)}</span>
										<span>pulses {modality.pulseCount}</span>
										<span>last pulse
											{modality.lastPulseAt != null
												? `${Math.round((performance.now() - modality.lastPulseAt))} ms ago`
												: '—'}</span>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>

			{#if pulseLog.length > 0}
				<Card>
					<div class="pulse-log">
						<h3>Recent pulses</h3>
						<pre>{pulseLog.join('\n')}</pre>
					</div>
				</Card>
			{/if}

			<div class="grid-2">
				<section>
					<h3>Server patterns ({patterns.length})</h3>
					{#each patterns as pat}
						<Card>
							<div class="freq-card">
								<strong>{pat.name ?? pat.id ?? '—'}</strong>
								<span class="meta">
									{pat.base_freq ? `${pat.base_freq} Hz` : ''}
									{pat.sync_mode ?? ''}
								</span>
							</div>
						</Card>
					{/each}
					{#if patterns.length === 0}
						<p class="empty">No server patterns loaded.</p>
					{/if}
				</section>
				<section>
					<h3>Frequency References</h3>
					{#if solfeggio.length > 0}
						<h4>Solfeggio</h4>
						<div class="freq-list">
							{#each solfeggio as f}
								<span class="freq-chip">
									{f.name ?? f.note ?? ''}: {f.frequency ?? f.hz ?? ''} Hz
								</span>
							{/each}
						</div>
					{/if}
					{#if schumann.length > 0}
						<h4>Schumann Resonances</h4>
						<div class="freq-list">
							{#each schumann as f}
								<span class="freq-chip">
									{f.harmonic ?? f.name ?? ''}: {f.frequency ?? f.hz ?? ''} Hz
								</span>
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
	h3 { font-size: 1rem; font-weight: 600; margin: 0.75rem 0 0.5rem; }
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	.control-panel, .modality-panel, .pulse-log { padding: 1.25rem; }
	.panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 0.8rem; }
	.muted { margin: 0; color: var(--text-secondary); }
	.master-row, .register-row { display: flex; gap: 0.75rem; align-items: flex-end; flex-wrap: wrap; }
	.btn-row { display: flex; gap: 0.5rem; }
	.state-row { display: flex; flex-wrap: wrap; gap: 0.75rem; font-size: 0.8125rem; margin-top: 0.75rem; }
	.state-val { font-family: monospace; color: var(--text-secondary); }
	.field { display: flex; flex-direction: column; gap: 0.3rem; }
	.label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
	.field input, .field select {
		padding: 0.5rem 0.7rem;
		background: var(--bg-secondary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: inherit;
	}
	.modality-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.5rem; }
	.modality-card {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
	.mod-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
	.mod-head .meta { display: block; font-size: 0.8rem; color: var(--text-muted); margin-top: 0.2rem; }
	.mod-metrics {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		margin-top: 0.4rem;
		font-size: 0.8125rem;
		color: var(--text-secondary);
		font-family: monospace;
	}
	.pulse-log pre {
		background: var(--bg-primary);
		padding: 0.75rem;
		border-radius: var(--radius-md);
		margin: 0.5rem 0 0;
		font-size: 0.8rem;
		overflow-x: auto;
	}
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.freq-card { padding: 0.75rem; }
	.freq-card strong { font-size: 0.875rem; display: block; }
	.freq-list { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.freq-chip {
		font-size: 0.75rem;
		padding: 0.25rem 0.5rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-family: monospace;
	}
	.meta { font-size: 0.8125rem; color: var(--text-secondary); }
	.empty { color: var(--text-muted); font-size: 0.875rem; padding: 0.5rem 0; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
