<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — fNIRS (device connect, session lifecycle, brain analysis, mapping)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { fnirsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let devices = $state<Record<string, unknown>[]>([]);
	let regions = $state<Record<string, unknown>[]>([]);
	let protocols = $state<Record<string, unknown>[]>([]);
	let activeSession = $state<Record<string, unknown> | null>(null);
	let analysisResult = $state<Record<string, unknown> | null>(null);
	let heatmapData = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let connecting = $state('');
	let analysing = $state('');
	let selectedProtocol = $state('');
	const relatedStations = [
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/monitor', label: 'Monitor' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/voice', label: 'Voice AI' },
		{ href: '/app/wellness', label: 'Wellness AI' }
	];

	onMount(async () => {
		await Promise.allSettled([
			fnirsApi.deviceList().then(d => {
				const r = d as unknown as Record<string, unknown>;
				devices = (r.devices ?? d) as Record<string, unknown>[];
			}),
			fnirsApi.regions().then(r => {
				const d = r as unknown as Record<string, unknown>;
				regions = (d.regions ?? r) as Record<string, unknown>[];
			}),
			fnirsApi.protocols().then(p => {
				const d = p as unknown as Record<string, unknown>;
				protocols = (d.protocols ?? p) as Record<string, unknown>[];
				if (protocols.length > 0) selectedProtocol = String(protocols[0].protocol_id ?? protocols[0].id ?? '');
			}),
			fnirsApi.sessionActive().then(s => {
				if (s && typeof s === 'object' && Object.keys(s).length > 0) activeSession = s;
			}),
		]);
		loading = false;
	});

	async function connectDevice(deviceId: string) {
		connecting = deviceId;
		try {
			await fnirsApi.connect(deviceId);
			addToast(`fNIRS device ${deviceId} connected`, 'success');
		} catch { addToast('Connection failed', 'error'); }
		connecting = '';
	}

	async function disconnectDevice(deviceId: string) {
		try {
			await fnirsApi.disconnect(deviceId);
			addToast('Device disconnected', 'info');
		} catch { addToast('Disconnect failed', 'error'); }
	}

	async function startSession() {
		try {
			activeSession = await fnirsApi.sessionStart({ protocol_id: selectedProtocol });
			addToast('fNIRS session started', 'success');
		} catch { addToast('Failed to start session', 'error'); }
	}

	async function stopSession() {
		if (!activeSession) return;
		const sid = String(activeSession.session_id ?? activeSession.id ?? '');
		try {
			await fnirsApi.sessionStop(sid);
			activeSession = null;
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function runAnalysis(type: string) {
		analysing = type;
		try {
			let result: Record<string, unknown>;
			if (type === 'activation') result = await fnirsApi.analyzeActivation();
			else if (type === 'hemodynamics') result = await fnirsApi.analyzeHemodynamics();
			else if (type === 'laterality') result = await fnirsApi.analyzeLaterality();
			else result = await fnirsApi.signalQuality();
			analysisResult = { type, ...result };
			addToast(`${type} analysis complete`, 'success');
		} catch { addToast(`${type} analysis failed`, 'error'); }
		analysing = '';
	}

	async function viewHeatmap() {
		try {
			heatmapData = await fnirsApi.mappingHeatmap();
			addToast('Heatmap loaded', 'success');
		} catch { addToast('Heatmap unavailable', 'info'); }
	}
</script>

<svelte:head><title>fNIRS — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>fNIRS Brain Imaging</h2>
	<p class="subtitle">Functional near-infrared spectroscopy — real-time brain oxygenation</p>
	<div class="top-actions">
		<a href="/app/biometrics"><Button variant="secondary">Open Biometrics</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<!-- Devices -->
			<section>
				<h3>Devices</h3>
				{#if devices.length > 0}
					{#each devices as dev}
						<Card>
							<div class="dev-card">
								<div class="dev-header">
									<strong>{dev.name ?? dev.device_id ?? '—'}</strong>
									<Badge variant={dev.status === 'connected' ? 'success' : 'warning'}>{String(dev.status ?? 'available')}</Badge>
								</div>
								{#if dev.status === 'connected'}
									<Button variant="secondary" size="sm" onclick={() => disconnectDevice(String(dev.device_id ?? dev.id))}>Disconnect</Button>
								{:else}
									<Button variant="primary" size="sm" loading={connecting === String(dev.device_id ?? dev.id)} onclick={() => connectDevice(String(dev.device_id ?? dev.id))}>Connect</Button>
								{/if}
							</div>
						</Card>
					{/each}
				{:else}
					<Card><div class="empty">No fNIRS devices found.</div></Card>
				{/if}
			</section>

			<!-- Session -->
			<section>
				<h3>Session</h3>
				{#if activeSession}
					<Card>
						<div class="session-active">
							<Badge variant="success">Active</Badge>
							<p>Session: {activeSession.session_id ?? 'running'}</p>
							<Button variant="secondary" size="sm" onclick={stopSession}>Stop Session</Button>
						</div>
					</Card>
				{:else}
					<Card>
						<div class="session-start">
							<div class="form-row">
								<label for="proto">Protocol:</label>
								<select id="proto" bind:value={selectedProtocol}>
									{#each protocols as p}
										<option value={String(p.protocol_id ?? p.id)}>{p.name ?? p.protocol_id ?? '—'}</option>
									{/each}
									{#if protocols.length === 0}
										<option value="">No protocols</option>
									{/if}
								</select>
							</div>
							<Button variant="primary" size="sm" onclick={startSession}>Start Session</Button>
						</div>
					</Card>
				{/if}
			</section>
		</div>

		<!-- Analysis -->
		<section>
			<h3>Analysis</h3>
			<div class="analysis-row">
				{#each ['activation', 'hemodynamics', 'laterality', 'signal-quality'] as type}
					<Button variant="secondary" size="sm" loading={analysing === type} onclick={() => runAnalysis(type)}>{type.replace('-', ' ')}</Button>
				{/each}
				<Button variant="secondary" size="sm" onclick={viewHeatmap}>Heatmap</Button>
			</div>
			{#if analysisResult}
				<Card>
					<div class="analysis-result">
						<Badge variant="info">{String(analysisResult.type)}</Badge>
						{#each Object.entries(analysisResult).filter(([k]) => k !== 'type').slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			{/if}
		</section>

		<!-- Heatmap -->
		{#if heatmapData}
			<section>
				<h3>Brain Activity Heatmap</h3>
				<Card>
					<div class="analysis-result">
						{#each Object.entries(heatmapData).filter(([k]) => !k.startsWith('_')).slice(0, 12) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								{#if typeof val === 'number'}
									<div class="heatmap-bar-wrap">
										<div class="heatmap-bar" style:width="{Math.min(100, (val as number) * 100)}%" class:hot={(val as number) > 0.7} class:warm={(val as number) > 0.4 && (val as number) <= 0.7}></div>
										<span class="kv-val">{(val as number).toFixed(3)}</span>
									</div>
								{:else}
									<span class="kv-val">{String(val)}</span>
								{/if}
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Brain Regions -->
		{#if regions.length > 0}
			<section>
				<h3>Brain Regions ({regions.length})</h3>
				<div class="region-grid">
					{#each regions as region}
						<Card>
							<div class="region-card">
								<strong>{region.name ?? region.region_id ?? '—'}</strong>
								<span class="meta">{region.hemisphere ?? ''} {region.lobe ?? ''}</span>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
	.dev-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.dev-header { display: flex; justify-content: space-between; align-items: center; }
	.session-active, .session-start { padding: 1.25rem; display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; width: 100%; }
	.form-row label { min-width: 70px; color: var(--text-secondary); }
	.form-row select { flex: 1; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; }
	.analysis-row { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
	.analysis-result { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.region-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.5rem; }
	.region-card { padding: 0.75rem; }
	.region-card strong { font-size: 0.875rem; display: block; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); }
	.heatmap-bar-wrap { display: flex; align-items: center; gap: 0.5rem; flex: 1; }
	.heatmap-bar { height: 6px; background: var(--accent-cyan); border-radius: 3px; transition: width 0.3s; min-width: 2px; }
	.heatmap-bar.hot { background: var(--accent-red); }
	.heatmap-bar.warm { background: var(--accent-yellow, #f59e0b); }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.grid-2 { grid-template-columns: 1fr; }
		.top-actions { justify-content: flex-start; }
	}
</style>
