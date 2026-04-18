// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Runtime (facade)
//
// Reactive state + public API for the devices page family. Heavy
// lifting lives in:
//   ./types            interfaces + constants + defaultMetrics
//   ./normalisers      toNumber, toStringValue, pushBounded,
//                      normaliseBridgeDevice / normaliseBridgeHealth,
//                      normaliseEegBands
//   ./metric-snapshot  applyMetricSnapshot (pure patch) + metricsToPayload

import { devicesApi, devicesCompatApi } from '$lib/api/endpoints';
import { WsChannel } from '$lib/api/ws';
import { session } from '$lib/stores/session.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import type { WsMessage } from '$lib/types/api';
import { applyMetricSnapshot, metricsToPayload } from './metric-snapshot';
import {
	normaliseBridgeDevice,
	normaliseBridgeHealth,
	pushBounded,
	pushBoundedTrace,
	toNumber
} from './normalisers';
import {
	defaultMetrics,
	EEG_TRACE_MAX,
	MAX_HISTORY,
	type BridgeDevice,
	type BridgeHealth,
	type DeviceAlert,
	type LiveDeviceMetrics
} from './types';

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

function syncSessionTelemetry() {
	session.heartRate = liveMetrics.heartRate;
	session.hrvRmssd = liveMetrics.hrvRmssd;
	session.hrvCoherence = liveMetrics.hrvCoherence;
	session.eegBands = liveMetrics.eegBands;
}

function pushAlert(message: string, severity = 'info') {
	const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	alerts = [
		{ id, severity, message, time: new Date().toLocaleTimeString() },
		...alerts.slice(0, 19)
	];
}

function ingestPatch(patch: ReturnType<typeof applyMetricSnapshot>) {
	if (!patch.changed) return;
	liveMetrics = { ...patch.next, updatedAt: Date.now() };
	if (patch.hrPush != null) hrHistory = pushBounded(hrHistory, patch.hrPush, MAX_HISTORY);
	if (patch.hrvPush != null) hrvHistory = pushBounded(hrvHistory, patch.hrvPush, MAX_HISTORY);
	if (patch.eegPush) eegTraceHistory = pushBoundedTrace(eegTraceHistory, patch.eegPush, EEG_TRACE_MAX);
	syncSessionTelemetry();
}

function ingest(data: Record<string, unknown>, hint?: string) {
	ingestPatch(applyMetricSnapshot(liveMetrics, data, hint));
}

function reconcileStreamingIds() {
	const knownIds = new Set(bridgeDevices.map((device) => device.device_id));
	bridgeStreamingIds = bridgeStreamingIds.filter((deviceId) => knownIds.has(deviceId));

	const connectedIds = bridgeDevices.filter((d) => d.connected).map((d) => d.device_id);
	const streamingCount = toNumber(bridgeStatus?.devices_streaming);

	if (streamingCount === 0) {
		bridgeStreamingIds = [];
		return;
	}
	if (streamingCount != null && connectedIds.length > 0 && streamingCount >= connectedIds.length) {
		bridgeStreamingIds = connectedIds;
	}
}

async function refreshStatus() {
	try {
		connectedDevices = await devicesApi.status();
	} catch {
		/* best-effort */
	}
}

