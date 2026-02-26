<script lang="ts">
	interface Props {
		label: string;
		value: string | number;
		sub?: string;
	}

	let { label, value, sub }: Props = $props();
</script>

<div class="stat">
	<span class="label">{label}</span>
	<span class="value">{value}</span>
	{#if sub}
		<span class="sub">{sub}</span>
	{/if}
</div>

<style>
	.stat {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.label {
		font-size: 0.75rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.value {
		font-size: 1.75rem;
		font-weight: 600;
		color: var(--accent-cyan);
	}

	.sub {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}
</style>
