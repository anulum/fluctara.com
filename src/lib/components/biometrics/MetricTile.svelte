<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Metric Tile Component
-->
<script lang="ts">
	interface Props {
		label: string;
		value: string | number;
		unit?: string;
		trend?: 'up' | 'down' | 'stable';
		status?: 'good' | 'warn' | 'alert' | 'neutral';
	}

	let { label, value, unit = '', trend, status = 'neutral' }: Props = $props();

	const trendIcons: Record<string, string> = { up: '\u2191', down: '\u2193', stable: '\u2192' };
	const statusColors: Record<string, string> = {
		good: 'var(--accent-green)',
		warn: 'var(--accent-amber)',
		alert: 'var(--accent-red)',
		neutral: 'var(--accent-cyan)'
	};
</script>

<div class="tile" role="group" aria-label="{label}">
	<span class="label">{label}</span>
	<div class="value-row">
		<span class="value" style:color={statusColors[status]}>{value}</span>
		{#if unit}
			<span class="unit">{unit}</span>
		{/if}
		{#if trend}
			<span class="trend {trend}" aria-label="Trend: {trend}">{trendIcons[trend]}</span>
		{/if}
	</div>
</div>

<style>
	.tile {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 1rem 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.label {
		font-size: 0.75rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.value-row {
		display: flex;
		align-items: baseline;
		gap: 0.375rem;
	}

	.value {
		font-size: 1.5rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.unit {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.trend {
		font-size: 0.875rem;
		font-weight: 600;
		margin-left: auto;
	}

	.trend.up { color: var(--accent-green); }
	.trend.down { color: var(--accent-red); }
	.trend.stable { color: var(--text-muted); }
</style>
