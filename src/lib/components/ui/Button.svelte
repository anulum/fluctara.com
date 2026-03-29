<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Button Component
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
		size?: 'sm' | 'md' | 'lg';
		loading?: boolean;
		children: Snippet;
	}

	let { variant = 'primary', size = 'md', loading = false, children, ...rest }: Props = $props();
</script>

<button class="btn {variant} {size}" disabled={loading || rest.disabled} {...rest}>
	{#if loading}
		<span class="spinner"></span>
	{/if}
	{@render children()}
</button>

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		font-weight: 500;
		transition: all var(--transition-fast);
		white-space: nowrap;
	}

	.btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.sm { padding: 0.375rem 0.75rem; font-size: 0.8125rem; }
	.md { padding: 0.5rem 1rem; font-size: 0.875rem; }
	.lg { padding: 0.625rem 1.5rem; font-size: 1rem; }

	.primary {
		background: var(--accent-cyan);
		color: var(--bg-primary);
	}
	.primary:hover:not(:disabled) {
		background: #33ddff;
		box-shadow: 0 0 20px rgba(0, 212, 255, 0.3);
	}

	.secondary {
		background: transparent;
		border-color: var(--border);
		color: var(--text-primary);
	}
	.secondary:hover:not(:disabled) {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
	}

	.ghost {
		background: transparent;
		color: var(--text-secondary);
	}
	.ghost:hover:not(:disabled) {
		color: var(--text-primary);
		background: var(--bg-card);
	}

	.danger {
		background: var(--accent-red);
		color: white;
	}
	.danger:hover:not(:disabled) {
		background: #dc2626;
	}

	.spinner {
		width: 1em;
		height: 1em;
		border: 2px solid currentColor;
		border-right-color: transparent;
		border-radius: 50%;
		animation: spin 0.6s linear infinite;
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}
</style>
