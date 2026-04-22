<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Hardware Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { summariseBridgeHealth } from '$lib/ccw/runtime/bridge-health/health';
	import type {
		BridgeDeviceRecord,
		BridgeStatus
	} from '$lib/ccw/runtime/bridge-health/types';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';

	let loading = $state(true);
	let attachedStream = $state(false);

	function bridgeLabel(device: (typeof devicesRuntime.bridgeDevices)[number]) {
		const data = device as unknown as Record<string, unknown>;
		return String(data.device_name ?? data.name ?? data.device_id ?? 'bridge device');
	}

	function bridgeType(device: (typeof devicesRuntime.bridgeDevices)[number]) {
		const data = device as unknown as Record<string, unknown>;
		return String(data.device_type ?? data.type ?? 'bridge device');
	}

	function alertLabel(alert: (typeof devicesRuntime.alerts)[number]) {
		const data = alert as unknown as Record<string, unknown>;
		return String(data.message ?? data.title ?? data.id ?? 'alert');
	}

	function alertSource(alert: (typeof devicesRuntime.alerts)[number]) {
		const data = alert as unknown as Record<string, unknown>;
		return String(data.source ?? data.category ?? 'runtime');
	}

	onMount(() => {
		let mounted = true;

		void devicesRuntime.bootstrap().then(() => {
			if (!mounted) return;
			devicesRuntime.connectStream();
			attachedStream = true;
			loading = false;
		});

		return () => {
			mounted = false;
			if (attachedStream) {
				devicesRuntime.disconnectStream();
				attachedStream = false;
			}
		};
	});

	function connectStream() {
		if (attachedStream) return;
		devicesRuntime.connectStream();
		attachedStream = true;
	}

	function disconnectStream() {
		if (!attachedStream) return;
		devicesRuntime.disconnectStream();
		attachedStream = false;
	}

	function toBridgeRecord(d: (typeof devicesRuntime.bridgeDevices)[number]): BridgeDeviceRecord {
		const data = d as unknown as Record<string, unknown>;
		return {
			device_id: typeof data.device_id === 'string'
				? data.device_id
				: typeof data.id === 'string'
					? data.id
					: 'bridge',
			type: typeof data.type === 'string' ? data.type : undefined,
			connected: data.connected === true,
			battery_pct: typeof data.battery_pct === 'number' ? data.battery_pct : null,
			rssi: typeof data.rssi === 'number' ? data.rssi : null,
			last_seen:
				typeof data.last_seen === 'number'
					? data.last_seen
					: typeof data.connected_at === 'number'
						? data.connected_at
						: null
		};
	}

	const STATUS_VARIANT: Record<BridgeStatus, 'success' | 'info' | 'warning' | 'danger' | 'default'> = {
		healthy: 'success',
		degraded: 'info',
		critical: 'warning',
		offline: 'default'
	};

	let bridgeDigest = $derived.by(() =>
		summariseBridgeHealth(devicesRuntime.bridgeDevices.map(toBridgeRecord))
	);
</script>

