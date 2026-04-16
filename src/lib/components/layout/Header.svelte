<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Header Component
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { notificationsApi } from '$lib/api/endpoints';
	import { WsChannel } from '$lib/api/ws';
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';

	let theme = $state<'dark' | 'light'>('dark');
	let unreadCount = $state(0);
	let notifOpen = $state(false);
	let notifications = $state<Record<string, unknown>[]>([]);
	let wsNotif: WsChannel | null = null;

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
			.then(r => { unreadCount = r.count; })
			.catch(() => {});

		wsNotif = new WsChannel('/ws/notifications');
		wsNotif.onmessage(msg => {
			if (msg.type === 'notification') {
				unreadCount++;
			} else if (msg.type === 'marked_read' || msg.type === 'dismissed') {
				if (unreadCount > 0) unreadCount--;
			} else if (msg.type === 'all_read') {
				unreadCount = 0;
			}
		});
		wsNotif.connect();
	});

	onDestroy(() => {
		wsNotif?.close();
	});

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.setAttribute('data-theme', theme);
		localStorage.setItem('fluctara_theme', theme);
	}

	async function toggleNotifications() {
		notifOpen = !notifOpen;
		if (notifOpen && auth.user) {
			try {
				notifications = await notificationsApi.list(auth.user.id, 10);
			} catch {
				notifications = [];
			}
		}
	}

	async function markAllRead() {
		if (!auth.user) return;
		try {
			await notificationsApi.markAllRead(auth.user.id);
			unreadCount = 0;
			notifications = notifications.map(n => ({ ...n, read: true }));
		} catch {}
	}

	function logout() {
		wsNotif?.close();
		auth.logout();
		tier.clear();
		goto('/auth?tab=login');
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

		<div class="notif-wrapper">
			<button
				class="notif-bell"
				onclick={toggleNotifications}
				aria-label="Notifications"
				title="Notifications"
			>
				<span aria-hidden="true">&#128276;</span>
				{#if unreadCount > 0}
					<span class="badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
				{/if}
			</button>

			{#if notifOpen}
				<div class="notif-dropdown">
					<div class="notif-header">
						<strong>Notifications</strong>
						<div class="notif-header-actions">
							<a class="open-center" href="/app/notifications">Open center</a>
							{#if unreadCount > 0}
								<button class="mark-read" onclick={markAllRead}>Mark all read</button>
							{/if}
						</div>
					</div>
					<div class="notif-list">
						{#each notifications.slice(0, 8) as notif}
							<div class="notif-item" class:unread={!notif.read}>
								<p class="notif-msg">{notif.message ?? notif.template_id ?? 'Notification'}</p>
								<span class="notif-time">{notif.created_at ?? ''}</span>
							</div>
						{/each}
						{#if notifications.length === 0}
							<p class="notif-empty">No notifications</p>
						{/if}
					</div>
				</div>
			{/if}
		</div>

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
		gap: 0.75rem;
	}

	.name {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.theme-toggle, .notif-bell {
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
		position: relative;
	}

	.theme-toggle:hover { border-color: var(--accent-amber); color: var(--accent-amber); }
	.notif-bell:hover { border-color: var(--accent-cyan); color: var(--accent-cyan); }

	.notif-wrapper { position: relative; }

	.badge {
		position: absolute;
		top: 2px;
		right: 2px;
		background: var(--accent-red);
		color: white;
		font-size: 0.5625rem;
		font-weight: 700;
		padding: 0.0625rem 0.3125rem;
		border-radius: var(--radius-full);
		line-height: 1.2;
	}

	.notif-dropdown {
		position: absolute;
		top: 100%;
		right: 0;
		margin-top: 0.5rem;
		width: 320px;
		max-height: 400px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-md);
		z-index: 100;
		overflow: hidden;
	}

	.notif-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
		font-size: 0.875rem;
	}

	.notif-header-actions {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.mark-read {
		background: none;
		border: none;
		color: var(--accent-cyan);
		font-size: 0.75rem;
		cursor: pointer;
	}

	.open-center {
		color: var(--accent-cyan);
		font-size: 0.75rem;
		text-decoration: none;
	}

	.notif-list {
		overflow-y: auto;
		max-height: 320px;
	}

	.notif-item {
		padding: 0.625rem 1rem;
		border-bottom: 1px solid var(--border);
	}

	.notif-item:last-child { border: none; }

	.notif-item.unread {
		background: color-mix(in srgb, var(--accent-cyan) 5%, transparent);
	}

	.notif-msg { margin: 0; font-size: 0.8125rem; }
	.notif-time { font-size: 0.6875rem; color: var(--text-muted); }

	.notif-empty {
		text-align: center;
		padding: 2rem;
		color: var(--text-muted);
		font-size: 0.8125rem;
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

	.logout:hover { border-color: var(--accent-red); color: var(--accent-red); }

	@media (max-width: 768px) {
		.header { padding-left: 3.5rem; }
		.notif-dropdown { width: 280px; right: -2rem; }
	}
</style>
