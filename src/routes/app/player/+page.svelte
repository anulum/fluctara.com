<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Player Page
-->
<script lang="ts">
	import type { Protocol } from '$lib/types/api';
	import { session } from '$lib/stores/session.svelte';
	import { startSession, pauseSession, resumeSession, stopSession } from '$lib/player/session-controller.svelte';
	import ProtocolPicker from '$lib/components/player/ProtocolPicker.svelte';
	import TransportBar from '$lib/components/player/TransportBar.svelte';
	import WaveformCanvas from '$lib/components/player/WaveformCanvas.svelte';
	import EVSGauge from '$lib/components/player/EVSGauge.svelte';
	import PhaseIndicator from '$lib/components/player/PhaseIndicator.svelte';
	import SessionSummary from '$lib/components/player/SessionSummary.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import ReadinessCard from '$lib/components/readiness/ReadinessCard.svelte';

	let state = $derived(session.playbackState);

	function onSelect(p: Protocol) {
		startSession(p);
	}

	function onReset() {
		session.reset();
	}
</script>

<svelte:head>
	<title>Player — Fluctara</title>
</svelte:head>

<div class="player-page">
	{#if state === 'idle'}
		<ReadinessCard />
		<ProtocolPicker onselect={onSelect} />

	{:else if state === 'loading'}
		<div class="center">
			<Spinner size={32} />
			<p>Preparing session...</p>
		</div>

	{:else if state === 'playing' || state === 'paused'}
		<div class="active">
			<TransportBar onpause={pauseSession} onresume={resumeSession} onstop={stopSession} />
			<div class="viz-row">
				<div class="waveform-col">
					<WaveformCanvas />
					<PhaseIndicator />
				</div>
				<EVSGauge />
			</div>
		</div>

	{:else if state === 'stopped'}
		<SessionSummary onreset={onReset} />
	{/if}
</div>

<style>
	.player-page { max-width: 800px; }

	.center {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		padding: 4rem 0;
		color: var(--text-secondary);
	}

	.active {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.viz-row {
		display: flex;
		gap: 1.5rem;
		align-items: flex-start;
	}

	.waveform-col {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
