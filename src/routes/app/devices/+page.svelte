<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Devices Page
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { devicesApi } from '$lib/api/endpoints';
	import { WsChannel } from '$lib/api/ws';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let catalog = $state<Record<string, unknown>[]>([]);
	let connected = $state<Record<string, unknown>[]>([]);
	let liveData = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let connecting = $state('');
	let wsDevices: WsChannel | null = null;

	onMount(async () => {
		await Promise.allSettled([
			devicesApi.catalog().then(c => { catalog = c; }),
			devicesApi.status().then(s => { connected = s; })
		]);
		loading = false;

		wsDevices = new WsChannel('/ws/devices');
		wsDevices.onmessage(msg => {
			if (msg.type === 'eeg_data' || msg.type === 'hr_data') {
				liveData = { ...liveData, ...msg.data as Record<string, unknown>, updated: Date.now() };
			} else if (msg.type === 'connected') {
				refreshStatus();
			} else if (msg.type === 'disconnected') {
				refreshStatus();
			}
		});
		wsDevices.connect();
	});

	onDestroy(() => {
		wsDevices?.close();
	});

	async function refreshStatus() {
		try {
			connected = await devicesApi.status();
		} catch {}
	}

	async function connectDevice(deviceType: string) {
		connecting = deviceType;
		try {
			await devicesApi.connect(deviceType);
			await refreshStatus();
			addToast(`${deviceType} connected`, 'success');
		} catch {
			addToast(`Failed to connect ${deviceType}`, 'error');
		}
		connecting = '';
	}

	async function disconnectDevice(deviceId: string) {
		try {
			await devicesApi.disconnect(deviceId);
			await refreshStatus();
			addToast('Device disconnected', 'info');
		} catch {
			addToast('Failed to disconnect', 'error');
		}
	}
</script>

<svelte:head>
	<title>Devices — Fluctara</title>
</svelte:head>

<TierGate required="premium">
	<div class="page">
		<h2>Devices</h2>
		<p class="subtitle">Connect EEG headsets, heart rate monitors, and biometric sensors</p>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			{#if connected.length > 0}
				<section>
					<h3>Connected</h3>
					<div class="device-grid">
						{#each connected as dev}
							<Card>
								<div class="device-card">
									<div class="dev-header">
										<strong>{dev.device_type ?? 'Unknown'}</strong>
										<Badge variant="success">Active</Badge>
									</div>
									<div class="dev-id">{dev.device_id ?? ''}</div>
									<Button variant="secondary" size="sm"
										onclick={() => disconnectDevice(String(dev.device_id))}>
										Disconnect
									</Button>
								</div>
							</Card>
						{/each}
					</div>
				</section>
			{/if}

			{#if liveData}
				<section>
					<h3>Live Data</h3>
					<Card>
						<div class="live-data">
							{#each Object.entries(liveData).filter(([k]) => k !== 'updated') as [key, val]}
								<div class="metric">
									<span class="metric-label">{key}</span>
									<span class="metric-value">
										{typeof val === 'number' ? val.toFixed(2) : JSON.stringify(val)}
									</span>
								</div>
							{/each}
						</div>
					</Card>
				</section>
			{/if}

			<section>
				<h3>Available Devices</h3>
				<div class="device-grid">
					{#each catalog as dev}
						<Card hover>
							<div class="device-card">
								<strong>{dev.name ?? dev.device_type ?? 'Device'}</strong>
								<p class="dev-desc">{dev.description ?? ''}</p>
								<Button
									variant="primary" size="sm"
									loading={connecting === String(dev.device_type)}
									onclick={() => connectDevice(String(dev.device_type))}
								>
									Connect
								</Button>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 900px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }

	section { margin-bottom: 2rem; }

	.device-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 0.75rem;
	}

	.device-card {
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.dev-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}

	.dev-id { font-size: 0.75rem; color: var(--text-muted); font-family: monospace; }
	.dev-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }

	.live-data {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 0.75rem;
		padding: 1rem;
	}

	.metric { display: flex; flex-direction: column; gap: 0.25rem; }
	.metric-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); }
	.metric-value { font-size: 1rem; font-weight: 600; font-family: monospace; }

	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