async function refreshData() {
	try {
		const data = await devicesApi.data();
		if (data && typeof data === 'object') ingest(data as Record<string, unknown>);
	} catch {
		/* best-effort */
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

	if (results[0].status === 'fulfilled') bridgeDevices = results[0].value.map(normaliseBridgeDevice);
	if (results[1].status === 'fulfilled') bridgeDashboard = results[1].value;
	if (results[2].status === 'fulfilled') bridgeHealth = results[2].value.map(normaliseBridgeHealth);
	if (results[3].status === 'fulfilled') bridgeStatus = results[3].value;
	if (results[4].status === 'fulfilled') bridgeAvailable = results[4].value;
	if (results[5].status === 'fulfilled') supportedEegDevices = results[5].value;
	if (results[6].status === 'fulfilled') bridgeLibraries = results[6].value;
	if (results[7].status === 'fulfilled') serialPorts = results[7].value;
	if (results[8].status === 'fulfilled') {
		const aggregated = results[8].value.aggregated;
		if (aggregated && typeof aggregated === 'object') {
			ingest({
				heart_rate: (aggregated as Record<string, unknown>).heart_rate_mean,
				hrv_rmssd: (aggregated as Record<string, unknown>).hrv_mean
			});
		}
	}
	if (results[9].status === 'fulfilled') {
		const samples = results[9].value.samples;
		if (samples && typeof samples === 'object') {
			ingest({ hrv_rmssd: (samples as Record<string, unknown>).hrv_rmssd });
		}
	}
	if (results[10].status === 'fulfilled') ingest(results[10].value);
	if (results[11].status === 'fulfilled') ingest(results[11].value);

	reconcileStreamingIds();
}

function handleWsMessage(msg: WsMessage) {
	if (msg.type === 'connected' || msg.type === 'disconnected') {
		void refreshStatus();
		return;
	}
	if (msg.type === 'alert' || msg.type === 'biometric_alert') {
		const payload = (
			msg.data && typeof msg.data === 'object' ? msg.data : msg
		) as Record<string, unknown>;
		pushAlert(
			(payload.message as string) ?? (payload.detail as string) ?? 'Biometric alert',
			(payload.severity as string) ?? 'warning'
		);
		return;
	}
	const payload =
		msg.data && typeof msg.data === 'object'
			? (msg.data as Record<string, unknown>)
			: (msg as unknown as Record<string, unknown>);
	ingest(payload, msg.type);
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
				if (results[0].status === 'fulfilled') catalog = results[0].value;
				if (results[1].status === 'fulfilled') connectedDevices = results[1].value;
				if (
					results[2].status === 'fulfilled' &&
					results[2].value &&
					typeof results[2].value === 'object'
				) {
					ingest(results[2].value as Record<string, unknown>);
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
	get catalog() { return catalog; },
	get connectedDevices() { return connectedDevices; },
	get bridgeDevices() { return bridgeDevices; },
	get bridgeHealth() { return bridgeHealth; },
	get bridgeDashboard() { return bridgeDashboard; },
	get bridgeStatus() { return bridgeStatus; },
	get bridgeAvailable() { return bridgeAvailable; },
	get supportedEegDevices() { return supportedEegDevices; },
	get discoveredDevices() { return discoveredDevices; },
	get bleScanResults() { return bleScanResults; },
	get bridgeLibraries() { return bridgeLibraries; },
	get serialPorts() { return serialPorts; },
	get calibrationResult() { return calibrationResult; },
	get bridgeStreamingIds() { return bridgeStreamingIds; },
	get loading() { return loading; },
	get wsConnected() { return wsConnected; },
	get liveData() { return metricsToPayload(liveMetrics); },
	get heartRate() { return liveMetrics.heartRate; },
	get hrvRmssd() { return liveMetrics.hrvRmssd; },
	get hrvSdnn() { return liveMetrics.hrvSdnn; },
	get hrvLfHf() { return liveMetrics.hrvLfHf; },
	get hrvCoherence() { return liveMetrics.hrvCoherence; },
	get spo2() { return liveMetrics.spo2; },
	get temperature() { return liveMetrics.temperature; },
	get eda() { return liveMetrics.eda; },
	get glucose() { return liveMetrics.glucose; },
	get eegBands() { return liveMetrics.eegBands; },
	get updatedAt() { return liveMetrics.updatedAt; },
	get hrHistory() { return hrHistory; },
	get hrvHistory() { return hrvHistory; },
	get eegTraceHistory() { return eegTraceHistory; },
	get alerts() { return alerts; },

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
		if (results[0].status === 'fulfilled') discoveredDevices = results[0].value;
		if (results[1].status === 'fulfilled') bleScanResults = results[1].value;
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
		if (deviceType === 'eeg') await devicesCompatApi.eegDisconnect(deviceId);
		else if (deviceType === 'ble') await devicesCompatApi.bleDisconnect(deviceId);
		else await devicesCompatApi.disconnectDiscovered(deviceId);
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
		bridgeStreamingIds = bridgeDevices.filter((d) => d.connected).map((d) => d.device_id);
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
		ingest(data);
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
