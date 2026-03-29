<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Bar Chart Component
-->
<script lang="ts">
	import type { BarData } from '$lib/types/charts';

	interface Props {
		data: BarData[];
		height?: number;
		defaultColor?: string;
	}

	let { data, height = 140, defaultColor = 'var(--accent-cyan)' }: Props = $props();
	let maxVal = $derived(Math.max(...data.map((d) => d.value), 1));
</script>

<div class="bar-chart" style:height="{height}px" role="img" aria-label="Bar chart">
	<div class="bars">
		{#each data as bar}
			{@const pct = (bar.value / maxVal) * 100}
			<div class="col">
				<div class="bar-wrapper">
					<div
						class="bar"
						style:height="{pct}%"
						style:background={bar.color ?? defaultColor}
						role="meter"
						aria-valuenow={bar.value}
						aria-valuemin={0}
						aria-valuemax={maxVal}
						aria-label="{bar.label}: {bar.value}"
					></div>
				</div>
				<span class="label">{bar.label}</span>
			</div>
		{/each}
	</div>
</div>

<style>
	.bar-chart {
		width: 100%;
		display: flex;
		flex-direction: column;
	}

	.bars {
		display: flex;
		align-items: flex-end;
		gap: 0.25rem;
		flex: 1;
		padding: 0.5rem 0;
	}

	.col {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.375rem;
		min-width: 0;
	}

	.bar-wrapper {
		width: 100%;
		max-width: 2rem;
		height: 100%;
		display: flex;
		align-items: flex-end;
	}

	.bar {
		width: 100%;
		border-radius: var(--radius-sm) var(--radius-sm) 0 0;
		transition: height var(--transition-base);
		min-height: 2px;
	}

	.label {
		font-size: 0.625rem;
		color: var(--text-muted);
		text-align: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
	}
</style>
