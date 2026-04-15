<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Phase Indicator Component
-->
<script lang="ts">
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';

	let phase = $derived(sessionRuntime.phase);
</script>

{#if phase}
	<div class="indicator">
		<span class="phase-name">{phase.phase_name}</span>
		<div class="bar-track">
			<div class="bar-fill" style:width="{sessionRuntime.phaseProgressPercent}%"></div>
		</div>
		<span class="target">{sessionRuntime.phaseTargetLabel}</span>
	</div>
{/if}

<style>
	.indicator {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.625rem 1rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
	}

	.phase-name { color: var(--text-secondary); min-width: 100px; }

	.bar-track {
		flex: 1;
		height: 4px;
		background: var(--border);
		border-radius: 2px;
		overflow: hidden;
	}

	.bar-fill {
		height: 100%;
		background: var(--accent-cyan);
		border-radius: 2px;
		transition: width 0.5s linear;
	}

	.target {
		font-family: var(--font-mono);
		color: var(--accent-cyan);
		font-variant-numeric: tabular-nums;
	}
</style>
