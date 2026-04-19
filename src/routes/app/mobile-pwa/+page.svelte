<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Mobile PWA Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { mobilePwaApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	const relatedSurfaces = [
		{ href: '/app/onboarding', label: 'Onboarding' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/player', label: 'Session Runtime' },
		{ href: '/app/tenant', label: 'Tenant Console' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/developer', label: 'Developer' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group Session' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/cloud', label: 'Cloud Suite' },
		{ href: '/app/notifications', label: 'Notifications' },
		{ href: '/app/sync', label: 'Sync Center' },
	] as const;

	type ManifestEnvelope = {
		name: string;
		short_name: string;
		description: string;
		display: string;
		start_url: string;
		icons: Array<{ src: string; sizes: string; type: string }>;
	};

	type ConfigEnvelope = {
		version: string;
		api_version: string;
		features: Record<string, boolean>;
	};

	type HealthEnvelope = {
		status: string;
		timestamp: number;
		server_time: string;
	};

	type QuickPreset = {
		id: string;
		name: string;
		duration: number;
		goal: string;
		description: string;
	};

	type QuickSessionsEnvelope = {
		presets: QuickPreset[];
	};

	type RegisterDeviceEnvelope = {
		success: boolean;
		device_id: string;
		platform: string;
		push_token_registered: boolean;
	};

	type InstallPromptEvent = Event & {
		prompt: () => Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
	};

	const OFFLINE_PRESETS_KEY = 'fluctara:mobile-offline-presets';

	let manifestPreview = $state<ManifestEnvelope | null>(null);
	let config = $state<ConfigEnvelope | null>(null);
	let health = $state<HealthEnvelope | null>(null);
	let presets = $state<QuickPreset[]>([]);
	let queuedPresets = $state<string[]>([]);
	let registrationResult = $state<RegisterDeviceEnvelope | null>(null);
	let error = $state('');
	let loading = $state(true);
	let refreshing = $state(false);

	let online = $state(true);
	let swState = $state<'unsupported' | 'registering' | 'registered' | 'failed'>('registering');
	let installState = $state<'checking' | 'available' | 'installed' | 'unavailable'>('checking');
	let installPromptEvent = $state<InstallPromptEvent | null>(null);

	let deviceId = $state(auth.user?.id ? `mobile-${auth.user.id}` : 'mobile');
	let platform = $state('android');
	let pushToken = $state('');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Mobile app request failed';
	}

	function loadQueuedPresets() {
		if (typeof localStorage === 'undefined') return [];
		try {
			const raw = localStorage.getItem(OFFLINE_PRESETS_KEY);
			return raw ? (JSON.parse(raw) as string[]) : [];
		} catch {
			return [];
		}
	}

	function persistQueuedPresets() {
		if (typeof localStorage === 'undefined') return;
		localStorage.setItem(OFFLINE_PRESETS_KEY, JSON.stringify(queuedPresets));
	}

	function queuePreset(presetId: string) {
		if (queuedPresets.includes(presetId)) return;
		queuedPresets = [...queuedPresets, presetId];
		persistQueuedPresets();
	}

	async function loadMobileShell() {
		loading = true;
		error = '';
		try {
			const [manifestResult, configResult, healthResult, presetsResult] = await Promise.all([
				mobilePwaApi.manifest(),
				mobilePwaApi.config(),
				mobilePwaApi.health(),
				mobilePwaApi.quickSessions()
			]);
			manifestPreview = manifestResult as ManifestEnvelope;
			config = configResult as ConfigEnvelope;
			health = healthResult as HealthEnvelope;
			presets = ((presetsResult as QuickSessionsEnvelope).presets ?? []) as QuickPreset[];
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function refreshMobileShell() {
		refreshing = true;
		await loadMobileShell();
		refreshing = false;
	}

	async function ensureServiceWorker() {
		if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
			swState = 'unsupported';
			return;
		}
		swState = 'registering';
		try {
			await navigator.serviceWorker.register('/sw.js', { scope: '/' });
			await navigator.serviceWorker.ready;
			swState = 'registered';
		} catch {
			swState = 'failed';
		}
	}

	async function installApp() {
		if (!installPromptEvent) {
			installState = 'unavailable';
			return;
		}
		await installPromptEvent.prompt();
		const choice = await installPromptEvent.userChoice;
		installState = choice.outcome === 'accepted' ? 'installed' : 'available';
		installPromptEvent = null;
	}

	async function registerDevice() {
		if (!auth.user?.id) {
			error = 'Sign in to register a mobile device';
			return;
		}
		error = '';
		try {
			registrationResult = (await mobilePwaApi.registerDevice(
				deviceId,
				platform,
				pushToken.trim() || undefined
			)) as RegisterDeviceEnvelope;
			await loadMobileShell();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(() => {
		online = typeof navigator !== 'undefined' ? navigator.onLine : true;
		queuedPresets = loadQueuedPresets();

		const handleOnline = () => {
			online = true;
		};
		const handleOffline = () => {
			online = false;
		};
		const handleBeforeInstallPrompt = (event: Event) => {
			event.preventDefault();
			installPromptEvent = event as InstallPromptEvent;
			installState = 'available';
		};
		const handleInstalled = () => {
			installState = 'installed';
			installPromptEvent = null;
		};

		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
		window.addEventListener('appinstalled', handleInstalled);

		if (window.matchMedia('(display-mode: standalone)').matches) {
			installState = 'installed';
		} else {
			installState = 'unavailable';
		}

		void Promise.all([ensureServiceWorker(), loadMobileShell()]);

		return () => {
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('offline', handleOffline);
			window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
			window.removeEventListener('appinstalled', handleInstalled);
		};
	});
</script>

<svelte:head>
	<title>Mobile App — Fluctara</title>
</svelte:head>

<div class="page">
	<div class="page-header">
		<div>
			<h2>Mobile App</h2>
			<p class="lead">
				Installable mobile shell backed by the standalone-compatible `/api/v3/mobile-pwa/*` contract, with offline readiness, device registration, and quick-session presets.
			</p>
		</div>
		<Button variant="secondary" onclick={refreshMobileShell} loading={loading || refreshing}>
			{#snippet children()}Refresh mobile shell{/snippet}
		</Button>
	</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
	</div>

	{#if error}
		<Card>
			<p class="error">{error}</p>
		</Card>
	{/if}

	<div class="hero-grid">
		<Card>
			<p class="eyebrow">Connectivity</p>
			<p class="metric">{online ? 'online' : 'offline'}</p>
			<p class="muted">Realtime state from browser connectivity events.</p>
		</Card>
		<Card>
			<p class="eyebrow">Service Worker</p>
			<p class="metric pwa-state">{swState}</p>
			<p class="muted">Install shell and offline fallback are handled through `/sw.js`.</p>
		</Card>
		<Card>
			<p class="eyebrow">Installability</p>
			<p class="metric">{installState}</p>
			<p class="muted">{queuedPresets.length} preset{queuedPresets.length === 1 ? '' : 's'} queued for offline use.</p>
		</Card>
	</div>

	<div class="content-grid">
		<Card>
			<h3>Install Shell</h3>
			<div class="stack">
				<p class="muted">
					The app now exposes a real web manifest and service worker. Use the install button when the browser surfaces the prompt.
				</p>
				<Button variant="primary" onclick={installApp} disabled={installState !== 'available'}>
					{#snippet children()}Install app{/snippet}
				</Button>
				<div class="kv-list">
					<div class="kv"><span>Manifest</span><strong>{manifestPreview?.short_name ?? 'loading'}</strong></div>
					<div class="kv"><span>Display mode</span><strong>{manifestPreview?.display ?? 'n/a'}</strong></div>
					<div class="kv"><span>Start URL</span><strong>{manifestPreview?.start_url ?? 'n/a'}</strong></div>
				</div>
			</div>
		</Card>

		<Card>
			<h3>Backend Mobile Config</h3>
			{#if config}
				<div class="feature-grid">
					{#each Object.entries(config.features) as [feature, enabled]}
						<div class="feature-card">
							<span>{feature.replaceAll('_', ' ')}</span>
							<strong>{enabled ? 'enabled' : 'disabled'}</strong>
						</div>
					{/each}
				</div>
				<p class="muted">API version {config.api_version} · config {config.version}</p>
			{:else}
				<p class="muted">Loading mobile configuration.</p>
			{/if}
		</Card>

		<Card>
			<h3>Health</h3>
			<div class="kv-list">
				<div class="kv"><span>Status</span><strong>{health?.status ?? 'loading'}</strong></div>
				<div class="kv"><span>Server time</span><strong>{health?.server_time ?? 'n/a'}</strong></div>
				<div class="kv"><span>Timestamp</span><strong>{health ? String(health.timestamp) : 'n/a'}</strong></div>
			</div>
		</Card>

		<Card>
			<h3>Register Device</h3>
			<form class="stack" onsubmit={(event) => {
				event.preventDefault();
				void registerDevice();
			}}>
				<Input label="Device ID" bind:value={deviceId} placeholder="mobile-user-device" />
				<label class="field">
					<span class="label">Platform</span>
					<select bind:value={platform}>
						<option value="android">android</option>
						<option value="ios">ios</option>
						<option value="web">web</option>
					</select>
				</label>
				<Input label="Push token" bind:value={pushToken} placeholder="optional_push_token" />
				<Button variant="primary">
					{#snippet children()}Register device{/snippet}
				</Button>
			</form>
			{#if registrationResult}
				<div class="registration-result">
					<p class="alert-title">Registration successful</p>
					<p class="muted">Device: {registrationResult.device_id}</p>
					<p class="muted">Push token stored: {registrationResult.push_token_registered ? 'yes' : 'no'}</p>
				</div>
			{/if}
		</Card>

		<div class="mobile-preset-column">
			<Card>
				<h3>Quick Sessions</h3>
				{#if presets.length}
					<div class="preset-list">
						{#each presets as preset}
							<div class="preset-card">
								<div>
									<p class="alert-title">{preset.name}</p>
									<p class="muted">{preset.description}</p>
									<p class="muted">{Math.round(preset.duration / 60)} min · goal: {preset.goal}</p>
								</div>
								<Button variant="secondary" onclick={() => queuePreset(preset.id)} disabled={queuedPresets.includes(preset.id)}>
									{#snippet children()}{queuedPresets.includes(preset.id) ? 'Queued' : 'Queue offline'}{/snippet}
								</Button>
							</div>
						{/each}
					</div>
				{:else}
					<p class="muted">No quick-session presets returned.</p>
				{/if}
			</Card>
		</div>
	</div>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.page-header h2 {
		margin: 0 0 0.35rem;
	}

	.header-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.lead {
		margin: 0;
		color: var(--text-secondary);
		max-width: 72ch;
	}

	.hero-grid,
	.content-grid,
	.feature-grid {
		display: grid;
		gap: 1rem;
	}

	.hero-grid {
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	}

	.content-grid {
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		align-items: start;
	}

	.feature-grid {
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
	}

	.stack,
	.kv-list,
	.preset-list {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}

	.eyebrow,
	.label {
		margin: 0;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.metric {
		margin: 0.35rem 0 0;
		font-size: clamp(1.9rem, 3vw, 2.4rem);
		font-weight: 700;
	}

	.muted {
		margin: 0;
		color: var(--text-secondary);
	}

	.error {
		margin: 0;
		color: var(--accent-red, #ef4444);
	}

	.kv,
	.feature-card,
	.registration-result,
	.preset-card {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.8rem 0.95rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 78%, transparent);
	}

	.feature-card,
	.registration-result,
	.preset-card {
		flex-direction: column;
		align-items: flex-start;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.field select {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-secondary);
		color: inherit;
	}

	.alert-title {
		margin: 0;
		font-weight: 700;
	}

	.mobile-preset-column {
		grid-column: 1 / -1;
	}

	@media (max-width: 720px) {
		.page-header {
			flex-direction: column;
		}
	}
</style>
