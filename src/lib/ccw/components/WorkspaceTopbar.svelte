<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CCW Workspace Topbar
-->
<script lang="ts">
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { onDestroy, onMount } from 'svelte';
	import { WsChannel } from '$lib/api/ws';
	import { notificationsApi } from '$lib/api/endpoints';
	import { findWorkspaceLink, getWorkspaceMode } from '$lib/ccw/core/navigation/model';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { workspace } from '$lib/ccw/core/workspace-store/workspace.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';

	let theme = $state<'dark' | 'light'>('dark');
	let unreadCount = $state(0);
	let wsNotif: WsChannel | null = null;

	$effect(() => {
		workspace.sync($page.url.pathname);
	});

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

	onMount(() => {
		const userId = auth.user?.id;
		if (!userId) return;

		notificationsApi.unreadCount(userId)
			.then((response) => { unreadCount = response.count; })
			.catch(() => {});

		wsNotif = new WsChannel('/ws/notifications');
		wsNotif.onmessage((msg) => {
			if (msg.type === 'notification') {
				unreadCount++;
			} else if (msg.type === 'marked_read' || msg.type === 'dismissed') {
				unreadCount = Math.max(0, unreadCount - 1);
			} else if (msg.type === 'all_read') {
				unreadCount = 0;
			}
		});
		wsNotif.connect();
	});

	onDestroy(() => {
		wsNotif?.close();
	});

	const currentLink = $derived(findWorkspaceLink($page.url.pathname));
	const currentMode = $derived(getWorkspaceMode(workspace.mode));

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.setAttribute('data-theme', theme);
		localStorage.setItem('fluctara_theme', theme);
	}

	function logout() {
		wsNotif?.close();
		auth.logout();
		tier.clear();
		goto('/auth?tab=login');
	}
</script>

<header class="topbar">
	<div class="left">
		<button
			type="button"
			class="icon-btn menu"
			onclick={() => workspace.toggleMobileNav()}
			aria-label="Toggle workspace navigation"
		>
			<span aria-hidden="true">☰</span>
		</button>

		<div class="route-meta">
			<p class="kicker">{currentMode.label} mode</p>
			<strong>{currentLink?.label ?? 'Workspace'}</strong>
			<small>{currentLink?.description ?? currentMode.description}</small>
		</div>
	</div>

	<div class="actions">
		<a
			href={sessionRuntime.proofHref}
			class="proof-pill"
			class:verified={sessionRuntime.proofTone === 'verified'}
			class:live={sessionRuntime.proofTone === 'live'}
			data-test="workspace-proof-pill"
			aria-label="Shared entrainment proof"
		>
			<span class="proof-label">EVS Proof</span>
			<strong>{sessionRuntime.proofScoreLabel}</strong>
			<small>{sessionRuntime.proofGradeLabel}</small>
		</a>

		<button
			type="button"
			class="command-btn"
			onclick={() => workspace.openPalette()}
			aria-label="Open command deck"
		>
			<span>Search surfaces</span>
			<kbd>Ctrl K</kbd>
		</button>

		<a href="/app/notifications" class="status-pill" aria-label="Open notification center">
			<span aria-hidden="true">🔔</span>
			<span>{unreadCount}</span>
		</a>

		<button
			type="button"
			class="icon-btn"
			onclick={toggleTheme}
			aria-label="Switch to {theme === 'dark' ? 'light' : 'dark'} theme"
		>
			{#if theme === 'dark'}
				<span aria-hidden="true">☼</span>
			{:else}
				<span aria-hidden="true">☾</span>
			{/if}
		</button>

		{#if auth.user}
			<div class="identity">
				<strong>{auth.user.display_name}</strong>
				<small>{tier.current.toUpperCase()}</small>
			</div>
		{/if}

		<button type="button" class="logout" onclick={logout}>Log out</button>
	</div>
</header>

<style>
	.topbar {
		height: var(--workspace-topbar-h, 4.5rem);
		padding: 0.85rem 1.25rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		border-bottom: 1px solid var(--border);
		background:
			linear-gradient(180deg, rgba(10, 14, 26, 0.96), rgba(10, 14, 26, 0.86));
		backdrop-filter: blur(18px);
		position: sticky;
		top: 0;
		z-index: 40;
	}

	.left,
	.actions {
		display: flex;
		align-items: center;
		gap: 0.85rem;
	}

	.route-meta {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.route-meta strong {
		font-size: 0.95rem;
	}

	.route-meta small {
		color: var(--text-muted);
		font-size: 0.76rem;
	}

	.kicker {
		color: var(--accent-cyan);
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}

	.icon-btn,
	.command-btn,
	.logout,
	.status-pill,
	.proof-pill {
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		min-height: 2.75rem;
	}

	.icon-btn,
	.logout {
		padding: 0.55rem 0.8rem;
		background: rgba(20, 26, 46, 0.68);
		color: var(--text-secondary);
	}

	.icon-btn:hover,
	.logout:hover {
		color: var(--text-primary);
		border-color: rgba(0, 212, 255, 0.35);
	}

	.command-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.6rem 0.9rem;
		background: rgba(20, 26, 46, 0.68);
		color: var(--text-secondary);
	}

	.command-btn:hover {
		border-color: rgba(124, 58, 237, 0.35);
		color: var(--text-primary);
	}

	.proof-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.5rem 0.8rem;
		background: rgba(20, 26, 46, 0.82);
		color: var(--text-primary);
	}

	.proof-pill:hover {
		text-decoration: none;
		border-color: rgba(0, 212, 255, 0.35);
	}

	.proof-pill strong {
		font-size: 0.92rem;
		font-variant-numeric: tabular-nums;
	}

	.proof-pill small,
	.proof-label {
		font-size: 0.68rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.proof-pill small {
		color: var(--text-muted);
	}

	.proof-label {
		color: var(--accent-cyan);
	}

	.proof-pill.verified {
		border-color: rgba(34, 197, 94, 0.38);
	}

	.proof-pill.live {
		border-color: rgba(0, 212, 255, 0.38);
	}

	kbd {
		padding: 0.15rem 0.4rem;
		border-radius: 0.4rem;
		background: rgba(255, 255, 255, 0.04);
		font-size: 0.72rem;
	}

	.status-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.55rem 0.7rem;
		background: rgba(20, 26, 46, 0.68);
		color: var(--text-secondary);
		text-decoration: none;
	}

	.identity {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.15rem;
	}

	.identity strong {
		font-size: 0.82rem;
	}

	.identity small {
		color: var(--text-muted);
		font-size: 0.68rem;
		letter-spacing: 0.08em;
	}

	.menu {
		display: none;
	}

	@media (max-width: 1024px) {
		.menu {
			display: inline-flex;
		}
	}

	@media (max-width: 860px) {
		.topbar {
			flex-direction: column;
			align-items: stretch;
			height: auto;
		}

		.left,
		.actions {
			justify-content: space-between;
			flex-wrap: wrap;
		}

		.command-btn {
			flex: 1 1 12rem;
			justify-content: space-between;
		}
	}

	@media (max-width: 560px) {
		.identity {
			display: none;
		}

		.command-btn span {
			display: none;
		}
	}
</style>
