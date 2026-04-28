<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Closed-Loop Dashboard (biometric feedback adaptation engine)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { closedLoopApi } from '$lib/api/endpoints';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { attachDevicesLiveStream } from '$lib/ccw/runtime/devices/live-stream.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import {
		simulateRules,
		validateRules
	} from '$lib/ccw/runtime/closed-loop/controller';
	import {
		LIVE_CLOSED_LOOP_DEFAULTS,
		buildClosedLoopTelemetrySnapshot
	} from '$lib/ccw/runtime/closed-loop-audio-bridge/live';
	import type { LintSeverity } from '$lib/ccw/runtime/closed-loop/types';
	import { applyClosedLoopActions } from '$lib/ccw/runtime/closed-loop-audio-bridge/bridge';
	import type {
		AudioActionAdapter,
		AudioActionRecord
	} from '$lib/ccw/runtime/closed-loop-audio-bridge/types';
	import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';
	import { pauseSharedAudioPlayback } from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
	import {
		closedLoopActionLinks,
		closedLoopActionPrimaryHref,
		closedLoopMonitoringPrimaryHref,
		familyLinkVariant,
		monitoringFamilyLinks
	} from '$lib/ccw/core/navigation/families';

	function actionVariant(href: string) {
		return familyLinkVariant(href, closedLoopActionPrimaryHref);
	}

	let status = $state<Record<string, unknown> | null>(null);
	let startResult = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let starting = $state(false);
	let stopping = $state(false);
	let liveSourceEnabled = $state(true);
	let attachedStream = $state(false);

	// Configurable adaptation rules
	let rules = $state([
		{ metric: 'hrv_rmssd', threshold: 30, action: 'increase_frequency' },
		{ metric: 'eeg_alpha', threshold: 0.5, action: 'maintain' },
		{ metric: 'coherence', threshold: 0.6, action: 'deepen' },
	]);

	const SIMULATION_METRICS = ['heart_rate', 'hrv_rmssd', 'eeg_alpha', 'eeg_theta', 'coherence', 'stress'] as const;

	onMount(() => {
		let releaseStream: (() => void) | null = null;
		void (async () => {
			await Promise.allSettled([
				closedLoopApi.status().then(r => { status = r; }).catch(() => {}),
			]);
			releaseStream = await attachDevicesLiveStream();
			attachedStream = true;
			loading = false;
		})();

		return () => {
			releaseStream?.();
			releaseStream = null;
			attachedStream = false;
		};
	});

	async function startLoop() {
		starting = true;
		try {
			startResult = await closedLoopApi.start(rules);
			status = await closedLoopApi.status();
			addToast('Closed-loop started', 'success');
		} catch { addToast('Start failed', 'error'); }
		starting = false;
	}

	async function stopLoop() {
		stopping = true;
		try {
			await closedLoopApi.stop();
			startResult = null;
			status = await closedLoopApi.status();
			addToast('Closed-loop stopped', 'info');
		} catch { addToast('Stop failed', 'error'); }
		stopping = false;
	}

	async function refreshStatus() {
		try {
			status = await closedLoopApi.status();
		} catch { addToast('Status unavailable', 'info'); }
	}

	function addRule() {
		rules = [...rules, { metric: 'stress', threshold: 0.5, action: 'reduce_intensity' }];
	}

	function removeRule(index: number) {
		rules = rules.filter((_, i) => i !== index);
	}

	let isActive = $derived(() => {
		if (!status) return false;
		return status.active === true || status.state === 'running';
	});

	let simulationSnapshot = $state<Record<string, number>>({ ...LIVE_CLOSED_LOOP_DEFAULTS });

	let lints = $derived(
		validateRules(rules, ['hrv_rmssd', 'eeg_alpha', 'eeg_theta', 'coherence', 'stress', 'heart_rate'])
	);
	let simulation = $derived(simulateRules(rules, simulationSnapshot));

	const LINT_VARIANT: Record<LintSeverity, 'info' | 'warning' | 'danger'> = {
		info: 'info',
		warn: 'warning',
		error: 'danger'
	};

	function updateSnapshot(metric: string, value: string) {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) simulationSnapshot[metric] = parsed;
	}

	function snapshotFromDevices(): Record<string, number> {
		return buildClosedLoopTelemetrySnapshot({
			heartRate: devicesRuntime.heartRate,
			hrvRmssd: devicesRuntime.hrvRmssd,
			hrvSdnn: devicesRuntime.hrvSdnn,
			hrvCoherence: devicesRuntime.hrvCoherence,
			stress: simulationSnapshot.stress,
			eegBands: devicesRuntime.eegBands
		});
	}

	function syncSnapshotFromDevices() {
		simulationSnapshot = snapshotFromDevices();
	}

	// Audio bridge
	let audioBridgeEnabled = $state(false);
	let audioBridgeBaselineVolume = $state<number | null>(null);
	let audioLog = $state<AudioActionRecord[]>([]);
	let requestedScene = $state<string | null>(null);

	const audioAdapter: AudioActionAdapter = {
		getVolume: () => audioFeed.volume,
		setVolume: (v) => audioFeed.setVolume(v),
		pause: () => pauseSharedAudioPlayback(),
		requestScene: (label) => {
			requestedScene = label;
		}
	};

	function applyAudioBridge() {
		if (!audioBridgeEnabled) return;
		if (audioBridgeBaselineVolume == null) {
			audioBridgeBaselineVolume = audioFeed.volume;
		}
		const result = applyClosedLoopActions(
			simulation.resolvedActions,
			audioAdapter,
			{ deepenStep: 0.08, reduceStep: 0.1 }
		);
		audioLog = [...result.applied, ...result.skipped, ...audioLog].slice(0, 12);
	}

	function restoreAudioBridgeBaseline() {
		if (audioBridgeBaselineVolume != null) {
			audioFeed.setVolume(audioBridgeBaselineVolume);
		}
		audioBridgeBaselineVolume = null;
		requestedScene = null;
	}

	function setAudioBridgeEnabled(next: boolean) {
		audioBridgeEnabled = next;
		if (!next) {
			restoreAudioBridgeBaseline();
			return;
		}
		if (simulation.resolvedActions && Object.keys(simulation.resolvedActions).length > 0) {
			applyAudioBridge();
		}
	}

	function clearAudioLog() {
		audioLog = [];
		requestedScene = null;
	}

	function recordVariant(
		sideEffect: AudioActionRecord['sideEffect']
	): 'success' | 'warning' | 'danger' | 'info' | 'default' {
		if (sideEffect === 'volume_up') return 'success';
		if (sideEffect === 'volume_down') return 'warning';
		if (sideEffect === 'pause') return 'danger';
		if (sideEffect === 'scene_hint' || sideEffect === 'resume') return 'info';
		return 'default';
	}

	$effect(() => {
		if (!audioBridgeEnabled) return;
		simulation.resolvedActions;
		applyAudioBridge();
	});

	$effect(() => {
		if (!liveSourceEnabled) return;
		devicesRuntime.heartRate;
		devicesRuntime.hrvRmssd;
		devicesRuntime.hrvSdnn;
		devicesRuntime.hrvCoherence;
		devicesRuntime.eegBands;
		simulationSnapshot = snapshotFromDevices();
	});

	onMount(() => {
		let mounted = true;
		let releaseStream: (() => void) | null = null;

		void (async () => {
			releaseStream = await attachDevicesLiveStream();
			if (!mounted) return;
			syncSnapshotFromDevices();
		})();
		return () => {
			mounted = false;
			restoreAudioBridgeBaseline();
			releaseStream?.();
			releaseStream = null;
		};
	});
