<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sync Center
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { mobilePwaApi, syncApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;
	type QuickPreset = { id: string; name: string; duration: number; goal: string; description: string };

	const relatedSurfaces = [
		{ href: '/app/cloud', label: 'Cloud Suite' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/mobile-pwa', label: 'Mobile PWA' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/research', label: 'Research' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	const OFFLINE_QUEUE_KEY = 'fluctara:sync-offline-queue';

	let loading = $state(true);
	let refreshing = $state('');
	let error = $state('');
	let connected = $state(false);
	let backups = $state<Entity[]>([]);
	let sharedProtocols = $state<Entity[]>([]);
	let mobileManifest = $state<Entity | null>(null);
	let mobileHealth = $state<Entity | null>(null);
	let mobileConfig = $state<Entity | null>(null);
	let quickSessions = $state<QuickPreset[]>([]);
	let queuedProtocols = $state<string[]>([]);
	let online = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);
	let installState = $state<'checking' | 'available' | 'installed' | 'unavailable'>('checking');
	let deviceId = $state(auth.user?.id ? `mobile-${auth.user.id}` : 'mobile');
	let platform = $state('web');
	let pushToken = $state('');
	let shareName = $state('My Protocol');
	let shareDescription = $state('Created from the Fluctara sync center.');
	let shareGoal = $state('focus');
	let shareParams = $state('{"beat_frequency":10,"duration":1200}');
	let shareTags = $state('focus, starter');
	let backupSessionId = $state(`sync-${Date.now()}`);
	let backupPayload = $state('{"state":"ready"}');
	let restoreId = $state('');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Sync request failed';
	}

	function userId(): string {
		return auth.user?.id ?? '';
	}

	function loadOfflineQueue() {
		if (typeof localStorage === 'undefined') return [];
		try {
			const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
			return raw ? (JSON.parse(raw) as string[]) : [];
		} catch {
			return [];
		}
	}

	function persistOfflineQueue() {
		if (typeof localStorage === 'undefined') return;
		localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queuedProtocols));
	}

	function enqueueProtocol(id: string) {
		if (queuedProtocols.includes(id)) return;
		queuedProtocols = [...queuedProtocols, id];
		persistOfflineQueue();
		addToast(`Queued ${id} for offline sync`, 'info');
	}

	function dequeueProtocol(id: string) {
		queuedProtocols = queuedProtocols.filter((entry) => entry !== id);
		persistOfflineQueue();
	}

	async function loadPage() {
		loading = true;
		error = '';
		try {
			const [manifestResult, healthResult, configResult, quickResult, backupsResult, browseResult] = await Promise.allSettled([
				mobilePwaApi.manifest(),
				mobilePwaApi.health(),
				mobilePwaApi.config(),
				mobilePwaApi.quickSessions(),
				userId() ? syncApi.backups(userId()) : Promise.resolve([]),
				syncApi.browse()
			]);
			if (manifestResult.status === 'fulfilled') mobileManifest = manifestResult.value as Entity;
			if (healthResult.status === 'fulfilled') mobileHealth = healthResult.value as Entity;
			if (configResult.status === 'fulfilled') mobileConfig = configResult.value as Entity;
			if (quickResult.status === 'fulfilled') quickSessions = (quickResult.value as Entity).presets as QuickPreset[] ?? [];
			if (backupsResult.status === 'fulfilled') backups = backupsResult.value as Entity[];
			if (browseResult.status === 'fulfilled') sharedProtocols = browseResult.value as Entity[];
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			connected = Boolean(userId());
			loading = false;
		}
	}

	async function shareProtocol() {
		error = '';
		try {
			await syncApi.share({
				user_id: userId() || 'guest',
				name: shareName,
				description: shareDescription,
				goal: shareGoal,
				parameters: JSON.parse(shareParams),
				tags: shareTags.split(',').map((tag) => tag.trim()).filter(Boolean)
			});
			sharedProtocols = await syncApi.browse();
			addToast('Protocol shared to cloud sync', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function rateProtocol(protocolId: string) {
		error = '';
		try {
			await syncApi.rate({ protocol_id: protocolId, rating: 5, user_id: userId() || 'guest' });
			addToast('Protocol rated', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function backupSession() {
		error = '';
		try {
			await syncApi.backup({
				user_id: userId() || 'guest',
				session_id: backupSessionId,
				data: JSON.parse(backupPayload)
			});
			backups = await syncApi.backups(userId() || 'guest');
			addToast('Backup created', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function restoreBackup() {
		if (!restoreId.trim()) return;
		error = '';
		try {
			await syncApi.restore(restoreId.trim());
			addToast('Backup restored', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function registerDevice() {
		error = '';
		try {
			await mobilePwaApi.registerDevice(deviceId, platform, pushToken || undefined);
			addToast('Device registered for mobile sync', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function installPwa() {
		addToast('Open the browser install prompt to add the app', 'info');
	}

	onMount(() => {
		queuedProtocols = loadOfflineQueue();
		void loadPage();
		window.addEventListener('online', () => { online = true; });
		window.addEventListener('offline', () => { online = false; });
		return () => {
			window.removeEventListener('online', () => { online = true; });
			window.removeEventListener('offline', () => { online = false; });
		};
	});
</script>

<svelte:head>
	<title>Sync Center — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone cloud and offline sync</p>
			<h1>Sync Center</h1>
			<p class="lede">Cloud backups, offline queueing, protocol sharing, and mobile/PWA readiness in one surface.</p>
			<div class="quick-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={online ? 'success' : 'warning'}>{online ? 'online' : 'offline'}</Badge>
			<Badge variant={connected ? 'success' : 'default'}>{connected ? 'connected' : 'guest'}</Badge>
			<Button variant="primary" onclick={loadPage} loading={loading}>Refresh</Button>
		</div>
	</section>

	{#if error}
		<Card><p class="error">{error}</p></Card>
	{/if}

	<section class="grid">
		<Card hover={true}><div class="panel"><p class="eyebrow">Mobile manifest</p><strong>{mobileManifest ? 'Loaded' : 'Unavailable'}</strong><p>{mobileManifest ? String(mobileManifest.name ?? mobileManifest.short_name ?? '') : 'No manifest response.'}</p></div></Card>
		<Card hover={true}><div class="panel"><p class="eyebrow">Mobile health</p><strong>{mobileHealth ? 'Healthy' : 'Unavailable'}</strong><p>{mobileHealth ? String(mobileHealth.status ?? 'ready') : 'No PWA health response.'}</p></div></Card>
		<Card hover={true}><div class="panel"><p class="eyebrow">Shared protocols</p><strong>{sharedProtocols.length}</strong><p>Protocol browse feed mirrored from sync.</p></div></Card>
		<Card hover={true}><div class="panel"><p class="eyebrow">Backups</p><strong>{backups.length}</strong><p>Cloud backups available for restore.</p></div></Card>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Cloud sync</p>
				<h2>Protocol sharing</h2>
			</div>
			<p class="section-copy">This mirrors the standalone cloud panel: browse shared protocols, submit a new one, and rate what comes back.</p>
		</div>
		<div class="form-grid">
			<Card>
				<div class="stack">
					<Input label="Name" bind:value={shareName} />
					<Input label="Description" bind:value={shareDescription} />
					<Input label="Goal" bind:value={shareGoal} />
					<Input label="Parameters" bind:value={shareParams} />
					<Input label="Tags" bind:value={shareTags} />
					<Button variant="primary" onclick={shareProtocol}>Share protocol</Button>
				</div>
			</Card>
			<Card>
				<div class="stack">
					<h3>Shared protocol feed</h3>
					{#if sharedProtocols.length > 0}
						{#each sharedProtocols.slice(0, 6) as protocol}
							<div class="item-row">
								<div>
									<strong>{String(protocol.name ?? protocol.protocol_id ?? 'Protocol')}</strong>
									<p class="muted">{String(protocol.description ?? protocol.goal ?? '')}</p>
								</div>
								<Button variant="ghost" size="sm" onclick={() => rateProtocol(String(protocol.protocol_id ?? protocol.id ?? ''))}>Rate</Button>
							</div>
						{/each}
					{:else}
						<p class="muted">No shared protocols loaded yet.</p>
					{/if}
				</div>
			</Card>
		</div>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Offline sync</p>
				<h2>Queue and backup</h2>
			</div>
			<p class="section-copy">Offline protocol queueing is maintained locally, while backup/restore is delegated to the sync API.</p>
		</div>
		<div class="form-grid">
			<Card>
				<div class="stack">
					<Input label="Session ID" bind:value={backupSessionId} />
					<Input label="Backup payload" bind:value={backupPayload} />
					<Button variant="secondary" onclick={backupSession}>Create backup</Button>
					<Input label="Restore backup ID" bind:value={restoreId} />
					<Button variant="ghost" onclick={restoreBackup}>Restore backup</Button>
				</div>
			</Card>
			<Card>
				<div class="stack">
					<h3>Offline queue</h3>
					{#if queuedProtocols.length > 0}
						{#each queuedProtocols as protocolId}
							<div class="item-row">
								<strong>{protocolId}</strong>
								<Button variant="ghost" size="sm" onclick={() => dequeueProtocol(protocolId)}>Remove</Button>
							</div>
						{/each}
					{:else}
						<p class="muted">No offline items queued.</p>
					{/if}
					<div class="queue-actions">
						<Button variant="secondary" size="sm" onclick={() => enqueueProtocol(`protocol-${Date.now()}`)}>Queue protocol</Button>
						<Button variant="ghost" size="sm" onclick={() => persistOfflineQueue()}>Persist queue</Button>
					</div>
				</div>
			</Card>
		</div>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Mobile / PWA</p>
				<h2>Device readiness</h2>
			</div>
			<p class="section-copy">Install prompts, manifest health, quick sessions, and device registration are brought together here.</p>
		</div>
		<div class="form-grid">
			<Card>
				<div class="stack">
					<p class="muted">Install state: {installState}</p>
					<p class="muted">Config version: {String(mobileConfig?.version ?? 'n/a')}</p>
					<p class="muted">Quick presets: {quickSessions.length}</p>
					<Button variant="primary" onclick={installPwa}>Show install prompt</Button>
				</div>
			</Card>
			<Card>
				<div class="stack">
					<Input label="Device ID" bind:value={deviceId} />
					<Input label="Platform" bind:value={platform} />
					<Input label="Push token" bind:value={pushToken} />
					<Button variant="secondary" onclick={registerDevice}>Register device</Button>
				</div>
			</Card>
		</div>
	</section>
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1120px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; }
	h3 { margin-bottom: 0.25rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.quick-links, .hero-actions, .queue-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.grid, .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel, .stack { padding: 1rem; }
	.stack { display: flex; flex-direction: column; gap: 0.875rem; }
	.item-row { display: flex; justify-content: space-between; gap: 1rem; align-items: center; padding: 0.75rem 0; border-bottom: 1px solid var(--border); }
	.item-row:last-child { border-bottom: none; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.section-head { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-end; flex-wrap: wrap; }
	.section-copy { color: var(--text-secondary); max-width: 40rem; }
	.error { color: var(--accent-red); }
	@media (max-width: 768px) {
		.hero, .section-head, .item-row { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
	}
</style>
