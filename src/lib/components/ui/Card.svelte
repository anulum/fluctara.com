<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		padding?: string;
		hover?: boolean;
		children: Snippet;
	}

	let { padding = '1.25rem', hover = false, children }: Props = $props();
</script>

<div class="card" class:hoverable={hover} style:padding={padding}>
	{@render children()}
</div>

<style>
	.card {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		transition: all var(--transition-fast);
	}

	.hoverable:hover {
		border-color: var(--accent-cyan);
		background: var(--bg-card-hover);
		box-shadow: var(--shadow-md);
	}
</style>
