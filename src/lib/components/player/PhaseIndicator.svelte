<script lang="ts">
	import { session } from '$lib/stores/session.svelte';

	let phase = $derived(session.phase);
</script>

{#if phase}
	<div class="indicator">
		<span class="phase-name">{phase.phase_name}</span>
		<div class="bar-track">
			<div class="bar-fill" style:width="{phase.progress * 100}%"></div>
		</div>
		<span class="target">{phase.target_hz.toFixed(1)} Hz</span>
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