<svelte:head>
	<title>Hardware — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Hardware</p>
			<h1>Hardware matrix</h1>
			<p class="lede">This hub brings the standalone device and hardware surface into Fluctara's live runtime.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/clinical"><Button variant="secondary">Clinical</Button></a>
				<a href="/app/devices"><Button variant="primary">Devices</Button></a>
				<a href="/app/biometrics"><Button variant="secondary">Biometrics</Button></a>
				<a href="/app/cgm"><Button variant="ghost">CGM</Button></a>
				<a href="/app/av-studio"><Button variant="ghost">AV Studio</Button></a>
				<a href="/app/calibration"><Button variant="ghost">Calibration</Button></a>
				<a href="/app/alerts"><Button variant="ghost">Alerts</Button></a>
				<a href="/app/smart"><Button variant="ghost">Smart</Button></a>
				<a href="/app/evs-dashboard"><Button variant="ghost">EVS Dashboard</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="ghost">Closed-Loop</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Button variant="primary" onclick={() => devicesRuntime.refresh()}>Refresh</Button>
			<Button variant="secondary" onclick={() => devicesRuntime.scanAll()}>Scan all</Button>
			<Button variant="secondary" onclick={connectStream}>Connect stream</Button>
			<Button variant="secondary" onclick={disconnectStream}>Disconnect stream</Button>
			<Button variant="ghost" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Connected devices</p>
					<h2>{devicesRuntime.connectedDevices.length}</h2>
					<p>Live devices attached to the workspace runtime.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Bridge devices</p>
					<h2>{devicesRuntime.bridgeDevices.length}</h2>
					<p>Bridge-managed device endpoints available for streaming.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Alerts</p>
					<h2>{devicesRuntime.alerts.length}</h2>
					<p>Device runtime alerts and warnings.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Bridge health</p>
					<h2>{bridgeDigest.avgScore.toFixed(0)} / 100</h2>
					<p>{bridgeDigest.healthy} healthy · {bridgeDigest.degraded} degraded · {bridgeDigest.critical} critical · {bridgeDigest.offline} offline</p>
				</div>
			</Card>
		</section>

		{#if bridgeDigest.total > 0}
			<section class="block">
				<h2>Health digest</h2>
				<div class="digest-row">
					{#if bridgeDigest.worst}
						<Card>
							<div class="digest-card">
								<p class="eyebrow">Worst bridge</p>
								<strong>{bridgeDigest.worst.device_id}</strong>
								<div class="digest-meta">
									<Badge variant={STATUS_VARIANT[bridgeDigest.worst.status]}>{bridgeDigest.worst.status}</Badge>
									<span>score {bridgeDigest.worst.score.toFixed(0)}</span>
									{#if bridgeDigest.worst.ageMinutes !== undefined}
										<span>age {bridgeDigest.worst.ageMinutes.toFixed(0)} min</span>
									{/if}
								</div>
								{#if bridgeDigest.worst.warnings.length > 0}
									<ul class="warn-list">
										{#each bridgeDigest.worst.warnings as warning}
											<li>{warning}</li>
										{/each}
									</ul>
								{/if}
							</div>
						</Card>
					{/if}
					{#each bridgeDigest.byType as group}
						<Card>
							<div class="digest-card">
								<p class="eyebrow">{group.type}</p>
								<strong>{group.total} bridge{group.total === 1 ? '' : 's'}</strong>
								<div class="digest-meta">
									<span>{group.connected} connected</span>
									<span>avg {group.avgScore.toFixed(0)}</span>
								</div>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<section class="block">
			<h2>Device actions</h2>
			<div class="actions">
				<Button variant="secondary" size="sm" onclick={() => devicesRuntime.scanBle()}>Scan BLE</Button>
				<Button variant="secondary" size="sm" onclick={() => devicesRuntime.startAllStreams()}>Start streams</Button>
				<Button variant="secondary" size="sm" onclick={() => devicesRuntime.stopAllStreams()}>Stop streams</Button>
				<Button variant="secondary" size="sm" onclick={() => devicesRuntime.calibrate(30)}>Quick calibrate</Button>
			</div>
		</section>

		<section class="block">
			<h2>Connected devices</h2>
			{#if devicesRuntime.connectedDevices.length > 0}
				<div class="list">
					{#each devicesRuntime.connectedDevices as device}
						<Card hover={true}>
							<div class="device-card">
								<div class="device-head">
									<strong>{device.device_name ?? device.name ?? device.device_id}</strong>
									<Badge variant={device.connected ? 'success' : 'default'}>{device.connected ? 'Connected' : 'Idle'}</Badge>
								</div>
								<p>{device.device_type ?? device.type ?? 'device'}</p>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No devices connected.</div></Card>
			{/if}
		</section>

		<section class="block">
			<h2>Bridge devices</h2>
			<div class="list">
				{#each devicesRuntime.bridgeDevices as device}
					<Card hover={true}>
						<div class="device-card">
							<div class="device-head">
								<strong>{bridgeLabel(device)}</strong>
								<Badge variant={device.connected ? 'success' : 'default'}>{device.connected ? 'Streaming' : 'Offline'}</Badge>
							</div>
							<p>{bridgeType(device)}</p>
						</div>
					</Card>
				{/each}
			</div>
		</section>

		<section class="block">
			<h2>Device alerts</h2>
			{#if devicesRuntime.alerts.length > 0}
				<div class="list">
					{#each devicesRuntime.alerts as alert}
						<Card hover={true}>
							<div class="device-card">
								<div class="device-head">
									<strong>{alertLabel(alert)}</strong>
									<Button variant="ghost" size="sm" onclick={() => devicesRuntime.dismissAlert(alert.id)}>Dismiss</Button>
								</div>
								<p>{alertSource(alert)}</p>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No device alerts.</div></Card>
			{/if}
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1020px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.digest-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
	.digest-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.digest-card strong { text-transform: capitalize; font-size: 0.95rem; }
	.digest-meta { display: flex; gap: 0.5rem; flex-wrap: wrap; font-size: 0.75rem; color: var(--text-muted); font-family: monospace; align-items: center; }
	.warn-list { list-style: disc; padding-left: 1.2rem; margin: 0.35rem 0 0 0; font-size: 0.75rem; color: var(--text-secondary); line-height: 1.4; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.device-card { padding: 1rem; }
	.device-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .device-head { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
	}
</style>
