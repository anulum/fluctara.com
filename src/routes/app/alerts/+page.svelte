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
	import {
		normaliseAlertRecord,
		summariseAlerts,
		triageAlerts
	} from '$lib/ccw/runtime/alert-triage/triage';
	import type { AlertRecord, AlertSeverity } from '$lib/ccw/runtime/alert-triage/types';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';

	let loading = $state(true);
	let current = $state<Record<string, unknown> | null>(null);
	let evaluated = $state<Record<string, unknown> | null>(null);
	let correlation = $state<Record<string, unknown> | null>(null);
	let windowMinutes = $state(60);

	function harvestAlertRecords(
		deviceAlerts: ReadonlyArray<(typeof devicesRuntime.alerts)[number]>,
		evaluatedPayload: Record<string, unknown> | null
	): AlertRecord[] {
		const out: AlertRecord[] = [];
		for (const d of deviceAlerts) {
			const normalised = normaliseAlertRecord(d as unknown as Record<string, unknown>);
			if (normalised) out.push(normalised);
		}
		if (evaluatedPayload) {
			const candidates = evaluatedPayload.alerts ?? evaluatedPayload.items ?? null;
			if (Array.isArray(candidates)) {
				for (const raw of candidates) {
					if (raw && typeof raw === 'object') {
						const normalised = normaliseAlertRecord(raw as Record<string, unknown>);
						if (normalised) out.push(normalised);
					}
				}
			}
		}
		return out;
	}

	function severityVariant(severity: AlertSeverity): 'danger' | 'warning' | 'info' {
		return severity === 'critical' ? 'danger' : severity === 'warn' ? 'warning' : 'info';
	}

	function formatAgeMinutes(minutes: number | undefined): string {
		if (minutes === undefined) return '—';
		if (minutes < 1) return '< 1 min';
		if (minutes < 60) return `${minutes.toFixed(0)} min`;
		if (minutes < 1440) return `${(minutes / 60).toFixed(1)} h`;
		return `${(minutes / 1440).toFixed(1)} d`;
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

	let rawAlerts = $derived(harvestAlertRecords(devicesRuntime.alerts, evaluated));
	let triaged = $derived(triageAlerts(rawAlerts));
	let digest = $derived(summariseAlerts(rawAlerts, windowMinutes));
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
					<p class="eyebrow">Total alerts</p>
					<h2>{digest.total}</h2>
					<p>{digest.unacknowledged} unacknowledged.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Severity</p>
					<div class="sev-row">
						<span class="sev-chip sev-critical">{digest.bySeverity.critical} critical</span>
						<span class="sev-chip sev-warn">{digest.bySeverity.warn} warn</span>
						<span class="sev-chip sev-info">{digest.bySeverity.info} info</span>
					</div>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Rate (last {windowMinutes} min)</p>
					<h2>{digest.ratePerHour.toFixed(1)} / h</h2>
					<p>{digest.criticalInWindow} critical in window.</p>
					<div class="window-switch">
						{#each [15, 60, 240, 1440] as mins}
							<button class="wsw" class:active={windowMinutes === mins}
								onclick={() => windowMinutes = mins}>
								{mins < 60 ? `${mins}m` : mins < 1440 ? `${mins / 60}h` : '24h'}
							</button>
						{/each}
					</div>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Top sources</p>
					{#if digest.bySource.length === 0}
						<p class="muted">No sources yet.</p>
					{:else}
						<ul class="source-list">
							{#each digest.bySource.slice(0, 4) as src}
								<li>
									<span class="src-name">{src.source}</span>
									<span class="src-count">
										{src.count}
										{#if src.criticalCount > 0}
											<span class="src-crit">· {src.criticalCount} critical</span>
										{/if}
									</span>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Triage — priority-ranked</h2>
			{#if triaged.length === 0}
				<Card><div class="empty">No alerts to triage.</div></Card>
			{:else}
				<div class="list">
					{#each triaged.slice(0, 20) as alert}
						<Card>
							<div class="triage-card">
								<div class="triage-head">
									<Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
									<strong class="triage-msg">{alert.message}</strong>
									<span class="triage-score">{alert.priorityScore.toFixed(0)}</span>
								</div>
								<div class="triage-meta">
									<span>source: {alert.source}</span>
									<span>age: {formatAgeMinutes(alert.ageMinutes)}</span>
									{#if alert.acknowledged}
										<Badge variant="default">dismissed</Badge>
									{:else}
										<Button variant="ghost" size="sm" onclick={() => devicesRuntime.dismissAlert(alert.id)}>Dismiss</Button>
									{/if}
								</div>
							</div>
						</Card>
					{/each}
				</div>
			{/if}
		</section>

		<section class="grid2">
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
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
	.grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.sev-row { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem; }
	.sev-chip { font-size: 0.78rem; font-weight: 600; padding: 0.2rem 0.55rem; border-radius: 999px; font-family: monospace; }
	.sev-chip.sev-critical { background: rgba(239, 68, 68, 0.15); color: #fca5a5; }
	.sev-chip.sev-warn { background: rgba(245, 158, 11, 0.15); color: #fcd34d; }
	.sev-chip.sev-info { background: rgba(6, 182, 212, 0.15); color: #67e8f9; }
	.window-switch { display: flex; gap: 0.25rem; margin-top: 0.5rem; }
	.wsw { background: none; border: 1px solid var(--border); color: var(--text-secondary); border-radius: var(--radius-md); padding: 0.15rem 0.5rem; font-size: 0.72rem; cursor: pointer; font-family: monospace; }
	.wsw.active { color: var(--accent-cyan); border-color: var(--accent-cyan); }
	.source-list { list-style: none; padding: 0; margin: 0.4rem 0 0 0; display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.82rem; }
	.source-list li { display: flex; justify-content: space-between; gap: 0.5rem; }
	.src-name { color: var(--text-primary); }
	.src-count { font-family: monospace; color: var(--text-secondary); }
	.src-crit { color: #fca5a5; margin-left: 0.35rem; }
	.triage-card { padding: 0.85rem 1rem; display: flex; flex-direction: column; gap: 0.4rem; }
	.triage-head { display: flex; align-items: center; gap: 0.6rem; }
	.triage-msg { flex: 1; font-size: 0.9rem; }
	.triage-score { font-family: monospace; font-weight: 700; color: var(--accent-cyan); min-width: 2rem; text-align: right; }
	.triage-meta { display: flex; align-items: center; gap: 0.75rem; font-size: 0.76rem; color: var(--text-muted); flex-wrap: wrap; }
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
