<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Badge Component
-->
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
