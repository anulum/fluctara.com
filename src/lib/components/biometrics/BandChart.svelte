<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EEG Band Chart Component
-->
<script lang="ts">
	interface BandData {
		name: string;
		value: number;
		color: string;
	}

	interface Props {
		bands: BandData[];
	}

	let { bands }: Props = $props();

	let maxVal = $derived(Math.max(...bands.map((b) => b.value), 1));
</script>

<div class="chart" role="img" aria-label="EEG band power distribution">
	{#each bands as band}
		{@const pct = (band.value / maxVal) * 100}
		<div class="bar-group">
			<div class="bar-track">
				<div
					class="bar-fill"
					style:width="{pct}%"
					style:background={band.color}
					role="meter"
					aria-valuenow={band.value}
					aria-valuemin={0}
					aria-valuemax={maxVal}
					aria-label="{band.name}: {band.value.toFixed(1)}"
				></div>
			</div>
			<span class="bar-label">{band.name}</span>
			<span class="bar-value">{band.value.toFixed(1)}</span>
		</div>
	{/each}
</div>

<style>
	.chart {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.bar-group {
		display: grid;
		grid-template-columns: 4rem 1fr 3rem;
		align-items: center;
		gap: 0.5rem;
	}

	.bar-label {
		font-size: 0.75rem;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.bar-track {
		height: 10px;
		background: var(--bg-input);
		border-radius: var(--radius-full);
		overflow: hidden;
	}

	.bar-fill {
		height: 100%;
		border-radius: var(--radius-full);
		transition: width var(--transition-base);
	}

	.bar-value {
		font-size: 0.75rem;
		color: var(--text-muted);
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
</style>
