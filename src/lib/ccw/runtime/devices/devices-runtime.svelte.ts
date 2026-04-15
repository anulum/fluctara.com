// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Runtime
import { devicesApi, devicesCompatApi } from '$lib/api/endpoints';
import { WsChannel } from '$lib/api/ws';
import { session } from '$lib/stores/session.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import type { WsMessage } from '$lib/types/api';

interface DeviceAlert {
	id: string;
	severity: string;
	message: string;
	time: string;
}

interface EEGBands {
	delta: number;
	theta: number;
	alpha: number;
	beta: number;
	gamma: number;
}

interface LiveDeviceMetrics {
	heartRate: number | null;
	hrvRmssd: number | null;
	hrvSdnn: number | null;
	hrvLfHf: number | null;
	hrvCoherence: number | null;
	spo2: number | null;
	temperature: number | null;
	eda: number | null;
	glucose: number | null;
	eegBands: EEGBands | null;
	updatedAt: number | null;
}

interface BridgeDevice {
	device_id: string;
	type: string;
	model: string;
	connected: boolean;
	connected_at: number | null;
	battery_pct: number | null;
	rssi: number | null;
	port?: string;
	address?: string;
}

interface BridgeHealth {
	device_id: string;
	battery_pct: number | null;
	rssi: number | null;
	connected: boolean;
	last_seen: number | null;
}

const MAX_HISTORY = 60;
const EEG_TRACE_MAX = 40;

const defaultMetrics: LiveDeviceMetrics = {
	heartRate: null,
	hrvRmssd: null,
	hrvSdnn: null,
	hrvLfHf: null,
	hrvCoherence: null,
	spo2: null,
	temperature: null,
	eda: null,
	glucose: null,
	eegBands: null,
	updatedAt: null
};

let catalog = $state<Record<string, unknown>[]>([]);
let connectedDevices = $state<Record<string, unknown>[]>([]);
let liveMetrics = $state<LiveDeviceMetrics>({ ...defaultMetrics });
let alerts = $state<DeviceAlert[]>([]);
let hrHistory = $state<number[]>([]);
let hrvHistory = $state<number[]>([]);
let eegTraceHistory = $state<number[][]>([]);
let loading = $state(false);
let wsConnected = $state(false);
let bridgeDevices = $state<BridgeDevice[]>([]);
let bridgeHealth = $state<BridgeHealth[]>([]);
let bridgeDashboard = $state<Record<string, unknown> | null>(null);
let bridgeStatus = $state<Record<string, unknown> | null>(null);
let bridgeAvailable = $state<Record<string, unknown> | null>(null);
let supportedEegDevices = $state<Record<string, unknown>[]>([]);
let discoveredDevices = $state<Record<string, unknown>[]>([]);
let bleScanResults = $state<Record<string, unknown>[]>([]);
let bridgeLibraries = $state<Record<string, unknown> | null>(null);
let serialPorts = $state<Record<string, unknown>[]>([]);
let calibrationResult = $state<Record<string, unknown> | null>(null);
let bridgeStreamingIds = $state<string[]>([]);

let wsDevices: WsChannel | null = null;
let bootstrapPromise: Promise<void> | null = null;
let bootstrapped = false;

function toNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toStringValue(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

function pushBounded(history: number[], next: number, max: number): number[] {
	return [...history.slice(-(max - 1)), next];
}

function pushBoundedTrace(history: number[][], next: number[], max: number): number[][] {
	return [...history.slice(-(max - 1)), next];
}

function normaliseEegBands(value: unknown): EEGBands | null {
	if (!value || typeof value !== 'object') return null;

	const source = value as Record<string, unknown>;
	const next: EEGBands = { delta: 0, theta: 0, alpha: 0, beta: 0, gamma: 0 };
	let hasValue = false;

	for (const key of Object.keys(next) as Array<keyof EEGBands>) {
		const numeric = toNumber(source[key]);
		if (numeric != null) {
			next[key] = numeric;
			hasValue = true;
		}
	}

	return hasValue ? next : null;
}

function normaliseBridgeDevice(value: Record<string, unknown>): BridgeDevice {
	return {
		device_id: toStringValue(value.device_id) ?? `bridge-${Math.random().toString(36).slice(2, 10)}`,
		type: toStringValue(value.type) ?? 'generic',
		model: toStringValue(value.model) ?? toStringValue(value.name) ?? 'Unknown device',
		connected: Boolean(value.connected),
		connected_at: toNumber(value.connected_at),
		battery_pct: toNumber(value.battery_pct),
		rssi: toNumber(value.rssi),
		port: toStringValue(value.port) ?? undefined,
		address: toStringValue(value.address) ?? undefined
	};
}

function normaliseBridgeHealth(value: Record<string, unknown>): BridgeHealth {
	return {
		device_id: toStringValue(value.device_id) ?? 'unknown',
		battery_pct: toNumber(value.battery_pct),
		rssi: toNumber(value.rssi),
		connected: Boolean(value.connected),
		last_seen: toNumber(value.last_seen)
	};
}

function markUpdated() {
	liveMetrics.updatedAt = Date.now();
}

function syncSessionTelemetry() {
	session.heartRate = liveMetrics.heartRate;
	session.hrvRmssd = liveMetrics.hrvRmssd;
	session.hrvCoherence = liveMetrics.hrvCoherence;
	session.eegBands = liveMetrics.eegBands;
}

function pushAlert(message: string, severity = 'info') {
	const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	alerts = [{
		id,
		severity,
		message,
		time: new Date().toLocaleTimeString()
	}, ...alerts.slice(0, 19)];
}

function applyMetricSnapshot(data: Record<string, unknown>, hint?: string) {
	let changed = false;

	const nextHeartRate = toNumber(
		data.heart_rate ?? data.bpm ?? (hint === 'hr_data' || hint === 'heart_rate' || hint === 'hr_update' ? data.value : undefined)
	);
	if (nextHeartRate != null) {
		liveMetrics.heartRate = nextHeartRate;
		hrHistory = pushBounded(hrHistory, nextHeartRate, MAX_HISTORY);
		changed = true;
	}

	const nextHrvRmssd = toNumber(
		data.hrv_rmssd ?? data.rmssd ?? (hint === 'hrv' || hint === 'hrv_update' ? data.value : undefined)
	);
	if (nextHrvRmssd != null) {
		liveMetrics.hrvRmssd = nextHrvRmssd;
		hrvHistory = pushBounded(hrvHistory, nextHrvRmssd, MAX_HISTORY);
		changed = true;
	}

	const nextHrvSdnn = toNumber(data.hrv_sdnn ?? data.sdnn);
	if (nextHrvSdnn != null) {
		liveMetrics.hrvSdnn = nextHrvSdnn;
		changed = true;
	}

	const nextHrvLfHf = toNumber(data.hrv_lf_hf ?? data.lf_hf_ratio);
	if (nextHrvLfHf != null) {
		liveMetrics.hrvLfHf = nextHrvLfHf;
		changed = true;
	}

	const nextHrvCoherence = toNumber(data.hrv_coherence ?? data.coherence);
	if (nextHrvCoherence != null) {
		liveMetrics.hrvCoherence = nextHrvCoherence;
		changed = true;
	}

	const nextSpo2 = toNumber(data.spo2 ?? (hint === 'spo2' || hint === 'spo2_update' ? data.value : undefined));
	if (nextSpo2 != null) {
		liveMetrics.spo2 = nextSpo2;
		changed = true;
	}

	const nextTemperature = toNumber(data.temperature ?? data.celsius ?? (hint === 'temperature' || hint === 'temperature_update' ? data.value : undefined));
	if (nextTemperature != null) {
		liveMetrics.temperature = nextTemperature;
		changed = true;
	}

	const nextEda = toNumber(data.eda ?? (hint === 'eda' || hint === 'eda_update' ? data.value : undefined));
	if (nextEda != null) {
		liveMetrics.eda = nextEda;
		changed = true;
	}

	const nextGlucose = toNumber(data.glucose ?? data.mg_dl ?? (hint === 'glucose' || hint === 'glucose_update' ? data.value : undefined));
	if (nextGlucose != null) {
		liveMetrics.glucose = nextGlucose;
		changed = true;
	}

		const nextEegBands = normaliseEegBands(
		data.eeg_bands
		?? data.powers
		?? (hint === 'eeg_bands' || hint === 'band_powers' || hint === 'eeg_data' ? data : null)
	);
	if (nextEegBands) {
		liveMetrics.eegBands = nextEegBands;
		eegTraceHistory = pushBoundedTrace(
			eegTraceHistory,
			[nextEegBands.delta, nextEegBands.theta, nextEegBands.alpha, nextEegBands.beta, nextEegBands.gamma],
			EEG_TRACE_MAX
		);
		changed = true;
	}

	if (changed) {
		markUpdated();
		syncSessionTelemetry();
	}
}

function liveDataRecord(): Record<string, unknown> | null {
	const data: Record<string, unknown> = {};
	if (liveMetrics.heartRate != null) data.heart_rate = liveMetrics.heartRate;
	if (liveMetrics.hrvRmssd != null) data.hrv_rmssd = liveMetrics.hrvRmssd;
	if (liveMetrics.hrvSdnn != null) data.hrv_sdnn = liveMetrics.hrvSdnn;
	if (liveMetrics.hrvLfHf != null) data.hrv_lf_hf = liveMetrics.hrvLfHf;
	if (liveMetrics.hrvCoherence != null) data.hrv_coherence = liveMetrics.hrvCoherence;
	if (liveMetrics.spo2 != null) data.spo2 = liveMetrics.spo2;
	if (liveMetrics.temperature != null) data.temperature = liveMetrics.temperature;
	if (liveMetrics.eda != null) data.eda = liveMetrics.eda;
	if (liveMetrics.glucose != null) data.glucose = liveMetrics.glucose;
	if (liveMetrics.eegBands) data.eeg_bands = liveMetrics.eegBands;
	if (liveMetrics.updatedAt != null) data.updated = liveMetrics.updatedAt;
	return Object.keys(data).length > 0 ? data : null;
}

function reconcileStreamingIds() {
	const knownIds = new Set(bridgeDevices.map((device) => device.device_id));
	bridgeStreamingIds = bridgeStreamingIds.filter((deviceId) => knownIds.has(deviceId));

	const connectedIds = bridgeDevices.filter((device) => device.connected).map((device) => device.device_id);
	const streamingCount = toNumber(bridgeStatus?.devices_streaming);

	if (streamingCount === 0) {
		bridgeStreamingIds = [];
		return;
	}

	if (streamingCount != null && connectedIds.length > 0 && streamingCount >= connectedIds.length) {
		bridgeStreamingIds = connectedIds;
	}
}

function applyBridgeTelemetry(payload: Record<string, unknown>) {
	applyMetricSnapshot(payload);
}

async function refreshStatus() {
	try {
		connectedDevices = await devicesApi.status();
	} catch {
		/* best-effort status refresh */
	}
}

async function refreshData() {
	try {
		const data = await devicesApi.data();
		if (data && typeof data === 'object') {
			applyMetricSnapshot(data as Record<string, unknown>);
		}
	} catch {
		/* best-effort data refresh */
	}
}

async function refreshBridgeState() {
	const results = await Promise.allSettled([
		devicesCompatApi.list(),
		devicesCompatApi.dashboard(),
		devicesCompatApi.allHealth(),
		devicesCompatApi.status(),
		devicesCompatApi.available(),
		devicesCompatApi.eegSupported(),
		devicesCompatApi.librariesStatus(),
		devicesCompatApi.serialPorts(),
		devicesCompatApi.aggregatedData(),
		devicesCompatApi.currentData(),
		devicesCompatApi.hrvData(),
		devicesCompatApi.heartRateData()
	]);

	if (results[0].status === 'fulfilled') {
		bridgeDevices = results[0].value.map((value) => normaliseBridgeDevice(value));
	}
	if (results[1].status === 'fulfilled') {
		bridgeDashboard = results[1].value;
	}
	if (results[2].status === 'fulfilled') {
		bridgeHealth = results[2].value.map((value) => normaliseBridgeHealth(value));
	}
	if (results[3].status === 'fulfilled') {
		bridgeStatus = results[3].value;
	}
	if (results[4].status === 'fulfilled') {
		bridgeAvailable = results[4].value;
	}
	if (results[5].status === 'fulfilled') {
		supportedEegDevices = results[5].value;
	}
	if (results[6].status === 'fulfilled') {
		bridgeLibraries = results[6].value;
	}
	if (results[7].status === 'fulfilled') {
		serialPorts = results[7].value;
	}
	if (results[8].status === 'fulfilled') {
		const aggregated = results[8].value.aggregated;
		if (aggregated && typeof aggregated === 'object') {
			applyBridgeTelemetry({
				heart_rate: (aggregated as Record<string, unknown>).heart_rate_mean,
				hrv_rmssd: (aggregated as Record<string, unknown>).hrv_mean
			});
		}
	}
	if (results[9].status === 'fulfilled') {
		const samples = results[9].value.samples;
		if (samples && typeof samples === 'object') {
			applyBridgeTelemetry({ hrv_rmssd: (samples as Record<string, unknown>).hrv_rmssd });
		}
	}
	if (results[10].status === 'fulfilled') {
		applyBridgeTelemetry(results[10].value);
	}
	if (results[11].status === 'fulfilled') {
		applyBridgeTelemetry(results[11].value);
	}

	reconcileStreamingIds();
}

function handleWsMessage(msg: WsMessage) {
	if (msg.type === 'connected' || msg.type === 'disconnected') {
		void refreshStatus();
		return;
	}

	if (msg.type === 'alert' || msg.type === 'biometric_alert') {
		const payload = (msg.data && typeof msg.data === 'object' ? msg.data : msg) as Record<string, unknown>;
		pushAlert(
			(payload.message as string) ?? (payload.detail as string) ?? 'Biometric alert',
			(payload.severity as string) ?? 'warning'
		);
		return;
	}

	const payload = msg.data && typeof msg.data === 'object'
		? msg.data as Record<string, unknown>
		: msg as unknown as Record<string, unknown>;

	applyMetricSnapshot(payload, msg.type);
}

async function bootstrap() {
	if (bootstrapped) return;
	if (bootstrapPromise) return bootstrapPromise;

	loading = true;
	bootstrapPromise = (async () => {
		await Promise.allSettled([
			(async () => {
				const results = await Promise.allSettled([
					devicesApi.catalog(),
					devicesApi.status(),
					devicesApi.data()
				]);

				if (results[0].status === 'fulfilled') {
					catalog = results[0].value;
				}
				if (results[1].status === 'fulfilled') {
					connectedDevices = results[1].value;
				}
				if (results[2].status === 'fulfilled' && results[2].value && typeof results[2].value === 'object') {
					applyMetricSnapshot(results[2].value as Record<string, unknown>);
				}
			})(),
			refreshBridgeState()
		]);

		bootstrapped = true;
		loading = false;
	})().finally(() => {
		bootstrapPromise = null;
		loading = false;
	});

	return bootstrapPromise;
}

export const devicesRuntime = {
	get catalog() {
		return catalog;
	},

	get connectedDevices() {
		return connectedDevices;
	},

	get bridgeDevices() {
		return bridgeDevices;
	},

	get bridgeHealth() {
		return bridgeHealth;
	},

	get bridgeDashboard() {
		return bridgeDashboard;
	},

	get bridgeStatus() {
		return bridgeStatus;
	},

	get bridgeAvailable() {
		return bridgeAvailable;
	},

	get supportedEegDevices() {
		return supportedEegDevices;
	},

	get discoveredDevices() {
		return discoveredDevices;
	},

	get bleScanResults() {
		return bleScanResults;
	},

	get bridgeLibraries() {
		return bridgeLibraries;
	},

	get serialPorts() {
		return serialPorts;
	},

	get calibrationResult() {
		return calibrationResult;
	},

	get bridgeStreamingIds() {
		return bridgeStreamingIds;
	},

	get loading() {
		return loading;
	},

	get wsConnected() {
		return wsConnected;
	},

	get liveData() {
		return liveDataRecord();
	},

	get heartRate() {
		return liveMetrics.heartRate;
	},

	get hrvRmssd() {
		return liveMetrics.hrvRmssd;
	},

	get hrvSdnn() {
		return liveMetrics.hrvSdnn;
	},

	get hrvLfHf() {
		return liveMetrics.hrvLfHf;
	},

	get hrvCoherence() {
		return liveMetrics.hrvCoherence;
	},

	get spo2() {
		return liveMetrics.spo2;
	},

	get temperature() {
		return liveMetrics.temperature;
	},

	get eda() {
		return liveMetrics.eda;
	},

	get glucose() {
		return liveMetrics.glucose;
	},

	get eegBands() {
		return liveMetrics.eegBands;
	},

	get updatedAt() {
		return liveMetrics.updatedAt;
	},

	get hrHistory() {
		return hrHistory;
	},

	get hrvHistory() {
		return hrvHistory;
	},

	get eegTraceHistory() {
		return eegTraceHistory;
	},

	get alerts() {
		return alerts;
	},

	bootstrap,

	connectStream() {
		if (wsDevices && wsConnected) return;

		wsDevices?.close();
		wsDevices = new WsChannel('/ws/devices');
		wsDevices.onmessage(handleWsMessage);
		wsDevices.connect();
		wsConnected = true;
		addToast('Device stream connected', 'success');
	},

	disconnectStream() {
		wsDevices?.close();
		wsDevices = null;
		wsConnected = false;
		addToast('Device stream disconnected', 'info');
	},

	async refresh() {
		await Promise.allSettled([refreshStatus(), refreshData(), refreshBridgeState()]);
	},

	async refreshBridge() {
		await refreshBridgeState();
	},

	async connectDevice(deviceType: string) {
		await devicesApi.connect(deviceType);
		await Promise.allSettled([refreshStatus(), refreshData()]);
		addToast(`${deviceType} connected`, 'success');
	},

	async disconnectDevice(deviceId: string) {
		await devicesApi.disconnect(deviceId);
		await Promise.allSettled([refreshStatus(), refreshData()]);
		addToast('Device disconnected', 'info');
	},

	async scanAll() {
		const results = await Promise.allSettled([
			devicesCompatApi.scan(),
			devicesCompatApi.bleScan(),
			refreshBridgeState()
		]);

		if (results[0].status === 'fulfilled') {
			discoveredDevices = results[0].value;
		}
		if (results[1].status === 'fulfilled') {
			bleScanResults = results[1].value;
		}

		addToast('Bridge discovery refreshed', 'success');
	},

	async scanBle() {
		bleScanResults = await devicesCompatApi.bleScan();
		addToast('BLE scan complete', 'success');
	},

	async connectDiscoveredDevice(deviceId: string, userId = 'default') {
		await devicesCompatApi.connectDiscovered(deviceId, userId);
		await refreshBridgeState();
		addToast('Discovered device connected', 'success');
	},

	async connectEegDevice(deviceName: string, port?: string) {
		await devicesCompatApi.eegConnect(deviceName, port);
		await refreshBridgeState();
		addToast(`${deviceName} connected`, 'success');
	},

	async connectBleDevice(address: string) {
		await devicesCompatApi.bleConnect(address);
		await refreshBridgeState();
		addToast('BLE device connected', 'success');
	},

	async disconnectBridgeDevice(deviceId: string, deviceType = 'generic') {
		if (deviceType === 'eeg') {
			await devicesCompatApi.eegDisconnect(deviceId);
		} else if (deviceType === 'ble') {
			await devicesCompatApi.bleDisconnect(deviceId);
		} else {
			await devicesCompatApi.disconnectDiscovered(deviceId);
		}

		bridgeStreamingIds = bridgeStreamingIds.filter((id) => id !== deviceId);
		await refreshBridgeState();
		addToast('Bridge device disconnected', 'info');
	},

	async disconnectAllBridge() {
		await devicesCompatApi.disconnectAll();
		bridgeStreamingIds = [];
		await refreshBridgeState();
		addToast('All bridge devices disconnected', 'info');
	},

	isBridgeStreaming(deviceId: string) {
		return bridgeStreamingIds.includes(deviceId);
	},

	async startBridgeStream(deviceId: string) {
		await devicesCompatApi.startDeviceStream(deviceId);
		bridgeStreamingIds = Array.from(new Set([...bridgeStreamingIds, deviceId]));
		await refreshBridgeState();
		addToast('Device stream started', 'success');
	},

	async stopBridgeStream(deviceId: string) {
		await devicesCompatApi.stopDeviceStream(deviceId);
		bridgeStreamingIds = bridgeStreamingIds.filter((id) => id !== deviceId);
		await refreshBridgeState();
		addToast('Device stream stopped', 'info');
	},

	async startAllStreams() {
		await devicesCompatApi.startStream();
		bridgeStreamingIds = bridgeDevices
			.filter((device) => device.connected)
			.map((device) => device.device_id);
		await refreshBridgeState();
		addToast('All bridge streams started', 'success');
	},

	async stopAllStreams() {
		await devicesCompatApi.stopStream();
		bridgeStreamingIds = [];
		await refreshBridgeState();
		addToast('All bridge streams stopped', 'info');
	},

	async calibrate(durationSeconds = 60, deviceId?: string) {
		calibrationResult = await devicesCompatApi.calibrate(durationSeconds, deviceId);
		addToast('Calibration complete', 'success');
	},

	ingestSnapshot(data: Record<string, unknown>) {
		applyMetricSnapshot(data);
	},

	dismissAlert(id: string) {
		alerts = alerts.filter((alert) => alert.id !== id);
	},

	reset() {
		wsDevices?.close();
		wsDevices = null;
		wsConnected = false;
		loading = false;
		bootstrapped = false;
		bootstrapPromise = null;
		catalog = [];
		connectedDevices = [];
		liveMetrics = { ...defaultMetrics };
		alerts = [];
		hrHistory = [];
		hrvHistory = [];
		eegTraceHistory = [];
		bridgeDevices = [];
		bridgeHealth = [];
		bridgeDashboard = null;
		bridgeStatus = null;
		bridgeAvailable = null;
		supportedEegDevices = [];
		discoveredDevices = [];
		bleScanResults = [];
		bridgeLibraries = null;
		serialPorts = [];
		calibrationResult = null;
		bridgeStreamingIds = [];
		session.heartRate = null;
		session.hrvRmssd = null;
		session.hrvCoherence = null;
		session.eegBands = null;
	}
};
