<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Lazarus Kuramoto Sync
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { lazarusApi } from '$lib/api/endpoints';
	import { biofeedback } from '$lib/stores/biofeedback.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { kuramoto } from '$lib/ccw/runtime/kuramoto/kuramoto-runtime.svelte';
	import type { TargetId } from '$lib/ccw/runtime/kuramoto/types';

	let serverTargets = $state<string[]>([]);
	let serverSession = $state<Record<string, unknown> | null>(null);
	let selectedTarget = $state<TargetId>('focus');
	let loading = $state(true);
	let serverPollHandle: ReturnType<typeof setInterval> | null = null;

	const relatedStations = [
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/monitor', label: 'Monitor' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/voice', label: 'Voice AI' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/somatic', label: 'Somatic' }
	];

	onMount(async () => {
		try {
			serverTargets = await lazarusApi.targets();
			serverSession = await lazarusApi.session();
		} catch {
			// server offline — local simulator still runs
		} finally {
			loading = false;
		}
	});

	onDestroy(() => {
		stopServerPoll();
		kuramoto.stop();
	});

	function stopServerPoll() {
		if (serverPollHandle !== null) {
			clearInterval(serverPollHandle);
			serverPollHandle = null;
		}
	}

	function startServerPoll() {
		stopServerPoll();
		serverPollHandle = setInterval(async () => {
			try {
				const coherence = biofeedback.hrv_rmssd ? 0.7 : 0.5;
				serverSession = await lazarusApi.update(0.5, coherence);
			} catch {
				stopServerPoll();
			}
		}, 1000);
	}

	async function startSession() {
		try {
			kuramoto.start(selectedTarget);
			addToast(`Lazarus sync started: ${selectedTarget}`, 'success');
			try {
				serverSession = await lazarusApi.startSession(selectedTarget);
				startServerPoll();
			} catch {
				// server offline — local simulator keeps running
			}
		} catch (error) {
			addToast(`Failed to start: ${(error as Error).message}`, 'error');
		}
	}

	async function stopSession() {
		kuramoto.stop();
		stopServerPoll();
		if (serverSession) {
			try {
				await lazarusApi.stopSession();
			} catch {
				// swallow — local stop already happened
			}
		}
		serverSession = null;
		addToast('Lazarus sync stopped', 'info');
	}

	function nudgeCoupling(delta: number) {
		kuramoto.adjustCoupling(delta);
	}

	function formatClock(sec: number): string {
		const total = Math.max(0, Math.floor(sec));
		const m = Math.floor(total / 60);
		const s = total % 60;
		return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	}

	// Build an SVG phase-plot. Oscillators render as dots on a unit circle;
	// the order-parameter vector extends from the centre to the mean phase
	// with magnitude R.
	const plotRadius = 130;
	const plotCentre = 150;

	function oscillatorDots() {
		const phases = kuramoto.state?.phases;
		if (!phases) return [] as Array<{ x: number; y: number }>;
		const dots: Array<{ x: number; y: number }> = [];
		for (const phase of phases) {
			dots.push({
				x: plotCentre + plotRadius * Math.cos(phase),
				y: plotCentre + plotRadius * Math.sin(phase)
			});
		}
		return dots;
	}

	function orderVector() {
		const r = kuramoto.orderParameter;
		const psi = kuramoto.meanPhaseRad;
		return {
			x: plotCentre + plotRadius * r * Math.cos(psi),
			y: plotCentre + plotRadius * r * Math.sin(psi)
		};
	}

	const orderPct = $derived(Math.round(kuramoto.orderParameter * 100));
	const order = $derived(orderVector());
	const dots = $derived(oscillatorDots());
</script>

