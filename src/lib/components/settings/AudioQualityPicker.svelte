<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Audio Quality Picker (sample rate + bit depth)
-->
<script lang="ts">
	import { BIT_DEPTHS, SAMPLE_RATES, settings } from '$lib/stores/settings.svelte';
	import type { BitDepth, SampleRate } from '$lib/types/api';

	function rateLabel(hz: SampleRate): string {
		const khz = hz / 1000;
		return `${khz.toFixed(khz % 1 === 0 ? 0 : 1)} kHz`;
	}

	function depthLabel(bits: BitDepth): string {
		return bits === 32 ? '32-bit float' : `${bits}-bit int`;
	}

	function onRate(e: Event) {
		const v = Number((e.target as HTMLSelectElement).value);
		if ((SAMPLE_RATES as ReadonlyArray<number>).includes(v)) {
			settings.audioSampleRate = v as SampleRate;
		}
	}

	function onDepth(e: Event) {
		const v = Number((e.target as HTMLSelectElement).value);
		if ((BIT_DEPTHS as ReadonlyArray<number>).includes(v)) {
			settings.audioBitDepth = v as BitDepth;
		}
	}
</script>

<div class="quality-grid">
	<label class="picker">
		<span class="label">Sample rate</span>
		<select class="select" value={settings.audioSampleRate} onchange={onRate}>
			{#each SAMPLE_RATES as rate}
				<option value={rate}>{rateLabel(rate)}</option>
			{/each}
		</select>
	</label>

	<label class="picker">
		<span class="label">Bit depth</span>
		<select class="select" value={settings.audioBitDepth} onchange={onDepth}>
			{#each BIT_DEPTHS as depth}
				<option value={depth}>{depthLabel(depth)}</option>
			{/each}
		</select>
	</label>
</div>
<p class="hint">
	Higher rates preserve ultrasonic detail (above 20 kHz). 32-bit float avoids clipping during mixing.
	Browser AudioContext negotiates its own sample rate for playback; the chosen rate applies to
	generated WAV files requested from the backend.
</p>

<style>
	.quality-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 0.5rem; }
	.picker { display: flex; flex-direction: column; gap: 0.35rem; }
	.label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
	.select {
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		color: var(--text-primary);
		font-family: monospace;
		font-size: 0.85rem;
	}
	.hint { font-size: 0.72rem; color: var(--text-muted); margin: 0.35rem 0 0; line-height: 1.4; }
	@media (max-width: 520px) { .quality-grid { grid-template-columns: 1fr; } }
</style>
