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

	interface ServerPrefsForm {
		digestFrequency: string;
		enabledChannels: string;
		quietHoursStart: string;
		quietHoursEnd: string;
		mutedCategories: string;
	}

	interface RuleDraft {
		name: string;
		metric: string;
		operator: string;
		threshold: string;
		templateId: string;
		channels: string;
		priority: string;
		cooldownMinutes: string;
		metricValues: string;
	}

	interface EscalationDraft {
		name: string;
		steps: string;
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
	let serverNotifications = $state<Entity[]>([]);
	let templates = $state<Entity[]>([]);
	let activeTemplate = $state('');
	let previewContext = $state('{"source":"notification-center","channel":"workspace"}');
	let testMessage = $state('Workspace status update');
	let messagePreferences = $state<Entity | null>(null);
	let notificationStats = $state<Entity | null>(null);
	let digestEntries = $state<Entity[]>([]);
	let serverPrefsRemote = $state<Entity | null>(null);
	let serverPrefsSaving = $state(false);
	let serverRules = $state<Entity[]>([]);
	let escalationPolicies = $state<Entity[]>([]);
	let prefs = $state<NotificationPrefs>(defaultPrefs());
	let serverPrefsForm = $state<ServerPrefsForm>({
		digestFrequency: 'daily',
		enabledChannels: 'in_app,email',
		quietHoursStart: '22:00',
		quietHoursEnd: '07:00',
		mutedCategories: ''
	});
	let ruleDraft = $state<RuleDraft>({
		name: 'High coherence threshold',
		metric: 'coherence',
		operator: 'gte',
		threshold: '0.85',
		templateId: '',
		channels: 'in_app',
		priority: 'high',
		cooldownMinutes: '60',
		metricValues: '{"coherence":0.9}'
	});
	let escalationDraft = $state<EscalationDraft>({
		name: 'Coherence escalation',
		steps: '[{"channel":"in_app","delay_minutes":0},{"channel":"email","delay_minutes":30}]'
	});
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

	function listToText(value: unknown): string {
		if (Array.isArray(value)) return value.map((entry) => String(entry)).join(',');
		return value ? String(value) : '';
	}

	function textToList(value: string): string[] {
		return value
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean);
	}

	function scalarEntries(record: Entity | null): Array<{ key: string; value: string }> {
		if (!record) return [];
		return Object.entries(record)
			.filter(([, value]) =>
				['string', 'number', 'boolean'].includes(typeof value) || Array.isArray(value)
			)
			.map(([key, value]) => ({ key, value: listToText(value) }));
	}

	function hydrateServerPrefs(record: Entity | null) {
		serverPrefsRemote = record;
		serverPrefsForm = {
			digestFrequency: String(record?.digest_frequency ?? record?.digestFrequency ?? 'daily'),
			enabledChannels: listToText(record?.enabled_channels ?? record?.enabledChannels ?? ['in_app']),
			quietHoursStart: String(record?.quiet_hours_start ?? record?.quietHoursStart ?? '22:00'),
			quietHoursEnd: String(record?.quiet_hours_end ?? record?.quietHoursEnd ?? '07:00'),
			mutedCategories: listToText(record?.muted_categories ?? record?.mutedCategories ?? [])
		};
	}

	function ruleIdOf(rule: Entity): string {
		return String(rule.rule_id ?? rule.id ?? '');
	}

	function ruleNameOf(rule: Entity): string {
		return String(rule.name ?? rule.rule_name ?? rule.id ?? 'Alert rule');
	}

	function ruleStatusOf(rule: Entity): string {
		return String(rule.status ?? 'active');
	}

	function ruleMetricOf(rule: Entity): string {
		const conditions = rule.conditions;
		const first = Array.isArray(conditions) && conditions.length > 0 ? conditions[0] as Entity : null;
		return String(rule.metric ?? first?.metric ?? 'No metric');
	}

	function ruleOperatorOf(rule: Entity): string {
		const conditions = rule.conditions;
		const first = Array.isArray(conditions) && conditions.length > 0 ? conditions[0] as Entity : null;
		return String(rule.operator ?? first?.operator ?? 'gte');
	}

	function ruleThresholdOf(rule: Entity): string {
		const conditions = rule.conditions;
		const first = Array.isArray(conditions) && conditions.length > 0 ? conditions[0] as Entity : null;
		return String(rule.threshold ?? first?.threshold ?? '');
	}

	function rulePriorityOf(rule: Entity): string {
		return String(rule.priority ?? '');
	}

	function policyNameOf(policy: Entity): string {
		return String(policy.name ?? policy.policy_name ?? policy.id ?? 'Policy');
	}

	function policyStatusOf(policy: Entity): string {
		return String(policy.status ?? policy.enabled ?? 'active');
	}

	function policyStepsOf(policy: Entity): string {
		return String(policy.steps ? JSON.stringify(policy.steps) : '');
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
			serverNotifications = [];
			return;
		}
		try {
			notifications = await notificationsApi.userNotifications(userId, undefined, 30);
			serverNotifications = notifications;
			lastSync = new Date().toISOString();
		} catch {
			try {
				notifications = await notificationsApi.list(userId, 30);
				serverNotifications = notifications;
				lastSync = new Date().toISOString();
			} catch {
				notifications = [];
				serverNotifications = [];
			}
		}
	}

	async function refreshNotificationStats() {
		const userId = auth.user?.id;
		if (!userId) {
			notificationStats = null;
			return;
		}
		try {
			notificationStats = await notificationsApi.userStats(userId);
		} catch {
			notificationStats = null;
		}
	}

	async function refreshDigest() {
		const userId = auth.user?.id;
		if (!userId) {
			digestEntries = [];
			return;
		}
		try {
			digestEntries = await notificationsApi.digest(userId);
		} catch {
			digestEntries = [];
		}
	}

	async function refreshServerPrefs() {
		const userId = auth.user?.id;
		if (!userId) {
			serverPrefsRemote = null;
			return;
		}
		try {
			const record = await notificationsApi.preferences(userId);
			hydrateServerPrefs(record);
		} catch {
			serverPrefsRemote = null;
		}
	}

	async function refreshRules() {
		const userId = auth.user?.id;
		if (!userId) {
			serverRules = [];
			return;
		}
		try {
			serverRules = await notificationsApi.rules(userId);
		} catch {
			serverRules = [];
		}
	}

	async function refreshEscalations() {
		try {
			escalationPolicies = await notificationsApi.escalation();
		} catch {
			escalationPolicies = [];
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
				loadMessagePreferences(),
				refreshNotificationStats(),
				refreshDigest(),
				refreshServerPrefs(),
				refreshRules(),
				refreshEscalations()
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
			serverNotifications = serverNotifications.map((notification) =>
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
			serverNotifications = serverNotifications.filter((notification) => notificationIdOf(notification) !== notificationId);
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
			serverNotifications = serverNotifications.map((notification) => ({ ...notification, read: true }));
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
			serverNotifications = serverNotifications.filter((notification) => !Boolean(notification.read));
			await refreshUnread();
			addToast('Read notifications dismissed', 'success');
		} catch {
			addToast('Unable to dismiss read notifications', 'error');
		}
	}

	async function saveServerPrefs() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to save notification preferences', 'error');
			return;
		}
		serverPrefsSaving = true;
		try {
			const payload = {
				digest_frequency: serverPrefsForm.digestFrequency || null,
				enabled_channels: textToList(serverPrefsForm.enabledChannels),
				quiet_hours_start: serverPrefsForm.quietHoursStart || null,
				quiet_hours_end: serverPrefsForm.quietHoursEnd || null,
				muted_categories: textToList(serverPrefsForm.mutedCategories)
			};
			const record = await notificationsApi.setPreferences(userId, payload);
			hydrateServerPrefs(record);
			addToast('Notification preferences saved', 'success');
		} catch {
			addToast('Unable to save notification preferences', 'error');
		} finally {
			serverPrefsSaving = false;
		}
	}

	async function createRule() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to manage alert rules', 'error');
			return;
		}
		try {
			let metricValues: Record<string, number> = {};
			try {
				metricValues = JSON.parse(ruleDraft.metricValues) as Record<string, number>;
			} catch {
				metricValues = {};
			}
			const rule = await notificationsApi.createRule({
				name: ruleDraft.name,
				owner_id: userId,
				conditions: [
					{
						metric: ruleDraft.metric,
						operator: ruleDraft.operator,
						threshold: Number(ruleDraft.threshold)
					}
				],
				template_id: ruleDraft.templateId || null,
				channels: textToList(ruleDraft.channels),
				priority: ruleDraft.priority,
				cooldown_minutes: Number(ruleDraft.cooldownMinutes)
			});
			serverRules = [rule, ...serverRules];
			if (Object.keys(metricValues).length > 0) {
				await notificationsApi.evaluateRule(String(rule.rule_id ?? rule.id ?? ''), metricValues);
			}
			addToast('Alert rule created', 'success');
			await refreshRules();
		} catch {
			addToast('Unable to create alert rule', 'error');
		}
	}

	async function pauseRule(ruleId: string) {
		try {
			await notificationsApi.pauseRule(ruleId);
			await refreshRules();
			addToast('Rule paused', 'success');
		} catch {
			addToast('Unable to pause rule', 'error');
		}
	}

	async function resumeRule(ruleId: string) {
		try {
			await notificationsApi.resumeRule(ruleId);
			await refreshRules();
			addToast('Rule resumed', 'success');
		} catch {
			addToast('Unable to resume rule', 'error');
		}
	}

	async function evaluateRule(ruleId: string) {
		let metricValues: Record<string, number> = {};
		try {
			metricValues = JSON.parse(ruleDraft.metricValues) as Record<string, number>;
		} catch {
			metricValues = {};
		}
		try {
			const result = await notificationsApi.evaluateRule(ruleId, metricValues);
			addToast(Boolean(result.triggered) ? 'Rule evaluated and triggered' : 'Rule evaluated', 'success');
			await refreshNotifications();
		} catch {
			addToast('Unable to evaluate rule', 'error');
		}
	}

	async function createEscalationPolicy() {
		try {
			const steps = JSON.parse(escalationDraft.steps) as Record<string, unknown>[];
			await notificationsApi.createEscalation(escalationDraft.name, steps);
			await refreshEscalations();
			addToast('Escalation policy saved', 'success');
		} catch {
			addToast('Unable to save escalation policy', 'error');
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
				<a href="/app/cloud"><Button variant="secondary">Cloud</Button></a>
				<a href="/app/privacy"><Button variant="secondary">Privacy</Button></a>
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
					<h2>{serverNotifications.length}</h2>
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
			<Card>
				<div class="metric">
					<p class="eyebrow">Server stats</p>
					<h2>{notificationStats ? 'Loaded' : 'Unavailable'}</h2>
					<p>{notificationStats ? 'Digest, delivery, and rule metrics are loaded from the server.' : 'No server notification stats returned.'}</p>
					<div class="kv-grid">
						{#each scalarEntries(notificationStats).slice(0, 6) as item}
							<div class="kv-item">
								<strong>{item.key}</strong>
								<span>{item.value}</span>
							</div>
						{/each}
					</div>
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

		<section class="columns">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Server digest</h2>
						<span class="muted">Fetched from the alerting engine</span>
					</div>
					{#if digestEntries.length > 0}
						<div class="digest-list">
							{#each digestEntries as digest}
								<div class="digest-row">
									<strong>{notificationLabel(digest)}</strong>
									<p>{notificationMeta(digest)}</p>
									{#if notificationBody(digest)}
										<small>{notificationBody(digest)}</small>
									{/if}
								</div>
							{/each}
						</div>
					{:else}
						<div class="empty">No digest entries returned.</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Server preferences</h2>
						<Button variant="ghost" size="sm" onclick={saveServerPrefs} loading={serverPrefsSaving}>
							Save server prefs
						</Button>
					</div>
					<div class="form">
						<label>
							<span>Digest frequency</span>
							<select bind:value={serverPrefsForm.digestFrequency}>
								<option value="immediate">Immediate</option>
								<option value="hourly">Hourly</option>
								<option value="daily">Daily</option>
								<option value="weekly">Weekly</option>
								<option value="off">Off</option>
							</select>
						</label>
						<label>
							<span>Enabled channels</span>
							<input bind:value={serverPrefsForm.enabledChannels} placeholder="in_app,email,push" />
						</label>
						<div class="split">
							<label>
								<span>Quiet hours start</span>
								<input bind:value={serverPrefsForm.quietHoursStart} placeholder="22:00" />
							</label>
							<label>
								<span>Quiet hours end</span>
								<input bind:value={serverPrefsForm.quietHoursEnd} placeholder="07:00" />
							</label>
						</div>
						<label>
							<span>Muted categories</span>
							<input bind:value={serverPrefsForm.mutedCategories} placeholder="news,marketing" />
						</label>
						<div class="summary">
							<strong>Current server values</strong>
							<div class="summary-grid">
								{#each scalarEntries(serverPrefsRemote).slice(0, 6) as item}
									<div><span>{item.key}</span><small>{item.value}</small></div>
								{/each}
							</div>
						</div>
					</div>
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="panel-head">
				<h2>Alert rules</h2>
				<div class="inline-actions">
					<Button variant="ghost" size="sm" onclick={refreshRules}>Refresh rules</Button>
					<Button variant="ghost" size="sm" onclick={refreshEscalations}>Refresh escalations</Button>
				</div>
			</div>
			<Card>
				<div class="panel">
					<div class="form rule-form">
						<label>
							<span>Rule name</span>
							<input bind:value={ruleDraft.name} />
						</label>
						<div class="split">
							<label>
								<span>Metric</span>
								<input bind:value={ruleDraft.metric} />
							</label>
							<label>
								<span>Operator</span>
								<select bind:value={ruleDraft.operator}>
									<option value="gte">Greater than or equal</option>
									<option value="gt">Greater than</option>
									<option value="lte">Less than or equal</option>
									<option value="lt">Less than</option>
									<option value="eq">Equals</option>
								</select>
							</label>
						</div>
						<div class="split">
							<label>
								<span>Threshold</span>
								<input bind:value={ruleDraft.threshold} />
							</label>
							<label>
								<span>Cooldown minutes</span>
								<input bind:value={ruleDraft.cooldownMinutes} />
							</label>
						</div>
						<div class="split">
							<label>
								<span>Template ID</span>
								<input bind:value={ruleDraft.templateId} placeholder="optional" />
							</label>
							<label>
								<span>Channels</span>
								<input bind:value={ruleDraft.channels} placeholder="in_app,email" />
							</label>
						</div>
						<label>
							<span>Priority</span>
							<select bind:value={ruleDraft.priority}>
								<option value="low">Low</option>
								<option value="normal">Normal</option>
								<option value="high">High</option>
								<option value="critical">Critical</option>
							</select>
						</label>
						<label>
							<span>Metric values JSON</span>
							<textarea bind:value={ruleDraft.metricValues} rows="4"></textarea>
						</label>
						<div class="actions">
							<Button variant="primary" onclick={createRule}>Create rule</Button>
						</div>
					</div>
				</div>
			</Card>
			<div class="list">
				{#if serverRules.length > 0}
					{#each serverRules as rule}
						<Card hover={true}>
							<div class="notification-row">
								<div class="notification-copy">
									<div class="notification-head">
									<strong>{ruleNameOf(rule)}</strong>
										<Badge variant={ruleStatusOf(rule).toLowerCase() === 'paused' ? 'warning' : 'success'}>
											{ruleStatusOf(rule)}
										</Badge>
									</div>
									<p>{ruleMetricOf(rule)}</p>
									<small>
										{ruleOperatorOf(rule)}
										{ruleThresholdOf(rule)}
										{rulePriorityOf(rule) ? ` • ${rulePriorityOf(rule)}` : ''}
									</small>
								</div>
								<div class="notification-actions">
									<Button variant="ghost" size="sm" onclick={() => evaluateRule(ruleIdOf(rule))}>
										Evaluate
									</Button>
									<Button
										variant="ghost"
										size="sm"
										onclick={() => ruleStatusOf(rule).toLowerCase() === 'paused'
											? resumeRule(ruleIdOf(rule))
											: pauseRule(ruleIdOf(rule))}
									>
										{ruleStatusOf(rule).toLowerCase() === 'paused' ? 'Resume' : 'Pause'}
									</Button>
								</div>
							</div>
						</Card>
					{/each}
				{:else}
					<Card><div class="empty">No alert rules returned.</div></Card>
				{/if}
			</div>
		</section>

		<section class="block">
			<div class="panel-head">
				<h2>Escalation policies</h2>
				<Button variant="ghost" size="sm" onclick={createEscalationPolicy}>Save policy</Button>
			</div>
			<Card>
				<div class="panel">
					<div class="form">
						<label>
							<span>Policy name</span>
							<input bind:value={escalationDraft.name} />
						</label>
						<label>
							<span>Steps JSON</span>
							<textarea bind:value={escalationDraft.steps} rows="4"></textarea>
						</label>
					</div>
					<div class="summary">
						<strong>Configured policies</strong>
						{#if escalationPolicies.length > 0}
							<div class="digest-list">
								{#each escalationPolicies as policy}
									<div class="digest-row">
										<strong>{policyNameOf(policy)}</strong>
										<p>{policyStatusOf(policy)}</p>
										<small>{policyStepsOf(policy)}</small>
									</div>
								{/each}
							</div>
						{:else}
							<div class="empty">No escalation policies returned.</div>
						{/if}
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
			{#if serverNotifications.length > 0}
				<div class="list">
					{#each serverNotifications as notification}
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
	.kv-grid {
		margin-top: 0.9rem;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 0.5rem;
	}
	.kv-item {
		padding: 0.65rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.kv-item strong {
		font-size: 0.78rem;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.kv-item span { font-variant-numeric: tabular-nums; }
	.columns { display: grid; grid-template-columns: 1.2fr 1fr; gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.85rem; }
	.panel-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.form { display: flex; flex-direction: column; gap: 0.75rem; }
	.split {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}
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
	.summary {
		padding: 0.8rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.summary-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 0.5rem;
	}
	.summary-grid div {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.6rem 0.7rem;
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		border: 1px solid var(--border);
	}
	.summary-grid span { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); }
	.summary-grid small { color: var(--text-primary); }
	.digest-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.digest-row {
		padding: 0.85rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.digest-row strong { font-size: 0.92rem; }
	.digest-row p { margin: 0; }
	.rule-form { width: 100%; }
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