<svelte:head><title>Lazarus — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<h2>Lazarus System</h2>
		<p class="subtitle">
			Multi-scale Kuramoto synchronisation. A 32-oscillator population runs locally in the
			browser — the phase plot and order parameter update at 30 Hz whether or not the server
			is reachable. Server is consulted for target catalogue and session logging.
		</p>
		<div class="top-actions">
			<a href="/app/scpn"><Button variant="secondary">Open SCPN</Button></a>
			{#each relatedStations as station}
				<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
			{/each}
			<a href="/app/evs-dashboard"><Button variant="ghost">Open EVS Dashboard</Button></a>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<div class="grid">
				<Card>
					<div class="panel">
						<h3>Session Control</h3>
						{#if !kuramoto.playing}
							<div class="field">
								<label for="target">Target state</label>
								<select id="target" bind:value={selectedTarget}>
									{#each kuramoto.targets as target}
										<option value={target.id}>{target.label}</option>
									{/each}
								</select>
							</div>
							<p class="muted target-description">
								{kuramoto.targets.find((t) => t.id === selectedTarget)?.description ?? ''}
							</p>
							<Button variant="primary" onclick={startSession}>
								{#snippet children()}Begin Lazarus sync{/snippet}
							</Button>
							{#if serverTargets.length > 0}
								<p class="muted small">
									Server reports {serverTargets.length} remote target{serverTargets.length === 1 ? '' : 's'}
									— local catalogue covers {kuramoto.targets.length}.
								</p>
							{:else}
								<p class="muted small">Server offline — local catalogue only.</p>
							{/if}
						{:else}
							<div class="active-info">
								<Badge variant="success">Sync active</Badge>
								<span class="target-name">{kuramoto.active?.label}</span>
								<span class="target-id">{kuramoto.active?.id}</span>
								<div class="coupling-row">
									<span class="label">Coupling</span>
									<Button variant="ghost" size="sm" onclick={() => nudgeCoupling(-0.5)}>
										{#snippet children()}−0.5{/snippet}
									</Button>
									<span class="value">{kuramoto.active?.config.couplingForce.toFixed(2)}</span>
									<Button variant="ghost" size="sm" onclick={() => nudgeCoupling(0.5)}>
										{#snippet children()}+0.5{/snippet}
									</Button>
								</div>
								<Button variant="secondary" onclick={stopSession}>
									{#snippet children()}Stop session{/snippet}
								</Button>
							</div>
						{/if}
					</div>
				</Card>

				{#if kuramoto.playing && kuramoto.state}
					<Card>
						<div class="panel">
							<h3>Real-time dynamics</h3>
							<div class="metric-row">
								<span class="label">Order parameter (R)</span>
								<span class="value accent">{orderPct}%</span>
							</div>
							<div class="progress-bg">
								<div class="progress-fill" style:width="{orderPct}%"></div>
							</div>
							<div class="metric-row">
								<span class="label">Oscillators</span>
								<span class="value">{kuramoto.oscillatorCount}</span>
							</div>
							<div class="metric-row">
								<span class="label">Steps</span>
								<span class="value">{kuramoto.stepCount}</span>
							</div>
							<div class="metric-row">
								<span class="label">Elapsed</span>
								<span class="value">{formatClock(kuramoto.elapsedSec)}</span>
							</div>
							<div class="metric-row">
								<span class="label">Mean phase ψ</span>
								<span class="value">{kuramoto.meanPhaseRad.toFixed(3)} rad</span>
							</div>
							{#if serverSession}
								<p class="muted small">
									Server session: R {((serverSession.r_global as number) ?? 0).toFixed(3)} ·
									steps {String(serverSession.step_count ?? 0)}
								</p>
							{/if}
						</div>
					</Card>
				{/if}
			</div>

			{#if kuramoto.playing && kuramoto.state}
				<Card>
					<div class="plot-panel">
						<h3>Phase portrait</h3>
						<svg viewBox="0 0 300 300" class="phase-plot" aria-label="Oscillator phase portrait">
							<circle
								cx={plotCentre}
								cy={plotCentre}
								r={plotRadius}
								class="unit-circle"
							/>
							{#each dots as dot}
								<circle cx={dot.x} cy={dot.y} r="3" class="oscillator-dot" />
							{/each}
							<line
								x1={plotCentre}
								y1={plotCentre}
								x2={order.x}
								y2={order.y}
								class="order-vector"
							/>
							<circle cx={order.x} cy={order.y} r="5" class="order-tip" />
						</svg>
						<p class="muted small">
							Each dot is one of {kuramoto.oscillatorCount} oscillators; the cyan vector is the
							complex order parameter. Vector length = R; angle = mean phase ψ.
						</p>
					</div>
				</Card>
			{/if}
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 900px; }
	h2 { font-size: 1.5rem; font-weight: 700; margin: 0; color: var(--accent-purple); }
	.subtitle {
		color: var(--text-secondary);
		font-size: 0.875rem;
		margin-bottom: 1.5rem;
		max-width: 72ch;
	}
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.panel { padding: 1.5rem; display: flex; flex-direction: column; gap: 0.85rem; }
	h3 {
		font-size: 0.875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		margin: 0;
	}
	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	label { font-size: 0.75rem; color: var(--text-secondary); }
	select {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		color: var(--text-primary);
		padding: 0.5rem;
		border-radius: var(--radius-md);
		font-size: 0.875rem;
	}
	.muted { color: var(--text-secondary); margin: 0; }
	.muted.small { font-size: 0.8rem; }
	.target-description { font-size: 0.85rem; }
	.active-info { display: flex; flex-direction: column; gap: 0.7rem; align-items: flex-start; }
	.target-name {
		font-size: 1.125rem;
		font-weight: 700;
		color: var(--accent-cyan);
		text-transform: capitalize;
	}
	.target-id {
		font-size: 0.75rem;
		color: var(--text-muted);
		font-family: monospace;
	}
	.coupling-row {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.85rem;
	}
	.coupling-row .label { color: var(--text-secondary); }
	.coupling-row .value {
		color: var(--text-primary);
		font-family: monospace;
		min-width: 3ch;
	}
	.metric-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-top: 0.2rem;
	}
	.label { font-size: 0.8125rem; color: var(--text-muted); }
	.value { font-family: monospace; font-weight: 600; color: var(--text-primary); }
	.value.accent { color: var(--accent-cyan); font-size: 1.25rem; }
	.progress-bg {
		height: 8px;
		background: var(--bg-primary);
		border-radius: 4px;
		overflow: hidden;
		margin: 0.5rem 0;
	}
	.progress-fill {
		height: 100%;
		background: linear-gradient(90deg, var(--accent-cyan), var(--accent-purple));
		transition: width 0.3s ease;
	}
	.plot-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.phase-plot {
		width: min(100%, 360px);
		aspect-ratio: 1;
		align-self: center;
	}
	.phase-plot .unit-circle {
		fill: none;
		stroke: var(--border);
		stroke-width: 1.5;
	}
	.phase-plot .oscillator-dot {
		fill: var(--accent-purple);
		opacity: 0.7;
	}
	.phase-plot .order-vector {
		stroke: var(--accent-cyan);
		stroke-width: 2;
	}
	.phase-plot .order-tip {
		fill: var(--accent-cyan);
	}
	.center { display: flex; justify-content: center; padding: 4rem; }
	@media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
</style>
