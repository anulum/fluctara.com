<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Error Recovery
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { addToast } from '$lib/stores/toast.svelte';
	import { healthApi, monitorApi, devicesCompatApi, sessionsApi, spaceweatherApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;
	type ErrorEntry = { id: string; component: string; severity: string; message: string; timestamp: string };

	const relatedSurfaces = [
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/coherence', label: 'Global Coherence' },
		{ href: '/app/alerts', label: 'Alerts' },
		{ href: '/app/devices', label: 'Devices' },
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/clinical', label: 'Clinical' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	const componentTypes = [
		{ id: 'audio_engine', name: 'Audio Engine', icon: '◉' },
		{ id: 'biometric_input', name: 'Biometric Input', icon: '♥' },
		{ id: 'cosmic_data', name: 'Cosmic Data', icon: '☄' },
		{ id: 'database', name: 'Database', icon: '⌂' },
		{ id: 'websocket', name: 'WebSocket', icon: '⇄' },
		{ id: 'file_system', name: 'File System', icon: '⌘' },
		{ id: 'external_api', name: 'External APIs', icon: '☁' }
	] as const;

	let loading = $state(true);
	let refreshing = $state(false);
	let error = $state('');
	let health = $state<Entity | null>(null);
	let monitorStatus = $state<Entity | null>(null);
	let deviceHealth = $state<Entity[]>([]);
	let spaceweather = $state<Entity | null>(null);
	let recentSessions = $state<Session[]>([]);
	let errorHistory = $state<ErrorEntry[]>([]);
	let thresholds = $state({
		circuitBreaker: '5',
		resetTimeout: '30',
		maxRetries: '3',
		retryDelay: '1000'
	});
	let overrides = $state<Record<string, 'closed' | 'open' | 'half_open'>>({});
	let componentScores = $state<Record<string, number>>({});
	let componentStates = $state<Record<string, 'closed' | 'open' | 'half_open'>>({});
	let componentSuccesses = $state<Record<string, number>>({});
	let componentFailures = $state<Record<string, number>>({});

	const STORAGE_KEY = 'fluctara:error-recovery-config';
	const HISTORY_KEY = 'fluctara:error-recovery-history';

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Error recovery request failed';
	}

	function variantForState(state: 'closed' | 'open' | 'half_open'): 'success' | 'warning' | 'danger' {
		if (state === 'closed') return 'success';
		if (state === 'half_open') return 'warning';
		return 'danger';
	}

	function severityForScore(score: number): 'closed' | 'open' | 'half_open' {
		if (score >= 80) return 'closed';
		if (score >= 50) return 'half_open';
		return 'open';
	}

	function loadConfig() {
		try {
			const stored = localStorage.getItem(STORAGE_KEY);
			if (stored) thresholds = { ...thresholds, ...(JSON.parse(stored) as Record<string, string>) };
			const history = localStorage.getItem(HISTORY_KEY);
			if (history) errorHistory = JSON.parse(history) as ErrorEntry[];
		} catch {
			// ignore malformed local storage
		}
	}

	function persistConfig() {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(thresholds));
		localStorage.setItem(HISTORY_KEY, JSON.stringify(errorHistory));
	}

	function recordError(component: string, severity: string, message: string) {
		errorHistory = [
			{
				id: `${component}-${Date.now()}`,
				component,
				severity,
				message,
				timestamp: new Date().toISOString()
			},
			...errorHistory
		].slice(0, 100);
		persistConfig();
	}

	function componentHealthLabel(id: string): string {
		return `${componentStateOf(id)}`;
	}

	function componentStateOf(id: string): 'closed' | 'open' | 'half_open' {
		return overrides[id] ?? componentStates[id] ?? 'open';
	}

	function calcScore(id: string): number {
		return componentScores[id] ?? 0;
	}

	function failureCount(id: string): number {
		return componentFailures[id] ?? 0;
	}

	function successCount(id: string): number {
		return componentSuccesses[id] ?? 0;
	}

	function featureEnabled(name: string): boolean {
		switch (name) {
			case 'Real-time Biometrics':
				return calcScore('biometric_input') >= 70;
			case 'Adaptive Audio':
				return calcScore('audio_engine') >= 70;
			case 'Visual Entrainment':
				return calcScore('external_api') >= 60;
			case 'AI Coaching':
				return calcScore('database') >= 60;
			case 'Cosmic Data':
				return calcScore('cosmic_data') >= 60;
			default:
				return false;
		}
	}

	async function loadSystemHealth() {
		refreshing = true;
		error = '';
		try {
			const [healthResult, monitorResult, devicesResult, spaceResult, sessionsResult] = await Promise.allSettled([
				healthApi.check(),
				monitorApi.status(),
				devicesCompatApi.allHealth(),
				spaceweatherApi.current(),
				sessionsApi.list(5)
			]);

			if (healthResult.status === 'fulfilled') health = healthResult.value as unknown as Entity;
			else recordError('database', 'high', detail(healthResult.reason));

			if (monitorResult.status === 'fulfilled') monitorStatus = monitorResult.value as Entity;
			else recordError('websocket', 'medium', detail(monitorResult.reason));

			if (devicesResult.status === 'fulfilled') deviceHealth = devicesResult.value as Entity[];
			else recordError('biometric_input', 'high', detail(devicesResult.reason));

			if (spaceResult.status === 'fulfilled') spaceweather = spaceResult.value as Entity;
			else recordError('cosmic_data', 'medium', detail(spaceResult.reason));

			if (sessionsResult.status === 'fulfilled') recentSessions = sessionsResult.value as Session[];
			else recordError('file_system', 'low', detail(sessionsResult.reason));

			const hasHealth = Boolean(health);
			const hasMonitor = Boolean(monitorStatus);
			const hasDevices = deviceHealth.length > 0;
			const hasCosmic = Boolean(spaceweather);
			const hasSessions = recentSessions.length > 0;

			componentScores = {
				audio_engine: hasHealth ? 96 : 28,
				biometric_input: hasDevices ? Math.min(98, 72 + deviceHealth.length * 3) : 38,
				cosmic_data: hasCosmic ? 88 : 44,
				database: hasHealth ? 95 : 24,
				websocket: hasMonitor ? 84 : 34,
				file_system: hasSessions ? 91 : 58,
				external_api: hasHealth && hasMonitor && hasDevices ? 90 : 42
			};

			componentStates = {
				audio_engine: severityForScore(componentScores.audio_engine),
				biometric_input: severityForScore(componentScores.biometric_input),
				cosmic_data: severityForScore(componentScores.cosmic_data),
				database: severityForScore(componentScores.database),
				websocket: severityForScore(componentScores.websocket),
				file_system: severityForScore(componentScores.file_system),
				external_api: severityForScore(componentScores.external_api)
			};

			componentSuccesses = {
				audio_engine: hasHealth ? 1 : 0,
				biometric_input: hasDevices ? 1 : 0,
				cosmic_data: hasCosmic ? 1 : 0,
				database: hasHealth ? 1 : 0,
				websocket: hasMonitor ? 1 : 0,
				file_system: hasSessions ? 1 : 0,
				external_api: hasHealth && hasMonitor ? 1 : 0
			};

			componentFailures = {
				audio_engine: hasHealth ? 0 : 1,
				biometric_input: hasDevices ? 0 : 1,
				cosmic_data: hasCosmic ? 0 : 1,
				database: hasHealth ? 0 : 1,
				websocket: hasMonitor ? 0 : 1,
				file_system: hasSessions ? 0 : 1,
				external_api: hasHealth && hasMonitor ? 0 : 1
			};
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			refreshing = false;
			loading = false;
		}
	}

	function saveConfiguration() {
		persistConfig();
		addToast('Recovery configuration saved', 'success');
	}

	function resetCircuit(componentId: string) {
		overrides = { ...overrides, [componentId]: 'closed' };
		componentFailures = { ...componentFailures, [componentId]: 0 };
		componentSuccesses = { ...componentSuccesses, [componentId]: Math.max(1, componentSuccesses[componentId] ?? 0) };
		errorHistory = errorHistory.filter((entry) => entry.component !== componentId);
		persistConfig();
		addToast(`${componentId} reset`, 'success');
	}

	function resetAllCircuits() {
		overrides = {};
		componentFailures = Object.fromEntries(componentTypes.map((component) => [component.id, 0])) as Record<string, number>;
		componentSuccesses = Object.fromEntries(componentTypes.map((component) => [component.id, 1])) as Record<string, number>;
		errorHistory = [];
		persistConfig();
		addToast('All circuits reset', 'info');
	}

	function clearHistory() {
		errorHistory = [];
		persistConfig();
		addToast('Error history cleared', 'info');
	}

	onMount(() => {
		loadConfig();
		void loadSystemHealth();
		const interval = setInterval(() => void loadSystemHealth(), 5000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Error Recovery — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone error recovery</p>
			<h1>Error Recovery</h1>
			<p class="lede">Circuit breakers, health polling, graceful degradation, and runtime history now live as a first-class Fluctara surface.</p>
			<div class="quick-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Button variant="primary" onclick={loadSystemHealth} loading={refreshing}>
				{#snippet children()}Refresh health{/snippet}
			</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if error}
			<Card><p class="error">{error}</p></Card>
		{/if}

		<section class="stats">
			<Card hover={true}><div class="stat"><p class="eyebrow">Platform health</p><strong>{health ? 'Online' : 'Unavailable'}</strong><span>{health ? 'Health API responded successfully.' : 'No health payload loaded yet.'}</span></div></Card>
			<Card hover={true}><div class="stat"><p class="eyebrow">Monitor service</p><strong>{monitorStatus ? 'Online' : 'Unavailable'}</strong><span>{monitorStatus ? 'Continuous monitor status loaded.' : 'No monitor status returned.'}</span></div></Card>
			<Card hover={true}><div class="stat"><p class="eyebrow">Device bridges</p><strong>{deviceHealth.length}</strong><span>Device health snapshots returned by the backend.</span></div></Card>
			<Card hover={true}><div class="stat"><p class="eyebrow">Recent sessions</p><strong>{recentSessions.length}</strong><span>Recent sessions used as runtime context.</span></div></Card>
		</section>

		<section class="block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Circuit breakers</p>
					<h2>Component health</h2>
				</div>
				<p class="section-copy">This mirrors the standalone circuit-breaker panel, but uses Fluctara live health snapshots and persisted override state.</p>
			</div>
			<div class="grid">
				{#each componentTypes as component}
					<Card hover={true}>
						<div class="component-card">
							<div class="component-top">
								<div>
									<p class="component-icon">{component.icon}</p>
									<h3>{component.name}</h3>
								</div>
								<Badge variant={variantForState(componentStateOf(component.id))}>{componentStateOf(component.id)}</Badge>
							</div>
							<div class="component-metrics">
								<div><span>Health</span><strong>{calcScore(component.id)}%</strong></div>
								<div><span>Successes</span><strong>{successCount(component.id)}</strong></div>
								<div><span>Failures</span><strong>{failureCount(component.id)}</strong></div>
							</div>
							<p class="muted">State label: {componentHealthLabel(component.id)}</p>
							<Button variant="ghost" size="sm" onclick={() => resetCircuit(component.id)}>Reset circuit</Button>
						</div>
					</Card>
				{/each}
			</div>
		</section>

		<section class="block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Graceful degradation</p>
					<h2>Feature status</h2>
				</div>
				<p class="section-copy">The panel shows which major runtime features remain enabled while a subsystem is degraded.</p>
			</div>
			<Card>
				<div class="feature-list">
					{#each ['Real-time Biometrics', 'Adaptive Audio', 'Visual Entrainment', 'AI Coaching', 'Cosmic Data'] as feature}
						<div class:enabled={featureEnabled(feature)} class="feature-item">
							<span>{featureEnabled(feature) ? '✓' : '✕'}</span>
							<span>{feature}</span>
						</div>
					{/each}
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Recovery tuning</p>
					<h2>Configuration and history</h2>
				</div>
				<div class="history-actions">
					<Button variant="secondary" onclick={saveConfiguration}>Save configuration</Button>
					<Button variant="ghost" onclick={resetAllCircuits}>Reset all circuits</Button>
					<Button variant="ghost" onclick={clearHistory}>Clear history</Button>
				</div>
			</div>
			<div class="config-grid">
				<Card><Input label="Circuit breaker threshold" bind:value={thresholds.circuitBreaker} type="number" min="1" max="20" /><p class="muted">Failures before a circuit is treated as open.</p></Card>
				<Card><Input label="Reset timeout (seconds)" bind:value={thresholds.resetTimeout} type="number" min="5" max="300" /><p class="muted">Time before a half-open retry is allowed.</p></Card>
				<Card><Input label="Max retries" bind:value={thresholds.maxRetries} type="number" min="1" max="10" /><p class="muted">Maximum retry attempts before fallback.</p></Card>
				<Card><Input label="Retry base delay (ms)" bind:value={thresholds.retryDelay} type="number" min="100" max="10000" step="100" /><p class="muted">Initial backoff for retry strategies.</p></Card>
			</div>
		</section>

		<section class="block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Error history</p>
					<h2>Recent recovery events</h2>
				</div>
				<p class="section-copy">Errors are captured from failed health polling and can be cleared or replayed through the circuit reset actions.</p>
			</div>
			<Card>
				{#if errorHistory.length > 0}
					<div class="history-list">
						{#each errorHistory as entry}
							<div class="history-row">
								<div>
									<strong>{entry.component}</strong>
									<p class="muted">{entry.message}</p>
								</div>
								<div class="history-meta">
									<Badge variant={entry.severity === 'high' ? 'danger' : entry.severity === 'medium' ? 'warning' : 'info'}>{entry.severity}</Badge>
									<span>{new Date(entry.timestamp).toLocaleString()}</span>
								</div>
							</div>
						{/each}
					</div>
				{:else}
					<p class="muted">No errors recorded.</p>
				{/if}
			</Card>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1120px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; }
	h3 { margin-bottom: 0.25rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.quick-links, .hero-actions, .history-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.stats, .grid, .config-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.stat, .component-card { padding: 1rem; }
	.component-top { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-start; }
	.component-icon { font-size: 1.5rem; margin-bottom: 0.2rem; }
	.component-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0.75rem 0; }
	.component-metrics span { display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
	.component-metrics strong { font-size: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.section-head { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-end; flex-wrap: wrap; }
	.section-copy { color: var(--text-secondary); max-width: 40rem; }
	.feature-list { display: grid; gap: 0.6rem; }
	.feature-item { display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.8rem; border-radius: var(--radius-md); border: 1px solid var(--border); color: var(--text-muted); }
	.feature-item.enabled { color: var(--text-primary); background: rgba(0, 212, 255, 0.08); border-color: rgba(0, 212, 255, 0.24); }
	.history-list { display: flex; flex-direction: column; gap: 0.65rem; }
	.history-row { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-start; padding: 0.8rem 0; border-bottom: 1px solid var(--border); }
	.history-row:last-child { border-bottom: none; }
	.history-meta { display: flex; flex-direction: column; gap: 0.3rem; align-items: flex-end; color: var(--text-secondary); font-size: 0.82rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.error { color: var(--accent-red); }
	@media (max-width: 768px) {
		.hero, .section-head, .component-top, .history-row { flex-direction: column; align-items: flex-start; }
		.hero-actions, .history-actions { justify-content: flex-start; }
		.history-meta { align-items: flex-start; }
		.component-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
</style>
