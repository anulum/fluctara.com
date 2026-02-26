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
