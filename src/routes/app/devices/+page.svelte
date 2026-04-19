<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Device Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';

	type DeviceRow = {
		id: string;
		name: string;
		type: string;
		source: 'runtime' | 'bridge';
		connected: boolean;
		streaming: boolean;
		battery: number | null;
		signal: number | null;
		port?: string;
		address?: string;
	};

	type CategoryCard = {
		id: string;
		label: string;
		description: string;
		color: string;
		total: number;
		connected: number;
	};

	const categoryMeta: Array<Omit<CategoryCard, 'total' | 'connected'>> = [
		{ id: 'eeg_headband', label: 'EEG Headbands', description: 'Muse, FocusCalm, OpenBCI, synthetic EEG', color: '#8b5cf6' },
		{ id: 'hrv_wearable', label: 'HRV Wearables', description: 'Polar, Whoop, Oura, Garmin, Apple Watch', color: '#ef4444' },
		{ id: 'coherence', label: 'Coherence', description: 'HeartMath and breathing coherence tools', color: '#10b981' },
		{ id: 'fnirs', label: 'fNIRS', description: 'Mendi and oxygenation sensors', color: '#ec4899' },
		{ id: 'cgm', label: 'Glucose', description: 'Continuous glucose and metabolic monitors', color: '#f59e0b' },
		{ id: 'multi_sensor', label: 'Multi-Sensor', description: 'EmotiBit and multi-channel wearables', color: '#06b6d4' }
	];

	let selectedPort = $state('');
	let calibrationSeconds = $state('60');

	onMount(async () => {
		await devicesRuntime.bootstrap();
		devicesRuntime.connectStream();
	});

	$effect(() => {
		if (!selectedPort && devicesRuntime.serialPorts.length > 0) {
			selectedPort = String((devicesRuntime.serialPorts[0] as Record<string, unknown>).path ?? '');
		}
	});

	function asRecord(value: unknown): Record<string, unknown> {
		return value && typeof value === 'object' ? value as Record<string, unknown> : {};
	}

	function asString(value: unknown, fallback = '—'): string {
		return typeof value === 'string' && value.length > 0 ? value : fallback;
	}

	function asNumber(value: unknown): number | null {
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	function classifyCategory(value: Record<string, unknown>): string {
		const raw = `${value.device_type ?? value.type ?? value.model ?? value.name ?? ''}`.toLowerCase();
		if (raw.includes('mendi') || raw.includes('fnirs')) return 'fnirs';
		if (raw.includes('dexcom') || raw.includes('glucose') || raw.includes('cgm')) return 'cgm';
		if (raw.includes('heartmath') || raw.includes('coherence')) return 'coherence';
		if (raw.includes('emotibit') || raw.includes('multi')) return 'multi_sensor';
		if (
			raw.includes('polar') ||
			raw.includes('oura') ||
			raw.includes('whoop') ||
			raw.includes('garmin') ||
			raw.includes('apple') ||
			raw.includes('heart')
		) {
			return 'hrv_wearable';
		}
		return 'eeg_headband';
	}

	function bandData() {
		const eeg = devicesRuntime.eegBands;
		return [
			{ name: 'Delta', value: (eeg?.delta ?? 0) * 100, color: '#8b5cf6' },
			{ name: 'Theta', value: (eeg?.theta ?? 0) * 100, color: '#06b6d4' },
			{ name: 'Alpha', value: (eeg?.alpha ?? 0) * 100, color: '#10b981' },
			{ name: 'Beta', value: (eeg?.beta ?? 0) * 100, color: '#f59e0b' },
			{ name: 'Gamma', value: (eeg?.gamma ?? 0) * 100, color: '#ef4444' }
		];
	}

	function categoryCards(): CategoryCard[] {
		const totals = new Map<string, number>();
		const connected = new Map<string, number>();

		for (const meta of categoryMeta) {
			totals.set(meta.id, 0);
			connected.set(meta.id, 0);
		}

		for (const item of devicesRuntime.catalog) {
			const id = classifyCategory(asRecord(item));
			totals.set(id, (totals.get(id) ?? 0) + 1);
		}

		for (const item of devicesRuntime.supportedEegDevices) {
			const id = classifyCategory(asRecord(item));
			totals.set(id, (totals.get(id) ?? 0) + 1);
		}

		for (const item of devicesRuntime.bleScanResults) {
			const id = classifyCategory(asRecord(item));
			totals.set(id, (totals.get(id) ?? 0) + 1);
		}

		for (const item of devicesRuntime.discoveredDevices) {
			const id = classifyCategory(asRecord(item));
			totals.set(id, (totals.get(id) ?? 0) + 1);
		}

		for (const item of devicesRuntime.connectedDevices) {
			const id = classifyCategory(asRecord(item));
			connected.set(id, (connected.get(id) ?? 0) + 1);
		}

		for (const item of devicesRuntime.bridgeDevices) {
			const id = classifyCategory(asRecord(item));
			connected.set(id, (connected.get(id) ?? 0) + (item.connected ? 1 : 0));
		}

		return categoryMeta.map((meta) => ({
			...meta,
			total: totals.get(meta.id) ?? 0,
			connected: connected.get(meta.id) ?? 0
		}));
	}

	function combinedDevices(): DeviceRow[] {
		const runtimeRows: DeviceRow[] = devicesRuntime.connectedDevices.map((value, index) => {
			const item = asRecord(value);
			return {
				id: asString(item.device_id ?? item.device_type, `runtime-${index}`),
				name: asString(item.name ?? item.device_type, 'Runtime device'),
				type: asString(item.device_type, 'runtime'),
				source: 'runtime',
				connected: true,
				streaming: devicesRuntime.wsConnected,
				battery: asNumber(item.battery_pct),
				signal: asNumber(item.rssi),
				port: asString(item.serial_port ?? item.port, '') || undefined,
				address: asString(item.mac_address ?? item.address, '') || undefined
			};
		});

		const bridgeRows: DeviceRow[] = devicesRuntime.bridgeDevices.map((item) => ({
			id: item.device_id,
			name: item.model,
			type: item.type,
			source: 'bridge',
			connected: item.connected,
			streaming: devicesRuntime.isBridgeStreaming(item.device_id),
			battery: item.battery_pct,
			signal: item.rssi,
			port: item.port,
			address: item.address
		}));

		return [...bridgeRows, ...runtimeRows];
	}

	function runtimeConnectedCount() {
		return devicesRuntime.connectedDevices.length;
	}

	function bridgeConnectedCount() {
		const direct = asNumber(devicesRuntime.bridgeStatus?.devices_connected);
		return direct ?? devicesRuntime.bridgeDevices.filter((device) => device.connected).length;
	}

	function streamingCount() {
		return asNumber(devicesRuntime.bridgeStatus?.devices_streaming) ?? devicesRuntime.bridgeStreamingIds.length;
	}

	function categoriesOnlineCount() {
		return categoryCards().filter((card) => card.connected > 0).length;
	}

	function healthTone(): 'success' | 'warning' | 'danger' | 'info' {
		const healthRows = devicesRuntime.bridgeHealth;
		if (healthRows.length === 0 && runtimeConnectedCount() === 0 && bridgeConnectedCount() === 0) {
			return 'info';
		}
		if (healthRows.some((row) => row.connected && ((row.battery_pct ?? 100) < 20 || (row.rssi ?? -40) < -85))) {
			return 'danger';
		}
		if (healthRows.some((row) => row.connected && ((row.battery_pct ?? 100) < 40 || (row.rssi ?? -40) < -70))) {
			return 'warning';
		}
		return 'success';
	}

	function healthLabel() {
		const tone = healthTone();
		if (tone === 'success') return 'Nominal';
		if (tone === 'warning') return 'Watch';
		if (tone === 'danger') return 'Attention';
		return 'Idle';
	}

	function statusFor(value: number | null, low: number, high: number): 'good' | 'neutral' | 'warn' | 'alert' {
		if (value == null) return 'neutral';
		if (value >= low && value <= high) return 'good';
		if (value < low * 0.7 || value > high * 1.3) return 'alert';
		return 'warn';
	}

	function calibrationDuration() {
		return Number.parseInt(calibrationSeconds, 10) || 60;
	}

	async function refreshHub() {
		try {
			await devicesRuntime.refresh();
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function scanAll() {
		try {
			await devicesRuntime.scanAll();
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function connectCatalogDevice(deviceType: string) {
		try {
			await devicesRuntime.connectDevice(deviceType);
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function disconnectRuntimeDevice(deviceId: string) {
		try {
			await devicesRuntime.disconnectDevice(deviceId);
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function connectSupportedEeg(deviceName: string) {
		try {
			await devicesRuntime.connectEegDevice(deviceName, selectedPort || undefined);
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function connectDiscovered(deviceId: string) {
		try {
			await devicesRuntime.connectDiscoveredDevice(deviceId);
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function connectBle(address: string) {
		try {
			await devicesRuntime.connectBleDevice(address);
		} catch {
			/* runtime toasts handle action failures */
		}
	}

	async function toggleDevice(row: DeviceRow) {
		if (row.source === 'runtime') {
			await disconnectRuntimeDevice(row.id);
			return;
		}

		if (row.connected) {
			const kind =
				row.type === 'eeg' ? 'eeg' : row.type === 'ble' ? 'ble' : 'generic';
			await devicesRuntime.disconnectBridgeDevice(row.id, kind);
			return;
		}

		if (row.address) {
			await connectBle(row.address);
		}
	}

	async function toggleStream(row: DeviceRow) {
		if (row.source !== 'bridge') return;
		if (row.streaming) {
			await devicesRuntime.stopBridgeStream(row.id);
			return;
		}
		await devicesRuntime.startBridgeStream(row.id);
	}

	async function calibrateAll() {
		try {
			await devicesRuntime.calibrate(calibrationDuration());
		} catch {
			/* runtime toasts handle action failures */
		}
	}
</script>

<svelte:head>
	<title>Devices — Fluctara</title>
</svelte:head>

<TierGate required="premium">
	<div class="page" data-test="device-hub">
		<div class="header-row">
			<div>
				<h2>Device Hub</h2>
				<p class="subtitle">CCW-style operator hub for adapters, bridge discovery, live streams, and calibration.</p>
				<div class="quick-links">
					<a href="/app/clinical"><Button variant="secondary" size="sm">Clinical</Button></a>
					<a href="/app/hardware"><Button variant="secondary" size="sm">Hardware</Button></a>
					<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
					<a href="/app/cgm"><Button variant="ghost" size="sm">CGM</Button></a>
					<a href="/app/calibration"><Button variant="ghost" size="sm">Calibration</Button></a>
					<a href="/app/alerts"><Button variant="ghost" size="sm">Alerts</Button></a>
					<a href="/app/smart"><Button variant="ghost" size="sm">Smart</Button></a>
					<a href="/app/biofeedback"><Button variant="ghost" size="sm">Biofeedback</Button></a>
					<a href="/app/evs-dashboard"><Button variant="ghost" size="sm">EVS Dashboard</Button></a>
					<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop</Button></a>
				</div>
			</div>
			<div class="header-actions">
				<Badge variant={healthTone()}>{healthLabel()}</Badge>
				<Button variant="secondary" size="sm" onclick={refreshHub}>Refresh</Button>
				<Button variant="secondary" size="sm" onclick={scanAll}>Scan All</Button>
				<Button variant="primary" size="sm" onclick={() => devicesRuntime.startAllStreams()}>Start All Streams</Button>
			</div>
		</div>

		{#if devicesRuntime.loading}
			<div class="center"><Spinner /></div>
		{:else}
			<section class="summary-grid" aria-label="Device hub summary">
				<Card padding="1rem">
					<div class="summary-card">
						<span class="summary-label">Runtime Adapters</span>
						<strong class="summary-value">{runtimeConnectedCount()}</strong>
						<span class="summary-note">Native device-manager connections</span>
					</div>
				</Card>
				<Card padding="1rem">
					<div class="summary-card">
						<span class="summary-label">Bridge Connected</span>
						<strong class="summary-value">{bridgeConnectedCount()}</strong>
						<span class="summary-note">CCW Phase 13/16 device bridge</span>
					</div>
				</Card>
				<Card padding="1rem">
					<div class="summary-card">
						<span class="summary-label">Streaming</span>
						<strong class="summary-value">{streamingCount()}</strong>
						<span class="summary-note">Active bridge streams</span>
					</div>
				</Card>
				<Card padding="1rem">
					<div class="summary-card">
						<span class="summary-label">Categories Online</span>
						<strong class="summary-value">{categoriesOnlineCount()}</strong>
						<span class="summary-note">Biometric families with live devices</span>
					</div>
				</Card>
			</section>

			<section class="metrics-section">
				<div class="section-header">
					<h3>Live Biometrics</h3>
					<div class="inline-badges">
						<Badge variant={devicesRuntime.wsConnected ? 'success' : 'warning'}>
							{devicesRuntime.wsConnected ? 'Runtime stream live' : 'Runtime stream idle'}
						</Badge>
						{#if devicesRuntime.bridgeStatus}
							<Badge variant="info">
								{String(devicesRuntime.bridgeStatus.service ?? 'Hardware Bridge')}
							</Badge>
						{/if}
					</div>
				</div>

				<div class="metrics-grid">
					<MetricTile label="Heart Rate" value={devicesRuntime.heartRate != null ? Math.round(devicesRuntime.heartRate) : '—'} unit={devicesRuntime.heartRate != null ? 'bpm' : ''} status={statusFor(devicesRuntime.heartRate, 50, 100)} trend="stable" />
					<MetricTile label="HRV RMSSD" value={devicesRuntime.hrvRmssd != null ? devicesRuntime.hrvRmssd.toFixed(1) : '—'} unit={devicesRuntime.hrvRmssd != null ? 'ms' : ''} status={statusFor(devicesRuntime.hrvRmssd, 20, 100)} trend="stable" />
					<MetricTile label="SDNN" value={devicesRuntime.hrvSdnn != null ? devicesRuntime.hrvSdnn.toFixed(1) : '—'} unit={devicesRuntime.hrvSdnn != null ? 'ms' : ''} status={statusFor(devicesRuntime.hrvSdnn, 30, 120)} trend="stable" />
					<MetricTile label="LF/HF" value={devicesRuntime.hrvLfHf != null ? devicesRuntime.hrvLfHf.toFixed(2) : '—'} status={statusFor(devicesRuntime.hrvLfHf, 0.5, 2.5)} trend="stable" />
					<MetricTile label="SpO2" value={devicesRuntime.spo2 != null ? devicesRuntime.spo2.toFixed(0) : '—'} unit={devicesRuntime.spo2 != null ? '%' : ''} status={statusFor(devicesRuntime.spo2, 95, 100)} trend="stable" />
					<MetricTile label="Temperature" value={devicesRuntime.temperature != null ? devicesRuntime.temperature.toFixed(1) : '—'} unit={devicesRuntime.temperature != null ? '°C' : ''} status={statusFor(devicesRuntime.temperature, 36, 37.5)} trend="stable" />
					<MetricTile label="EDA" value={devicesRuntime.eda != null ? devicesRuntime.eda.toFixed(2) : '—'} unit={devicesRuntime.eda != null ? 'µS' : ''} status={statusFor(devicesRuntime.eda, 0.1, 20)} trend="stable" />
					<MetricTile label="Glucose" value={devicesRuntime.glucose != null ? Math.round(devicesRuntime.glucose) : '—'} unit={devicesRuntime.glucose != null ? 'mg/dL' : ''} status={statusFor(devicesRuntime.glucose, 70, 180)} trend="stable" />
				</div>

				<Card padding="1rem">
					<div class="chart-panel">
						<div class="panel-header">
							<h4>EEG Band Power</h4>
							<span class="trace-note">{devicesRuntime.eegTraceHistory.length} live samples</span>
						</div>
						<BandChart bands={bandData()} />
					</div>
				</Card>
			</section>

			<section class="panel-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Device Categories</h3>
						<span class="panel-note">Combined runtime + bridge inventory</span>
					</div>
					<div class="category-grid">
						{#each categoryCards() as card}
							<div class="category-card">
								<div class="category-top">
									<span class="category-dot" style:background={card.color}></span>
									<div>
										<strong>{card.label}</strong>
										<p>{card.description}</p>
									</div>
								</div>
								<div class="category-stats">
									<span>{card.connected} connected</span>
									<span>{card.total} discovered</span>
								</div>
							</div>
						{/each}
					</div>
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Hardware Bridge</h3>
						<div class="inline-badges">
							<Badge variant="info">Phase 13 + 16</Badge>
							{#if devicesRuntime.bridgeStatus}
								<Badge variant="success">{String(devicesRuntime.bridgeStatus.phase ?? '16')}</Badge>
							{/if}
						</div>
					</div>

					<div class="bridge-controls">
						<label class="field">
							<span>Serial Port</span>
							<select bind:value={selectedPort}>
								<option value="">Default</option>
								{#each devicesRuntime.serialPorts as port}
									<option value={String(asRecord(port).path ?? '')}>
										{asString(asRecord(port).path)}{#if asRecord(port).description} · {String(asRecord(port).description)}{/if}
									</option>
								{/each}
							</select>
						</label>
						<label class="field">
							<span>Calibration</span>
							<select bind:value={calibrationSeconds}>
								<option value="30">30 s</option>
								<option value="60">60 s</option>
								<option value="120">120 s</option>
							</select>
						</label>
						<div class="field-actions">
							<Button variant="secondary" size="sm" onclick={() => devicesRuntime.stopAllStreams()}>Stop All</Button>
							<Button variant="secondary" size="sm" onclick={() => devicesRuntime.disconnectAllBridge()}>Disconnect All</Button>
							<Button variant="primary" size="sm" onclick={calibrateAll}>Calibrate</Button>
						</div>
					</div>

					<div class="bridge-columns">
						<div class="stack">
							<h4>Supported EEG Devices</h4>
							{#if devicesRuntime.supportedEegDevices.length > 0}
								{#each devicesRuntime.supportedEegDevices as device}
									<div class="list-row">
										<div>
											<strong>{asString(asRecord(device).name)}</strong>
											<div class="row-meta">
												{asString(asRecord(device).channels, String(asRecord(device).channels ?? '—'))} channels · {asString(asRecord(device).sample_rate, String(asRecord(device).sample_rate ?? '—'))} Hz
											</div>
										</div>
										<Button variant="secondary" size="sm" onclick={() => connectSupportedEeg(asString(asRecord(device).name))}>Connect</Button>
									</div>
								{/each}
							{:else}
								<p class="empty-state">No supported EEG devices loaded.</p>
							{/if}
						</div>

						<div class="stack">
							<div class="inline-heading">
								<h4>BLE Scan</h4>
								<Button variant="ghost" size="sm" onclick={() => devicesRuntime.scanBle()}>Rescan</Button>
							</div>
							{#if devicesRuntime.bleScanResults.length > 0}
								{#each devicesRuntime.bleScanResults as device}
									<div class="list-row">
										<div>
											<strong>{asString(asRecord(device).name)}</strong>
											<div class="row-meta">{asString(asRecord(device).address)} · RSSI {String(asRecord(device).rssi ?? '—')}</div>
										</div>
										<Button variant="secondary" size="sm" onclick={() => connectBle(asString(asRecord(device).address, ''))}>Connect</Button>
									</div>
								{/each}
							{:else}
								<p class="empty-state">Run Scan All to discover BLE devices.</p>
							{/if}
						</div>
					</div>

					<div class="stack">
						<h4>Discovered Runtime-Compatible Devices</h4>
						{#if devicesRuntime.discoveredDevices.length > 0}
							{#each devicesRuntime.discoveredDevices as device}
								<div class="list-row">
									<div>
										<strong>{asString(asRecord(device).name)}</strong>
										<div class="row-meta">{asString(asRecord(device).address)} · RSSI {String(asRecord(device).rssi ?? '—')}</div>
									</div>
									<Button variant="secondary" size="sm" onclick={() => connectDiscovered(asString(asRecord(device).address, ''))}>Attach</Button>
								</div>
							{/each}
						{:else}
							<p class="empty-state">Run Scan All to populate bridge discovery.</p>
						{/if}
					</div>
				</Card>
			</section>

			<section class="panel-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Connected Devices</h3>
						<span class="panel-note">Bridge devices support per-device streaming; runtime adapters feed the shared websocket telemetry.</span>
					</div>

					{#if combinedDevices().length > 0}
						<div class="device-list">
							{#each combinedDevices() as row}
								<div class="device-row">
									<div class="device-main">
										<div class="device-headline">
											<strong>{row.name}</strong>
											<Badge variant={row.source === 'bridge' ? 'info' : 'success'}>{row.source}</Badge>
											<Badge variant={row.connected ? 'success' : 'warning'}>
												{row.connected ? 'connected' : 'idle'}
											</Badge>
											{#if row.streaming}
												<Badge variant="success">streaming</Badge>
											{/if}
										</div>
										<div class="row-meta">
											{row.type}
											{#if row.port} · {row.port}{/if}
											{#if row.address} · {row.address}{/if}
										</div>
									</div>
									<div class="device-health">
										<span>Battery {row.battery != null ? `${Math.round(row.battery)}%` : '—'}</span>
										<span>Signal {row.signal != null ? String(row.signal) : '—'}</span>
									</div>
									<div class="device-actions">
										{#if row.source === 'bridge'}
											<Button variant="ghost" size="sm" onclick={() => toggleStream(row)}>{row.streaming ? 'Stop stream' : 'Start stream'}</Button>
										{/if}
										<Button variant="secondary" size="sm" onclick={() => toggleDevice(row)}>{row.connected ? 'Disconnect' : 'Connect'}</Button>
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">No devices are connected yet.</p>
					{/if}
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Runtime Adapter Catalog</h3>
						<span class="panel-note">Thin adapter path kept alive while the CCW-first takeover continues.</span>
					</div>
					<div class="catalog-grid">
						{#each devicesRuntime.catalog as value}
							{@const item = asRecord(value)}
							<div class="catalog-card">
								<div>
									<strong>{asString(item.name ?? item.device_type, 'Adapter')}</strong>
									<p>{asString(item.description, 'Runtime adapter')}</p>
								</div>
								<Button
									variant="secondary"
									size="sm"
									onclick={() => connectCatalogDevice(asString(item.device_type, ''))}
									disabled={!asString(item.device_type, '')}
								>
									Connect
								</Button>
							</div>
						{/each}
					</div>

					{#if devicesRuntime.calibrationResult}
						<div class="calibration-result">
							<h4>Latest Calibration</h4>
							<div class="result-grid">
								<div>
									<span class="result-label">Duration</span>
									<strong>{String(devicesRuntime.calibrationResult.duration_seconds ?? '—')} s</strong>
								</div>
								<div>
									<span class="result-label">Noise Floor</span>
									<strong>{String(asRecord(devicesRuntime.calibrationResult.baseline).noise_floor_uv ?? '—')} µV</strong>
								</div>
								<div>
									<span class="result-label">Signal Quality</span>
									<strong>{String(asRecord(devicesRuntime.calibrationResult.baseline).signal_quality ?? '—')}</strong>
								</div>
							</div>
						</div>
					{/if}
				</Card>
			</section>

			<section class="panel-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Bridge Libraries</h3>
						<span class="panel-note">Reported by `/api/v3/devices/libraries/status`</span>
					</div>
					{#if devicesRuntime.bridgeLibraries && asRecord(devicesRuntime.bridgeLibraries).libraries}
						<div class="library-grid">
							{#each Object.entries(asRecord(asRecord(devicesRuntime.bridgeLibraries).libraries)) as [name, info]}
								<div class="library-card">
									<strong>{name}</strong>
									<div class="row-meta">installed: {String(asRecord(info).installed ?? false)}</div>
									<div class="row-meta">version: {asString(asRecord(info).version)}</div>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">Library status not available.</p>
					{/if}
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Alerts</h3>
						<span class="panel-note">Shared device websocket and bridge actions</span>
					</div>
					{#if devicesRuntime.alerts.length > 0}
						<div class="alert-list">
							{#each devicesRuntime.alerts as alert}
								<div class="alert-row" class:alert-warn={alert.severity === 'warning'} class:alert-critical={alert.severity === 'critical'}>
									<Badge variant={alert.severity === 'critical' ? 'danger' : alert.severity === 'warning' ? 'warning' : 'info'}>
										{alert.severity}
									</Badge>
									<span class="alert-msg">{alert.message}</span>
									<span class="alert-time">{alert.time}</span>
									<button class="dismiss-btn" onclick={() => devicesRuntime.dismissAlert(alert.id)}>×</button>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">No device alerts right now.</p>
					{/if}
				</Card>
			</section>
		{/if}
	</div>
</TierGate>

<style>
	.page {
		max-width: 1180px;
	}

	h2 {
		font-size: 1.5rem;
		font-weight: 600;
		margin-bottom: 0.25rem;
	}

	h3 {
		font-size: 1rem;
		font-weight: 600;
		margin: 0;
	}

	h4 {
		font-size: 0.9375rem;
		font-weight: 600;
		margin: 0;
	}

	.subtitle,
	.panel-note,
	.row-meta,
	.category-card p,
	.summary-note,
	.result-label {
		color: var(--text-secondary);
	}

	.subtitle {
		margin: 0;
		font-size: 0.875rem;
	}

	.header-row,
	.panel-header,
	.section-header,
	.inline-heading {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.header-row {
		margin-bottom: 1.5rem;
	}

	.quick-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.header-actions,
	.inline-badges,
	.field-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.summary-grid,
	.metrics-grid,
	.panel-grid,
	.catalog-grid,
	.library-grid {
		display: grid;
		gap: 1rem;
	}

	.summary-grid {
		grid-template-columns: repeat(4, minmax(0, 1fr));
		margin-bottom: 1.5rem;
	}

	.summary-card {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.summary-label,
	.result-label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.summary-value {
		font-size: 1.875rem;
		line-height: 1;
	}

	.metrics-section {
		margin-bottom: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.metrics-grid {
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	}

	.chart-panel,
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.trace-note {
		font-size: 0.75rem;
		color: var(--text-muted);
		font-family: monospace;
	}

	.panel-grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin-bottom: 1.5rem;
	}

	.category-grid,
	.bridge-columns {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}

	.category-card,
	.catalog-card,
	.library-card,
	.calibration-result,
	.list-row,
	.device-row {
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-card-hover);
	}

	.category-card,
	.catalog-card,
	.library-card,
	.calibration-result {
		padding: 0.875rem;
	}

	.category-top {
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
	}

	.category-dot {
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 999px;
		flex: none;
		margin-top: 0.2rem;
	}

	.category-card p,
	.catalog-card p {
		margin: 0.2rem 0 0;
		font-size: 0.8125rem;
	}

	.category-stats {
		margin-top: 0.75rem;
		display: flex;
		justify-content: space-between;
		font-size: 0.8125rem;
	}

	.bridge-controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
		gap: 0.75rem;
		margin: 1rem 0;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.8125rem;
	}

	select {
		background: var(--bg-card-hover);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		padding: 0.55rem 0.75rem;
	}

	.list-row,
	.device-row,
	.catalog-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.list-row,
	.device-row {
		padding: 0.75rem;
	}

	.device-list,
	.alert-list,
	.stack {
		display: flex;
		flex-direction: column;
	}

	.device-headline {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
	}

	.device-main {
		flex: 1;
		min-width: 0;
	}

	.device-health,
	.device-actions {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.catalog-grid,
	.library-grid {
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		margin-top: 1rem;
	}

	.result-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.75rem;
		margin-top: 0.75rem;
	}

	.alert-list {
		gap: 0.5rem;
	}

	.alert-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
	}

	.alert-warn {
		background: rgba(245, 158, 11, 0.06);
	}

	.alert-critical {
		background: rgba(239, 68, 68, 0.08);
	}

	.alert-msg {
		flex: 1;
	}

	.alert-time {
		font-family: monospace;
		color: var(--text-muted);
		font-size: 0.75rem;
	}

	.dismiss-btn {
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: 1rem;
		cursor: pointer;
	}

	.empty-state {
		padding: 1rem 0;
		font-size: 0.875rem;
		color: var(--text-muted);
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 4rem 0;
	}

	@media (max-width: 980px) {
		.summary-grid,
		.panel-grid,
		.bridge-columns {
			grid-template-columns: 1fr;
		}

		.bridge-controls {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 720px) {
		.header-row,
		.section-header,
		.panel-header,
		.inline-heading,
		.list-row,
		.device-row,
		.catalog-card {
			flex-direction: column;
			align-items: stretch;
		}

		.category-grid,
		.result-grid {
			grid-template-columns: 1fr;
		}

		.device-health,
		.device-actions {
			justify-content: flex-start;
		}

		.quick-links {
			justify-content: flex-start;
		}
	}
</style>
