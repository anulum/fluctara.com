<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
		children: Snippet;
	}

	let { variant = 'default', children }: Props = $props();
</script>

<span class="badge {variant}">
	{@render children()}
</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		padding: 0.125rem 0.5rem;
		font-size: 0.75rem;
		font-weight: 500;
		border-radius: var(--radius-full);
		letter-spacing: 0.02em;
	}

	.default { background: var(--bg-card-hover); color: var(--text-secondary); }
	.success { background: rgba(16, 185, 129, 0.15); color: var(--accent-green); }
	.warning { background: rgba(245, 158, 11, 0.15); color: var(--accent-amber); }
	.danger  { background: rgba(239, 68, 68, 0.15); color: var(--accent-red); }
	.info    { background: rgba(0, 212, 255, 0.15); color: var(--accent-cyan); }
</style>
