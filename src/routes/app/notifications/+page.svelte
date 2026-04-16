<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Notification Center
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { collabMsgApi, notificationsApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;

	interface NotificationPrefs {
		browser: boolean;
		sound: boolean;
		vibration: boolean;
		sessionReminders: boolean;
		dailyReminders: boolean;
		achievementAlerts: boolean;
		biometricAlerts: boolean;
		coherenceThreshold: number;
	}

	const STORAGE_KEY = 'fluctara_notification_center';
	const TOGGLES: Array<{ key: keyof NotificationPrefs; label: string }> = [
		{ key: 'browser', label: 'Browser notifications' },
		{ key: 'sound', label: 'Sound alerts' },
		{ key: 'vibration', label: 'Vibration alerts' },
		{ key: 'sessionReminders', label: 'Session reminders' },
		{ key: 'dailyReminders', label: 'Daily reminders' },
		{ key: 'achievementAlerts', label: 'Achievement alerts' },
		{ key: 'biometricAlerts', label: 'Biometric alerts' }
	];

	function defaultPrefs(): NotificationPrefs {
		return {
			browser: true,
			sound: true,
			vibration: false,
			sessionReminders: true,
			dailyReminders: false,
			achievementAlerts: true,
			biometricAlerts: true,
			coherenceThreshold: 0.85
		};
	}

	let loading = $state(true);
	let refreshing = $state(false);
	let sending = $state(false);
	let prefsReady = $state(false);
	let unreadCount = $state(0);
	let permission = $state<NotificationPermission>('default');
	let notifications = $state<Entity[]>([]);
	let templates = $state<Entity[]>([]);
	let activeTemplate = $state('');
	let previewContext = $state('{"source":"notification-center","channel":"workspace"}');
	let testMessage = $state('Workspace status update');
	let messagePreferences = $state<Entity | null>(null);
	let prefs = $state<NotificationPrefs>(defaultPrefs());
	let lastSync = $state('');

	function templateIdOf(template: Entity): string {
		return String(template.template_id ?? template.id ?? template.slug ?? template.name ?? '');
	}

	function templateLabelOf(template: Entity): string {
		return String(template.title ?? template.name ?? template.template_id ?? templateIdOf(template));
	}

	function notificationIdOf(notification: Entity): string {
		return String(notification.id ?? notification.notification_id ?? '');
	}

	function notificationLabel(notification: Entity): string {
		return String(notification.message ?? notification.title ?? notification.template_id ?? 'Notification');
	}

	function notificationMeta(notification: Entity): string {
		const pieces = [
			notification.priority,
			notification.channel,
			notification.created_at ?? notification.createdAt,
			notification.source
		].filter(Boolean);
		return pieces.map((part) => String(part)).join(' • ');
	}

	function notificationBody(notification: Entity): string | null {
		const body = notification.body ?? notification.details ?? notification.description;
		return body ? String(body) : null;
	}

	function loadPrefs() {
		if (!browser) return;
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) {
				prefsReady = true;
				return;
			}
			const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
			prefs = {
				...defaultPrefs(),
				...parsed,
				coherenceThreshold: Number(parsed.coherenceThreshold ?? defaultPrefs().coherenceThreshold)
			};
		} catch {
			prefs = defaultPrefs();
		} finally {
			prefsReady = true;
		}
	}

	async function loadTemplates() {
		try {
			templates = await notificationsApi.templates();
			if (!activeTemplate && templates.length > 0) {
				activeTemplate = templateIdOf(templates[0]);
			}
		} catch {
			templates = [];
		}
	}

	async function refreshUnread() {
		const userId = auth.user?.id;
		if (!userId) {
			unreadCount = 0;
			return;
		}
		try {
			unreadCount = (await notificationsApi.unreadCount(userId)).count;
		} catch {
			unreadCount = 0;
		}
	}

	async function refreshNotifications() {
		const userId = auth.user?.id;
		if (!userId) {
			notifications = [];
			return;
		}
		try {
			notifications = await notificationsApi.list(userId, 30);
			lastSync = new Date().toISOString();
		} catch {
			notifications = [];
		}
	}

	async function loadMessagePreferences() {
		const userId = auth.user?.id;
		if (!userId) {
			messagePreferences = null;
			return;
		}
		try {
			messagePreferences = await collabMsgApi.notificationPreferences(userId);
		} catch {
			messagePreferences = null;
		}
	}

	async function refreshAll() {
		refreshing = true;
		try {
			await Promise.all([
				loadTemplates(),
				refreshUnread(),
				refreshNotifications(),
				loadMessagePreferences()
			]);
		} finally {
			refreshing = false;
			loading = false;
		}
	}

	async function sendPreview() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to test notification delivery', 'error');
			return;
		}
		if (!activeTemplate) {
			addToast('Choose a notification template', 'error');
			return;
		}

		sending = true;
		try {
			let context: Record<string, unknown> = {};
			try {
				context = JSON.parse(previewContext) as Record<string, unknown>;
			} catch {
				context = { raw_context: previewContext };
			}
			context.preview_message = testMessage;
			await notificationsApi.send(userId, activeTemplate, context);
			addToast('Notification sent', 'success');
			await Promise.all([refreshNotifications(), refreshUnread()]);
		} catch {
			addToast('Notification send failed', 'error');
		} finally {
			sending = false;
		}
	}

	async function markRead(notificationId: string) {
		try {
			await notificationsApi.markRead(notificationId);
			notifications = notifications.map((notification) =>
				notificationIdOf(notification) === notificationId ? { ...notification, read: true } : notification
			);
			await refreshUnread();
		} catch {
			addToast('Unable to mark notification read', 'error');
		}
	}

	async function dismiss(notificationId: string) {
		try {
			await notificationsApi.dismiss(notificationId);
			notifications = notifications.filter((notification) => notificationIdOf(notification) !== notificationId);
			await refreshUnread();
		} catch {
			addToast('Unable to dismiss notification', 'error');
		}
	}

	async function markAllRead() {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			await notificationsApi.markAllRead(userId);
			notifications = notifications.map((notification) => ({ ...notification, read: true }));
			unreadCount = 0;
			addToast('All notifications marked read', 'success');
		} catch {
			addToast('Unable to mark all notifications read', 'error');
		}
	}

	async function dismissRead() {
		const readable = notifications.filter((notification) => Boolean(notification.read));
		if (readable.length === 0) {
			addToast('No read notifications to dismiss', 'info');
			return;
		}
		try {
			await Promise.all(readable.map((notification) => notificationsApi.dismiss(notificationIdOf(notification))));
			notifications = notifications.filter((notification) => !Boolean(notification.read));
			await refreshUnread();
			addToast('Read notifications dismissed', 'success');
		} catch {
			addToast('Unable to dismiss read notifications', 'error');
		}
	}

	async function toggleBrowserNotifications(enabled: boolean) {
		if (!browser || !('Notification' in window)) {
			prefs.browser = false;
			addToast('Browser notifications are not supported', 'error');
			return;
		}

		if (enabled && Notification.permission !== 'granted') {
			permission = await Notification.requestPermission();
			prefs.browser = permission === 'granted';
			addToast(permission === 'granted' ? 'Browser notifications enabled' : 'Browser notifications blocked', permission === 'granted' ? 'success' : 'info');
			return;
		}

		prefs.browser = enabled && Notification.permission === 'granted';
		permission = Notification.permission;
	}

	function togglePref(key: keyof NotificationPrefs) {
		prefs = { ...prefs, [key]: !prefs[key] } as NotificationPrefs;
	}

	onMount(async () => {
		loadPrefs();
		if (browser && 'Notification' in window) {
			permission = Notification.permission;
		}

		if (!auth.user?.id) {
			loading = false;
			return;
		}

		await refreshAll();
	});

	$effect(() => {
		if (!browser || !prefsReady) return;
		localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
	});
