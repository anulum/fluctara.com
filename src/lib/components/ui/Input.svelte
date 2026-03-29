<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Input Component
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		label?: string;
		error?: string;
	}

	let { label, error, value = $bindable(''), ...rest }: Props = $props();
</script>

<label class="input-group" class:has-error={error}>
	{#if label}
		<span class="label">{label}</span>
	{/if}
	<input class="input" bind:value {...rest} />
	{#if error}
		<span class="error">{error}</span>
	{/if}
</label>

<style>
	.input-group {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--text-secondary);
	}

	.input {
		padding: 0.5rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		color: var(--text-primary);
		transition: border-color var(--transition-fast);
	}

	.input::placeholder {
		color: var(--text-muted);
	}

	.input:focus {
		outline: none;
		border-color: var(--accent-cyan);
		box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.1);
	}

	.has-error .input {
		border-color: var(--accent-red);
	}

	.error {
		font-size: 0.75rem;
		color: var(--accent-red);
	}
</style>
