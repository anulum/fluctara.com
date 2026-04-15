<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Navigation Component
-->
<script lang="ts">
	import { auth } from '$lib/stores/auth.svelte';
</script>

<nav class="nav" aria-label="Site navigation">
	<a href="/" class="brand">Fluctara</a>
	<div class="links">
		{#if auth.isAuthenticated}
			<a href="/app" class="nav-link">Workspace</a>
		{:else}
			<a href="/auth?tab=login" class="nav-link">Log in</a>
			<a href="/auth?tab=register" class="nav-link cta">Get started</a>
		{/if}
	</div>
</nav>

<style>
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 2rem;
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 100;
		background: rgba(10, 14, 26, 0.85);
		backdrop-filter: blur(12px);
		border-bottom: 1px solid var(--border);
	}

	.brand {
		font-size: 1.25rem;
		font-weight: 600;
		background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}

	.brand:hover { text-decoration: none; }

	.links {
		display: flex;
		align-items: center;
		gap: 1.5rem;
	}

	.nav-link {
		font-size: 0.875rem;
		color: var(--text-secondary);
		transition: color var(--transition-fast);
	}

	.nav-link:hover {
		color: var(--text-primary);
		text-decoration: none;
	}

	.cta {
		padding: 0.4rem 1rem;
		background: var(--accent-cyan);
		color: var(--bg-primary);
		border-radius: var(--radius-full);
		font-weight: 500;
	}

	.cta:hover {
		background: #33ddff;
		box-shadow: 0 0 16px rgba(0, 212, 255, 0.3);
	}
</style>