</script>

<svelte:head>
	<title>Notification Center — Fluctara</title>
</svelte:head>

<div class="page" data-test="notification-center">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone notification-system parity</p>
			<h1>Notification Center</h1>
			<p class="lede">
				Track unread delivery, test templates, and manage the local reminder and delivery surface.
			</p>
			<div class="hero-links">
				<a href="/app/messages"><Button variant="secondary">Messages</Button></a>
				<a href="/app/alerts"><Button variant="secondary">Alerts</Button></a>
				<a href="/app/sync"><Button variant="secondary">Sync Center</Button></a>
				<a href="/app/settings"><Button variant="secondary">Settings</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={unreadCount > 0 ? 'warning' : 'success'}>{unreadCount} unread</Badge>
			<Badge variant={permission === 'granted' ? 'success' : 'default'}>{permission}</Badge>
			<Button variant="primary" onclick={markAllRead} disabled={unreadCount === 0}>Mark all read</Button>
			<Button variant="secondary" onclick={dismissRead}>Dismiss read</Button>
			<Button variant="ghost" onclick={refreshAll} loading={refreshing}>Refresh</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="metric">
					<p class="eyebrow">Inbox</p>
					<h2>{notifications.length}</h2>
					<p>Notification entries retrieved from the REST surface.</p>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<p class="eyebrow">Unread</p>
					<h2>{unreadCount}</h2>
					<p>Unread count mirrored from the notification service.</p>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<p class="eyebrow">Templates</p>
					<h2>{templates.length}</h2>
					<p>Templates available for preview and test delivery.</p>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<p class="eyebrow">Message prefs</p>
					<h2>{messagePreferences ? 'Loaded' : 'Unavailable'}</h2>
					<p>{messagePreferences ? 'Message notification preferences are available.' : 'No collaboration notification preference payload returned.'}</p>
				</div>
			</Card>
		</section>

		<section class="columns">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Notification delivery</h2>
						<span class="muted">{lastSync ? `Last sync ${new Date(lastSync).toLocaleTimeString()}` : 'Not synced yet'}</span>
					</div>
					<div class="form">
						<label>
							<span>Template</span>
							<select bind:value={activeTemplate}>
								{#each templates as template}
									<option value={templateIdOf(template)}>{templateLabelOf(template)}</option>
								{/each}
							</select>
						</label>
						<label>
							<span>Test message</span>
							<input bind:value={testMessage} />
						</label>
						<label>
							<span>Preview context</span>
							<textarea bind:value={previewContext} rows="5"></textarea>
						</label>
						<div class="actions">
							<Button variant="primary" onclick={sendPreview} loading={sending}>Send test notification</Button>
							{#if browser && 'Notification' in window}
								<Button variant="secondary" onclick={() => toggleBrowserNotifications(!prefs.browser)}>
									{prefs.browser ? 'Disable browser notifications' : 'Enable browser notifications'}
								</Button>
							{/if}
						</div>
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Local reminder settings</h2>
						<span class="muted">Stored in browser storage</span>
					</div>
					<div class="toggles">
						{#each TOGGLES as toggle}
							<label class="toggle-row">
								<input type="checkbox" checked={prefs[toggle.key] as boolean} onchange={() => togglePref(toggle.key)} />
								<span>{toggle.label}</span>
							</label>
						{/each}
						<label class="threshold-row">
							<span>Coherence threshold</span>
							<input type="range" min="0.5" max="1" step="0.01" bind:value={prefs.coherenceThreshold} />
							<strong>{prefs.coherenceThreshold.toFixed(2)}</strong>
						</label>
					</div>
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="panel-head">
				<h2>Inbox</h2>
				<div class="inline-actions">
					<a href="/app/messages"><Button variant="ghost" size="sm">Message prefs</Button></a>
					<a href="/app/alerts"><Button variant="ghost" size="sm">Alerts</Button></a>
					<a href="/app/sync"><Button variant="ghost" size="sm">Sync</Button></a>
				</div>
			</div>
			{#if notifications.length > 0}
				<div class="list">
					{#each notifications as notification}
						<Card hover={true}>
							<div class="notification-row">
								<div class="notification-copy">
									<div class="notification-head">
										<strong>{notificationLabel(notification)}</strong>
										{#if !notification.read}
											<Badge variant="warning">Unread</Badge>
										{/if}
									</div>
									<p>{notificationMeta(notification)}</p>
									{#if notificationBody(notification)}
										<small>{notificationBody(notification)}</small>
									{/if}
								</div>
								<div class="notification-actions">
									<Button variant="ghost" size="sm" onclick={() => markRead(notificationIdOf(notification))}>Mark read</Button>
									<Button variant="ghost" size="sm" onclick={() => dismiss(notificationIdOf(notification))}>Dismiss</Button>
								</div>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No notifications available.</div></Card>
			{/if}
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1180px; }
	.hero {
		padding: 1.5rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, .muted, p, small { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.metric { padding: 1rem; }
	.columns { display: grid; grid-template-columns: 1.2fr 1fr; gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.85rem; }
	.panel-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.form { display: flex; flex-direction: column; gap: 0.75rem; }
	label { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.875rem; color: var(--text-secondary); }
	select, input, textarea {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		color: var(--text-primary);
		border-radius: var(--radius-md);
		padding: 0.65rem 0.8rem;
	}
	textarea { resize: vertical; }
	.actions, .inline-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.toggles { display: flex; flex-direction: column; gap: 0.65rem; }
	.toggle-row {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		font-size: 0.875rem;
		color: var(--text-secondary);
	}
	.toggle-row input { accent-color: var(--accent-cyan); }
	.threshold-row {
		display: grid;
		grid-template-columns: 1fr minmax(120px, 1.4fr) auto;
		align-items: center;
		gap: 0.75rem;
		font-size: 0.875rem;
	}
	.threshold-row strong { font-variant-numeric: tabular-nums; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.notification-row { padding: 1rem; display: flex; justify-content: space-between; gap: 1rem; }
	.notification-copy { display: flex; flex-direction: column; gap: 0.35rem; }
	.notification-head { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
	.notification-actions { display: flex; gap: 0.5rem; align-items: flex-start; flex-wrap: wrap; justify-content: flex-end; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 900px) {
		.columns { grid-template-columns: 1fr; }
	}
	@media (max-width: 768px) {
		.hero, .notification-row, .panel-head, .threshold-row {
			grid-template-columns: 1fr;
			flex-direction: column;
			align-items: flex-start;
		}
		.hero-actions { justify-content: flex-start; }
		.notification-actions { justify-content: flex-start; }
	}
</style>
