<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sidebar Component
-->
<script lang="ts">
	import { page } from '$app/stores';

	let open = $state(false);

	const links = [
		{ href: '/app', label: 'Dashboard', icon: '&#9632;' },
		{ href: '/app/onboarding', label: 'Get Started', icon: '&#9998;' },
		{ href: '/app/calibration', label: 'Calibration', icon: '&#8982;' },
		{ href: '/app/player', label: 'Player', icon: '&#9654;' },
		{ href: '/app/sessions', label: 'Sessions', icon: '&#9776;' },
		{ href: '/app/protocols', label: 'Protocols', icon: '&#9836;' },
		{ href: '/app/analytics', label: 'Analytics', icon: '&#9652;' },
		{ href: '/app/discoveries', label: 'Discoveries', icon: '&#10024;' },
		{ href: '/app/biometrics', label: 'Biometrics', icon: '&#9829;' },
		{ href: '/app/biofeedback', label: 'Biofeedback', icon: '&#8635;' },
		{ href: '/app/group', label: 'Group', icon: '&#9782;' },
		{ href: '/app/scpn', label: 'SCPN Explorer', icon: '&#10026;' },
		{ href: '/app/export', label: 'Export', icon: '&#8615;' },
		{ href: '/app/billing', label: 'Billing', icon: '&#9733;' },
		{ href: '/app/settings', label: 'Settings', icon: '&#9881;' }
	];

	function close() {
		open = false;
	}
</script>

<!-- Mobile hamburger -->
<button
	class="hamburger"
	onclick={() => (open = !open)}
	aria-label="Toggle navigation"
	aria-expanded={open}
>
	<span class="bar"></span>
	<span class="bar"></span>
	<span class="bar"></span>
</button>

<!-- Backdrop -->
{#if open}
	<div class="backdrop" onclick={close} role="presentation"></div>
{/if}

<aside class="sidebar" class:open aria-label="Main navigation" role="navigation">
	<a href="/" class="brand" onclick={close}>Fluctara</a>

	<nav aria-label="App sections">
		{#each links as link}
			<a
				href={link.href}
				class="nav-item"
				class:active={$page.url.pathname === link.href ||
					(link.href !== '/app' && $page.url.pathname.startsWith(link.href))}
				onclick={close}
				aria-current={$page.url.pathname === link.href ? 'page' : undefined}
			>
				<span class="icon" aria-hidden="true">{@html link.icon}</span>
				{link.label}
			</a>
		{/each}
	</nav>
</aside>

<style>
	.sidebar {
		width: 220px;
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		background: var(--bg-secondary);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		padding: 1.25rem 0.75rem;
		gap: 2rem;
		z-index: 50;
		transition: transform var(--transition-base);
	}

	.brand {
		font-size: 1.125rem;
		font-weight: 600;
		padding: 0 0.5rem;
		background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}

	.brand:hover { text-decoration: none; }

	nav {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		color: var(--text-secondary);
		transition: all var(--transition-fast);
	}

	.nav-item:hover {
		background: var(--bg-card);
		color: var(--text-primary);
		text-decoration: none;
	}

	.nav-item.active {
		background: var(--bg-card);
		color: var(--accent-cyan);
	}

	.icon {
		width: 1.25rem;
		text-align: center;
		font-size: 0.875rem;
	}

	.hamburger {
		display: none;
		position: fixed;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 60;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: 0.5rem;
		flex-direction: column;
		gap: 4px;
		min-width: 44px;
		min-height: 44px;
		align-items: center;
		justify-content: center;
	}

	.bar {
		display: block;
		width: 18px;
		height: 2px;
		background: var(--text-primary);
		border-radius: 1px;
	}

	.backdrop {
		display: none;
	}

	@media (max-width: 768px) {
		.sidebar {
			transform: translateX(-100%);
		}

		.sidebar.open {
			transform: translateX(0);
		}

		.hamburger {
			display: flex;
		}

		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			background: rgba(0, 0, 0, 0.5);
			z-index: 40;
		}
	}
</style>
