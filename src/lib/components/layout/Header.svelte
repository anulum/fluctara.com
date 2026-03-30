<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Header Component
-->
<script lang="ts">
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';

	let theme = $state<'dark' | 'light'>('dark');

	$effect(() => {
		if (!browser) return;
		const saved = localStorage.getItem('fluctara_theme');
		if (saved === 'light' || saved === 'dark') {
			theme = saved;
		} else if (window.matchMedia('(prefers-color-scheme: light)').matches) {
			theme = 'light';
		}
		document.documentElement.setAttribute('data-theme', theme);
	});

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.setAttribute('data-theme', theme);
		localStorage.setItem('fluctara_theme', theme);
	}

	function logout() {
		auth.logout();
		tier.clear();
		goto('/login');
	}
</script>

<header class="header">
	<div class="spacer"></div>
	<div class="user-area">
		<button
			class="theme-toggle"
			onclick={toggleTheme}
			aria-label="Switch to {theme === 'dark' ? 'light' : 'dark'} theme"
			title="Toggle theme"
		>
			{#if theme === 'dark'}
				<span aria-hidden="true">&#9788;</span>
			{:else}
				<span aria-hidden="true">&#9790;</span>
			{/if}
		</button>
		{#if auth.user}
			<span class="name">{auth.user.display_name}</span>
		{/if}
		<button class="logout" onclick={logout}>Log out</button>
	</div>
</header>

<style>
	.header {
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 1.5rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg-primary);
	}

	.spacer { flex: 1; }

	.user-area {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.name {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.theme-toggle {
		background: none;
		border: 1px solid var(--border);
		color: var(--text-secondary);
		padding: 0.3rem 0.5rem;
		border-radius: var(--radius-md);
		font-size: 1rem;
		line-height: 1;
		transition: all var(--transition-fast);
		min-width: 44px;
		min-height: 44px;
	}

	.theme-toggle:hover {
		border-color: var(--accent-amber);
		color: var(--accent-amber);
	}

	.logout {
		background: none;
		border: 1px solid var(--border);
		color: var(--text-secondary);
		padding: 0.3rem 0.75rem;
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		transition: all var(--transition-fast);
		min-height: 44px;
	}

	.logout:hover {
		border-color: var(--accent-red);
		color: var(--accent-red);
	}

	@media (max-width: 768px) {
		.header {
			padding-left: 3.5rem;
		}
	}
</style>
