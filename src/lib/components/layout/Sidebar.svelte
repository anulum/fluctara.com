<script lang="ts">
	import { page } from '$app/stores';

	const links = [
		{ href: '/app', label: 'Dashboard', icon: '&#9632;' },
		{ href: '/app/player', label: 'Player', icon: '&#9654;' },
		{ href: '/app/sessions', label: 'Sessions', icon: '&#9776;' },
		{ href: '/app/settings', label: 'Settings', icon: '&#9881;' }
	];
</script>

<aside class="sidebar">
	<a href="/" class="brand">Fluctara</a>

	<nav>
		{#each links as link}
			<a
				href={link.href}
				class="nav-item"
				class:active={$page.url.pathname === link.href ||
					(link.href !== '/app' && $page.url.pathname.startsWith(link.href))}
			>
				<span class="icon">{@html link.icon}</span>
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
</style>
