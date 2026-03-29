<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Waveform Canvas Component
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { drawWaveform } from '$lib/player/waveform-renderer';

	interface Props {
		data?: number[];
	}

	let { data = [] }: Props = $props();
	let canvas: HTMLCanvasElement;

	$effect(() => {
		if (canvas) drawWaveform(canvas, data);
	});
</script>

<canvas bind:this={canvas} class="waveform" width="600" height="120"></canvas>

<style>
	.waveform {
		width: 100%;
		height: 120px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
</style>
