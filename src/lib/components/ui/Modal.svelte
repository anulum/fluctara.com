<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		open: boolean;
		title?: string;
		onclose: () => void;
		children: Snippet;
	}

	let { open, title, onclose, children }: Props = $props();

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') onclose();
	}

	function onbackdrop(e: MouseEvent) {
		if (e.target === e.currentTarget) onclose();
	}
</script>

{#if open}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<!-- svelte-ignore a11y_interactive_supports_focus -->
	<div class="backdrop" role="dialog" aria-modal="true" onclick={onbackdrop} {onkeydown}>
		<div class="modal">
			{#if title}
				<div class="header">
					<h3>{title}</h3>
					<button class="close" onclick={onclose} aria-label="Close">&times;</button>
				</div>
			{/if}
			<div class="body">
				{@render children()}
			</div>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.7);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 1000;
		padding: 1rem;
	}

	.modal {
		background: var(--bg-secondary);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		max-width: 480px;
		width: 100%;
		box-shadow: var(--shadow-lg);
	}

	.header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem;
		border-bottom: 1px solid var(--border);
	}

	.header h3 {
		font-size: 1rem;
		font-weight: 600;
	}

	.close {
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: 1.5rem;
		line-height: 1;
		padding: 0.25rem;
	}

	.close:hover {
		color: var(--text-primary);
	}

	.body {
		padding: 1.25rem;
	}
</style>