</script>

<svelte:head><title>Closed-Loop Dashboard — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Closed-Loop Dashboard</h2>
			<p class="subtitle">Real-time biometric feedback adaptation engine</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				{#each monitoringFamilyLinks as surface}
					<a href={surface.href}><Button variant={familyLinkVariant(surface.href, closedLoopMonitoringPrimaryHref)} size="sm">{surface.label}</Button></a>
				{/each}
				{#each closedLoopActionLinks as action}
					<a href={action.href}><Button variant={actionVariant(action.href)} size="sm">{action.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="header-actions">
			{#if isActive()}
				<Badge variant="success">Active</Badge>
				<Button variant="danger" size="sm" onclick={stopLoop} loading={stopping}>Stop</Button>
			{:else}
				<Badge variant="warning">Idle</Badge>
				<Button variant="primary" size="sm" onclick={startLoop} loading={starting}>Start</Button>
			{/if}
			<Button variant="ghost" size="sm" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
			<Button variant="ghost" size="sm" onclick={syncSnapshotFromDevices}>Sync Snapshot</Button>
			<Button variant="secondary" size="sm" onclick={refreshStatus}>Refresh</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Adaptation Rules -->
		<section>
			<h3>Adaptation Rules</h3>
			<Card>
				<div class="rules-panel">
					{#each rules as rule, i}
						<div class="rule-row">
							<select bind:value={rule.metric} class="rule-select">
								{#each ['hrv_rmssd', 'eeg_alpha', 'eeg_theta', 'coherence', 'stress', 'heart_rate'] as m}
									<option value={m}>{m.replace(/_/g, ' ')}</option>
								{/each}
							</select>
							<span class="rule-op">&ge;</span>
							<input type="number" bind:value={rule.threshold} min="0" max="200" step="0.1" class="rule-input" />
							<select bind:value={rule.action} class="rule-select">
								{#each ['increase_frequency', 'decrease_frequency', 'maintain', 'deepen', 'reduce_intensity', 'pause'] as a}
									<option value={a}>{a.replace(/_/g, ' ')}</option>
								{/each}
							</select>
							<button class="remove-btn" onclick={() => removeRule(i)}>×</button>
						</div>
					{/each}
					<Button variant="secondary" size="sm" onclick={addRule}>Add Rule</Button>
				</div>
			</Card>
		</section>

		<!-- Rule linter -->
		{#if lints.length > 0}
			<section>
				<h3>Rule Linter</h3>
				<Card>
					<ul class="lint-list">
						{#each lints as l}
							<li>
								<Badge variant={LINT_VARIANT[l.severity]}>{l.severity}</Badge>
								<span class="lint-msg">{l.message}</span>
							</li>
						{/each}
					</ul>
				</Card>
			</section>
		{/if}

		<!-- Simulation -->
		<section>
			<h3>Simulation</h3>
			<Card>
				<div class="sim-panel">
					<div class="sim-inputs">
						{#each SIMULATION_METRICS as metric}
							<label class="sim-field">
								<span>{metric.replace(/_/g, ' ')}</span>
								<input
									type="number"
									step="0.01"
									value={simulationSnapshot[metric]}
									oninput={(e) => updateSnapshot(metric, (e.currentTarget as HTMLInputElement).value)}
								/>
							</label>
						{/each}
					</div>
				<div class="sim-results">
					<p class="sim-label">Resolved actions</p>
					{#if Object.keys(simulation.resolvedActions).length === 0}
						<p class="empty">No rules fire for the current snapshot.</p>
					{:else}
						<ul class="sim-result-list">
							{#each Object.entries(simulation.resolvedActions) as [metric, action]}
								<li>
									<strong class="sim-metric">{metric.replace(/_/g, ' ')}</strong>
									<span class="sim-arrow">→</span>
									<Badge variant="info">{action}</Badge>
								</li>
							{/each}
						</ul>
					{/if}
					{#if simulation.uncovered.length > 0}
						<p class="sim-uncovered">Uncovered metrics: {simulation.uncovered.join(', ').replace(/_/g, ' ')}</p>
					{/if}
					<div class="audio-bridge-row">
						<Button variant="ghost" size="sm" onclick={syncSnapshotFromDevices}>Sync from devices</Button>
						<label style="display:flex; align-items:center; gap:0.4rem; font-size:0.8rem;">
							<input
								type="checkbox"
								checked={liveSourceEnabled}
								onchange={(event) => {
									liveSourceEnabled = (event.currentTarget as HTMLInputElement).checked;
									if (liveSourceEnabled) {
										syncSnapshotFromDevices();
									}
								}}
							/>
							<span>Live from devices</span>
						</label>
						<label class="toggle">
							<input
								type="checkbox"
								checked={audioBridgeEnabled}
								onchange={(event) => setAudioBridgeEnabled((event.currentTarget as HTMLInputElement).checked)}
							/>
							<span>Audio bridge armed</span>
						</label>
						<Button
							variant="primary"
							size="sm"
							onclick={applyAudioBridge}
							disabled={!audioBridgeEnabled || Object.keys(simulation.resolvedActions).length === 0}
						>Apply to audio</Button>
						{#if audioLog.length > 0}
							<Button variant="ghost" size="sm" onclick={clearAudioLog}>Clear log</Button>
						{/if}
					</div>
				</div>
			</div>
		</Card>
	</section>

	<!-- Audio bridge log -->
	{#if audioBridgeEnabled}
		<section>
			<h3>Audio bridge log</h3>
			<Card>
				<div class="bridge-panel">
					{#if audioLog.length === 0}
						<p class="empty">No actions applied yet. Hit "Apply to audio" to route the resolved actions into the audio runtime.</p>
					{:else}
						<ul class="bridge-log">
							{#each audioLog as record}
								<li>
									<Badge variant={recordVariant(record.sideEffect)}>{record.sideEffect.replace('_', ' ')}</Badge>
									<span class="bridge-metric">{record.metric.replace(/_/g, ' ')}</span>
									<span class="sim-arrow">→</span>
									<span class="bridge-action">{record.action.replace(/_/g, ' ')}</span>
									<span class="bridge-vol">vol {record.volumeBefore.toFixed(2)} → {record.volumeAfter.toFixed(2)}</span>
								</li>
							{/each}
						</ul>
					{/if}
					{#if requestedScene}
						<p class="bridge-scene">Last scene hint: <code>{requestedScene}</code></p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}

		<!-- Status -->
		{#if status}
			<section>
				<h3>Engine Status</h3>
				<Card>
					<div class="status-panel">
						{#each Object.entries(status).filter(([k]) => !k.startsWith('_')).slice(0, 10) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Start Result -->
		{#if startResult}
			<section>
				<h3>Session Info</h3>
				<Card>
					<div class="status-panel">
						{#each Object.entries(startResult).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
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
	.header-actions { display: flex; gap: 0.5rem; align-items: center; }

	.rules-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.rule-row { display: flex; align-items: center; gap: 0.5rem; }
	.rule-select {
		padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; text-transform: capitalize;
	}
	.rule-op { font-size: 0.8125rem; color: var(--text-muted); }
	.rule-input {
		width: 70px; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; font-family: monospace;
	}
	.remove-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.125rem; padding: 0 0.25rem; }
	.remove-btn:hover { color: var(--accent-red); }

	.lint-list { list-style: none; padding: 0.75rem 1rem; margin: 0; display: flex; flex-direction: column; gap: 0.45rem; }
	.lint-list li { display: flex; align-items: center; gap: 0.6rem; font-size: 0.8125rem; }
	.lint-msg { color: var(--text-secondary); }

	.sim-panel { padding: 1rem; display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.sim-inputs { display: flex; flex-direction: column; gap: 0.4rem; }
	.sim-field { display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.78rem; text-transform: capitalize; color: var(--text-secondary); align-items: center; }
	.sim-field input { width: 90px; padding: 0.25rem 0.45rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-family: monospace; font-size: 0.8rem; }
	.sim-results { display: flex; flex-direction: column; gap: 0.5rem; }
	.sim-label { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); margin: 0; }
	.sim-result-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.35rem; }
	.sim-result-list li { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.sim-metric { text-transform: capitalize; flex: 1; }
	.sim-arrow { color: var(--text-muted); font-family: monospace; }
	.sim-uncovered { font-size: 0.72rem; color: var(--text-muted); font-style: italic; margin: 0.4rem 0 0 0; text-transform: capitalize; }
	.empty { color: var(--text-muted); font-size: 0.8125rem; padding: 0.5rem 0; }

	.status-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 250px; overflow: hidden; text-overflow: ellipsis; }

	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .rule-row { flex-wrap: wrap; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
