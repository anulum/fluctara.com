<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Biofeedback Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { WsChannel } from '$lib/api/ws';
	import { biofeedback } from '$lib/stores/biofeedback.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import type { WsMessage } from '$lib/types/api';

	let ws: WsChannel | null = $state(null);
	let connecting = $state(false);

	const bandColours: Record<string, string> = {
		delta: '#8b5cf6',
		theta: '#06b6d4',
		alpha: '#10b981',
		beta: '#f59e0b',
		gamma: '#ef4444'
	};

	function bandData() {
		return Object.entries(biofeedback.eeg_bands).map(([name, value]) => ({
			name,
			value: value as number,
			color: bandColours[name] ?? '#6b7094'
		}));
	}

	function statusLabel(v: number, thresholds: [number, number]): 'good' | 'neutral' | 'warn' {
		if (v >= thresholds[1]) return 'good';
		if (v >= thresholds[0]) return 'neutral';
		return 'warn';
	}

	function handleMessage(msg: WsMessage) {
		if (msg.type === 'started') {
			biofeedback.setRunning(true);
		} else if (msg.type === 'stopped') {
			biofeedback.setRunning(false);
		} else if (msg.type === 'status') {
			const d = msg.data as Record<string, unknown>;
			biofeedback.update({
				hrv_rmssd: (d.hrv_rmssd as number) ?? 0,
				hrv_sdnn: (d.hrv_sdnn as number) ?? 0,
				hrv_lf_hf: (d.hrv_lf_hf as number) ?? 0,
				breathing_rate: (d.breathing_rate as number) ?? 0,
				peak_hz: (d.peak_hz as number) ?? 0,
				eeg_bands: (d.eeg_bands as Record<string, number>) ?? biofeedback.eeg_bands
			});
		} else if (msg.type === 'error') {
			addToast((msg as { msg?: string }).msg ?? 'Closed-loop error', 'error');
		}
	}

	function start() {
		if (!ws) return;
		ws.send({ action: 'start' });
	}

	function stop() {
		if (!ws) return;
		ws.send({ action: 'stop' });
	}

	function requestStatus() {
		if (!ws) return;
		ws.send({ action: 'status' });
	}

	onMount(() => {
		connecting = true;
		ws = new WsChannel('/ws/closedloop');
		ws.onmessage(handleMessage);
		ws.connect();
		biofeedback.setConnected(true);
		connecting = false;

		const poll = setInterval(() => {
			if (biofeedback.running) requestStatus();
		}, 1000);

		return () => {
			clearInterval(poll);
			if (biofeedback.running) ws?.send({ action: 'stop' });
			ws?.close();
			biofeedback.reset();
		};
	});
</script>

<svelte:head><title>Biofeedback — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="biofeedback-page">
	<div class="header-row">
		<h2>Biofeedback</h2>
		<span class="status" class:live={biofeedback.running}>
			{biofeedback.running ? 'Live' : 'Idle'}
		</span>
	</div>

	{#if connecting}
		<div class="centre"><Spinner /></div>
	{:else}
		<div class="controls">
			{#if biofeedback.running}
				<Button variant="danger" onclick={stop}>
					{#snippet children()}Stop{/snippet}
				</Button>
			{:else}
				<Button variant="primary" onclick={start}>
					{#snippet children()}Start Closed-Loop{/snippet}
				</Button>
			{/if}
		</div>

		{#if biofeedback.event_count === 0 && !biofeedback.running}
			<Card>
				<p class="waiting">Waiting for device data. Press Start to begin closed-loop adaptation.</p>
			</Card>
		{:else}
			<section class="metrics" aria-label="Biofeedback metrics">
				<MetricTile
					label="HRV RMSSD"
					value={biofeedback.hrv_rmssd.toFixed(1)}
					unit="ms"
					trend="stable"
					status={statusLabel(biofeedback.hrv_rmssd, [20, 40])}
				/>
				<MetricTile
					label="HRV SDNN"
					value={biofeedback.hrv_sdnn.toFixed(1)}
					unit="ms"
					trend="stable"
					status={statusLabel(biofeedback.hrv_sdnn, [30, 60])}
				/>
				<MetricTile
					label="LF/HF"
					value={biofeedback.hrv_lf_hf.toFixed(2)}
					trend="stable"
					status={biofeedback.hrv_lf_hf > 2 ? 'warn' : 'good'}
				/>
				<MetricTile
					label="Breathing"
					value={biofeedback.breathing_rate.toFixed(1)}
					unit="bpm"
					trend="stable"
					status={statusLabel(biofeedback.breathing_rate, [10, 14])}
				/>
				<MetricTile
					label="Peak Freq"
					value={biofeedback.peak_hz.toFixed(1)}
					unit="Hz"
					trend="stable"
					status="neutral"
				/>
				<MetricTile
					label="Events"
					value={String(biofeedback.event_count)}
					trend="up"
					status="neutral"
				/>
			</section>

			<Card>
				<h3>EEG Band Power</h3>
				<BandChart bands={bandData()} />
			</Card>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.biofeedback-page {
		max-width: 900px;
		margin: 0 auto;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.header-row {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.header-row h2 { margin: 0; }

	.status {
		font-size: 0.75rem;
		font-weight: 600;
		padding: 0.25rem 0.5rem;
		border-radius: var(--radius-full);
		background: var(--bg-card);
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.status.live {
		background: rgba(16, 185, 129, 0.15);
		color: var(--accent-green);
	}

	.centre {
		display: flex;
		justify-content: center;
		padding: 4rem 0;
	}

	.controls {
		display: flex;
		gap: 0.75rem;
	}

	.waiting {
		text-align: center;
		color: var(--text-muted);
		padding: 2rem;
	}

	.metrics {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 0.75rem;
	}

	h3 {
		margin: 0 0 0.75rem;
		font-size: 0.9375rem;
	}

	@media (max-width: 480px) {
		.metrics {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
