<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Transport Bar Component
-->
<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';

	interface Props {
		onpause: () => void;
		onresume: () => void;
		onstop: () => void;
	}

	let { onpause, onresume, onstop }: Props = $props();

	let elapsed = $derived(sessionRuntime.elapsedLabel);
	let state = $derived(sessionRuntime.playbackState);
</script>

<div class="transport">
	<span class="time">{elapsed}</span>

	<div class="controls">
		{#if state === 'playing'}
			<Button variant="secondary" size="sm" onclick={onpause}>Pause</Button>
		{:else if state === 'paused'}
			<Button variant="primary" size="sm" onclick={onresume}>Resume</Button>
		{/if}
		{#if state === 'playing' || state === 'paused'}
			<Button variant="danger" size="sm" onclick={onstop}>Stop</Button>
		{/if}
	</div>

	{#if sessionRuntime.protocol}
		<span class="proto-name">{sessionRuntime.protocolLabel}</span>
	{/if}
</div>

<style>
	.transport {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
	}

	.time {
		font-family: var(--font-mono);
		font-size: 1.25rem;
		font-variant-numeric: tabular-nums;
		color: var(--accent-cyan);
		min-width: 60px;
	}

	.controls {
		display: flex;
		gap: 0.5rem;
	}

	.proto-name {
		margin-left: auto;
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}
</style>
