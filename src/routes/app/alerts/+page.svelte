<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Alerts Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { spaceweatherApi } from '$lib/api/endpoints';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';

	let loading = $state(true);
	let current = $state<Record<string, unknown> | null>(null);
	let evaluated = $state<Record<string, unknown> | null>(null);
	let correlation = $state<Record<string, unknown> | null>(null);

	function alertLabel(alert: (typeof devicesRuntime.alerts)[number]) {
		const data = alert as unknown as Record<string, unknown>;
		return String(data.message ?? data.title ?? data.id ?? 'alert');
	}

	function alertSource(alert: (typeof devicesRuntime.alerts)[number]) {
		const data = alert as unknown as Record<string, unknown>;
		return String(data.source ?? data.category ?? 'device runtime');
	}

	onMount(async () => {
		await Promise.allSettled([
			spaceweatherApi.current().then((data) => { current = data; }),
			spaceweatherApi.hrvCorrelation().then((data) => { correlation = data; })
		]);
		loading = false;
	});

	async function evaluateAlerts() {
		try {
			evaluated = await spaceweatherApi.alertsEvaluate();
			addToast('Alerts evaluated', 'success');
		} catch {
			addToast('Alert evaluation failed', 'error');
		}
	}
</script>

<svelte:head>
	<title>Alerts — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone alerts tab</p>
			<h1>Alerts and warnings</h1>
			<p class="lede">Space-weather signals and device runtime alerts are now surfaced together.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/clinical"><Button variant="secondary">Clinical</Button></a>
				<a href="/app/biometrics"><Button variant="secondary">Biometrics</Button></a>
				<a href="/app/devices"><Button variant="secondary">Devices</Button></a>
				<a href="/app/hardware"><Button variant="secondary">Hardware</Button></a>
				<a href="/app/notifications"><Button variant="secondary">Notifications</Button></a>
				<a href="/app/cgm"><Button variant="secondary">CGM</Button></a>
				<a href="/app/evs-dashboard"><Button variant="secondary">EVS Dashboard</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="secondary">Closed-Loop</Button></a>
				<a href="/app/calibration"><Button variant="secondary">Calibration</Button></a>
				<a href="/app/biofeedback"><Button variant="secondary">Biofeedback</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Button variant="primary" onclick={evaluateAlerts}>Evaluate alerts</Button>
			<a href="/app/notifications"><Button variant="secondary">Open notifications</Button></a>
			<a href="/app/messages"><Button variant="secondary">Open messages</Button></a>
			<a href="/app/monitor"><Button variant="secondary">Open monitor</Button></a>
			<a href="/app/spaceweather"><Button variant="secondary">Open space weather</Button></a>
			<a href="/app/atlas"><Button variant="secondary">Open body atlas</Button></a>
			<a href="/app/somatic"><Button variant="secondary">Open somatic</Button></a>
			<a href="/app/closedloop-dashboard"><Button variant="secondary">Open closed-loop</Button></a>
			<a href="/app/recovery"><Button variant="secondary">Open recovery</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Device alerts</p>
					<h2>{devicesRuntime.alerts.length}</h2>
					<p>Live alerts coming from the shared device runtime.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Space weather</p>
					<h2>{current ? 'Loaded' : 'Unavailable'}</h2>
					<p>{current ? 'Current geomagnetic conditions are available.' : 'No current space-weather payload returned.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">HRV correlation</p>
					<h2>{correlation ? 'Loaded' : 'Unavailable'}</h2>
					<p>{correlation ? 'Alert correlation data is available.' : 'No correlation payload returned.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Evaluated alerts</p>
					<h2>{evaluated ? 'Ready' : 'Idle'}</h2>
					<p>{evaluated ? 'Alert evaluation has been refreshed.' : 'Use the action above to evaluate alerts.'}</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Device runtime alerts</h2>
			{#if devicesRuntime.alerts.length > 0}
				<div class="list">
					{#each devicesRuntime.alerts as alert}
						<Card hover={true}>
							<div class="alert-card">
								<div class="alert-head">
									<strong>{alertLabel(alert)}</strong>
									<Button variant="ghost" size="sm" onclick={() => devicesRuntime.dismissAlert(alert.id)}>Dismiss</Button>
								</div>
								<p>{alertSource(alert)}</p>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No device alerts right now.</div></Card>
			{/if}
		</section>

		<section class="block">
			<h2>Space-weather payload</h2>
			<Card>
				<div class="payload">
					{#if current}
						{#each Object.entries(current).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					{:else}
						<p class="muted">No current payload available.</p>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Evaluated alerts</h2>
			<Card>
				<div class="payload">
					{#if evaluated}
						{#each Object.entries(evaluated).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					{:else}
						<p class="muted">No evaluated alerts yet.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1000px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.alert-card { padding: 1rem; }
	.alert-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.payload { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { color: var(--text-secondary); text-align: right; overflow-wrap: anywhere; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .alert-head, .row { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
		.row span:last-child { text-align: left; }
	}
</style>
