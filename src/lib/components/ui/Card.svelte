<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Card Component
-->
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
