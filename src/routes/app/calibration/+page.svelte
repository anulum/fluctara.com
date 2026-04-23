<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Calibration Page
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { evsApi } from '$lib/api/endpoints';
	import {
		analyseBaseline,
		normaliseBandPower
	} from '$lib/ccw/runtime/baseline-profile/profile';
	import { BAND_ORDER } from '$lib/ccw/runtime/baseline-profile/types';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type CalibrationStep = 'intro' | 'measuring' | 'done' | 'error';

	let step = $state<CalibrationStep>('intro');
	let progress = $state(0);
	let baseline = $state<Record<string, number> | null>(null);
	let error = $state('');
	let timer: ReturnType<typeof setInterval> | null = null;

	const DURATION_S = 30;

	async function startCalibration() {
		step = 'measuring';
		progress = 0;
		error = '';

		try {
			await evsApi.baselineStart();

			timer = setInterval(() => {
				progress = Math.min(progress + 100 / (DURATION_S * 10), 100);
			}, 100);

			await new Promise((resolve) => setTimeout(resolve, DURATION_S * 1000));

			if (timer) clearInterval(timer);
			progress = 100;

			const result = await evsApi.baselineFinalize();
			baseline = result;
			step = 'done';
		} catch (err: unknown) {
			if (timer) clearInterval(timer);
			error = err instanceof Error ? err.message : 'Calibration failed';
			step = 'error';
		}
	}

	function retry() {
		step = 'intro';
		baseline = null;
		error = '';
		progress = 0;
	}

	const BAND_COLOUR: Record<string, string> = {
		delta: '#6366f1',
		theta: '#06b6d4',
		alpha: '#22c55e',
		beta: '#f59e0b',
		gamma: '#ef4444'
	};

	let analysis = $derived.by(() => {
		if (!baseline) return null;
		return analyseBaseline(normaliseBandPower(baseline));
	});
</script>

<svelte:head>
	<title>Baseline Calibration — Fluctara</title>
</svelte:head>

<div class="calibration">
	{#if step === 'intro'}
		<Card>
			<div class="content">
				<div class="icon" aria-hidden="true">&#9881;</div>
				<h2>Baseline Calibration</h2>
			<p class="description">
				We'll measure your resting brain activity for {DURATION_S} seconds.
				This establishes your personal baseline so Fluctara can accurately
				measure your entrainment response.
			</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/hardware"><Button variant="primary" size="sm">Hardware</Button></a>
				<a href="/app/biometrics"><Button variant="secondary" size="sm">Biometrics</Button></a>
				<a href="/app/evs-dashboard"><Button variant="ghost" size="sm">EVS Dashboard</Button></a>
				<a href="/app/monitor"><Button variant="ghost" size="sm">Monitor</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop Dashboard</Button></a>
				<a href="/app/devices"><Button variant="ghost" size="sm">Devices</Button></a>
				<a href="/app/clinical"><Button variant="ghost" size="sm">Clinical</Button></a>
				<a href="/app/alerts"><Button variant="ghost" size="sm">Alerts</Button></a>
				<a href="/app/cgm"><Button variant="ghost" size="sm">CGM</Button></a>
				<a href="/app/biofeedback"><Button variant="ghost" size="sm">Biofeedback</Button></a>
			</div>

			<div class="instructions">
					<h3>Before you begin</h3>
					<ul>
						<li>Put on your headphones</li>
						<li>Sit comfortably in a quiet space</li>
						<li>Close your eyes when the measurement begins</li>
						<li>Try to relax — don't focus on anything specific</li>
					</ul>
				</div>

				<div class="actions">
					<Button variant="primary" onclick={startCalibration}>
						Begin Calibration
					</Button>
					<Button variant="secondary" onclick={() => goto('/app')}>
						Skip for now
					</Button>
				</div>
			</div>
		</Card>

	{:else if step === 'measuring'}
		<Card>
			<div class="content measuring">
				<h2>Measuring baseline…</h2>
				<p class="description">Close your eyes and relax. This will take {DURATION_S} seconds.</p>

				<div class="progress-ring" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
					<svg viewBox="0 0 120 120" class="ring-svg">
						<circle cx="60" cy="60" r="52" class="ring-bg" />
						<circle
							cx="60" cy="60" r="52"
							class="ring-fill"
							stroke-dasharray={2 * Math.PI * 52}
							stroke-dashoffset={2 * Math.PI * 52 * (1 - progress / 100)}
						/>
					</svg>
					<span class="ring-text">{Math.round(progress)}%</span>
				</div>

				<div class="pulse-indicator">
					<span class="pulse-dot"></span>
					<span class="pulse-label">Recording</span>
				</div>
			</div>
		</Card>

	{:else if step === 'done'}
		<Card>
			<div class="content result">
				<div class="result-icon" aria-hidden="true">&#10003;</div>
				<h2>Calibration Complete</h2>
				<p class="description">
					Your baseline has been recorded. Fluctara will use this as a reference
					point to measure how effectively audio protocols entrain your brain activity.
				</p>

				{#if baseline}
					<div class="baseline-grid" aria-label="Baseline measurements">
						{#each Object.entries(baseline) as [band, power]}
							<div class="baseline-item">
								<span class="band-name">{band}</span>
								<span class="band-value">{typeof power === 'number' ? power.toFixed(2) : power}</span>
							</div>
						{/each}
					</div>
				{/if}

				{#if analysis && analysis.totalPower > 0}
					<div class="profile-panel" aria-label="Baseline profile">
						<div class="profile-head">
							<span class="profile-label">Profile</span>
							{#if analysis.dominantBand}
								<Badge variant="info">dominant: {analysis.dominantBand}</Badge>
							{/if}
						</div>

						<div class="profile-bars">
							{#each BAND_ORDER as band}
								{@const frac = analysis.relative[band]}
								{@const pct = frac * 100}
								<div class="band-row">
									<span class="band-row-label">{band}</span>
									<div class="band-track">
										<div class="band-fill"
											style:width="{Math.min(100, Math.max(0, pct)).toFixed(1)}%"
											style:background={BAND_COLOUR[band]}></div>
									</div>
									<span class="band-row-pct">{pct.toFixed(0)}%</span>
								</div>
							{/each}
						</div>

						<div class="profile-ratios">
							{#if analysis.alphaThetaRatio !== undefined}
								<span class="profile-ratio">α/θ {analysis.alphaThetaRatio.toFixed(2)}</span>
							{/if}
							{#if analysis.betaAlphaRatio !== undefined}
								<span class="profile-ratio">β/α {analysis.betaAlphaRatio.toFixed(2)}</span>
							{/if}
							<span class="profile-ratio">entropy {analysis.spectralEntropy.toFixed(2)}</span>
						</div>

						{#if analysis.flags.length > 0}
							<ul class="profile-flags">
								{#each analysis.flags as flag}
									<li class="profile-flag {flag.severity}">
										<Badge variant={flag.severity === 'warn' ? 'warning' : 'info'}>{flag.severity}</Badge>
										<span>{flag.message}</span>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="profile-ok">All bands within resting range.</p>
						{/if}
					</div>
				{/if}

				<div class="actions">
					<Button variant="primary" onclick={() => {
						devicesRuntime.captureCurrentSnapshot();
						goto('/app/player');
					}}>
						Start First Session
					</Button>
					<Button variant="secondary" onclick={() => goto('/app')}>
						Go to Dashboard
					</Button>
				</div>
			</div>
		</Card>

	{:else if step === 'error'}
		<Card>
			<div class="content result">
				<div class="error-icon" aria-hidden="true">!</div>
				<h2>Calibration Issue</h2>
				<p class="description">{error || 'Something went wrong during calibration.'}</p>
				<div class="actions">
					<Button variant="primary" onclick={retry}>Try Again</Button>
					<Button variant="secondary" onclick={() => goto('/app')}>Skip for now</Button>
				</div>
			</div>
		</Card>
	{/if}
</div>

<style>
	.calibration {
		max-width: 520px;
		margin: 0 auto;
	}

	.content {
		padding: 2rem 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	.icon, .result-icon, .error-icon {
		width: 3.5rem;
		height: 3.5rem;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.5rem;
		margin: 0 auto;
	}

	.icon {
		background: color-mix(in srgb, var(--accent-cyan) 15%, transparent);
		color: var(--accent-cyan);
	}

	.result-icon {
		background: var(--accent-green);
		color: var(--bg-primary);
	}

	.error-icon {
		background: var(--accent-red);
		color: white;
		font-weight: 700;
	}

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		text-align: center;
	}

	h3 {
		font-size: 0.9375rem;
		font-weight: 600;
	}

	.description {
		color: var(--text-secondary);
		font-size: 0.875rem;
		text-align: center;
		line-height: 1.5;
	}

	.instructions {
		background: var(--bg-input);
		border-radius: var(--radius-md);
		padding: 1rem 1.25rem;
	}

	.instructions ul {
		margin-top: 0.5rem;
		padding-left: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.instructions li {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.actions {
		display: flex;
		justify-content: center;
		gap: 0.75rem;
		margin-top: 0.5rem;
	}

	.measuring {
		text-align: center;
		align-items: center;
	}

	.progress-ring {
		position: relative;
		width: 140px;
		height: 140px;
		margin: 0.5rem auto;
	}

	.ring-svg {
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}

	.ring-bg {
		fill: none;
		stroke: var(--border);
		stroke-width: 6;
	}

	.ring-fill {
		fill: none;
		stroke: var(--accent-cyan);
		stroke-width: 6;
		stroke-linecap: round;
		transition: stroke-dashoffset 0.1s linear;
	}

	.ring-text {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.5rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--accent-cyan);
	}

	.pulse-indicator {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	.pulse-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent-red);
		animation: pulse 1.5s ease-in-out infinite;
	}

	.pulse-label {
		font-size: 0.75rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	@keyframes pulse {
		0%, 100% { opacity: 1; transform: scale(1); }
		50% { opacity: 0.4; transform: scale(1.3); }
	}

	.result {
		text-align: center;
		align-items: center;
	}

	.baseline-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
		gap: 0.5rem;
		width: 100%;
	}

	.baseline-item {
		background: var(--bg-input);
		border-radius: var(--radius-md);
		padding: 0.75rem;
		text-align: center;
	}

	.band-name {
		display: block;
		font-size: 0.6875rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		margin-bottom: 0.25rem;
	}

	.band-value {
		font-size: 1.125rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--accent-cyan);
	}

	/* Profile panel */
	.profile-panel {
		background: var(--bg-input);
		border-radius: var(--radius-md);
		padding: 0.9rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		width: 100%;
		text-align: left;
	}
	.profile-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.profile-label {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-muted);
	}
	.profile-bars {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.band-row {
		display: grid;
		grid-template-columns: 3rem 1fr 2.5rem;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.75rem;
	}
	.band-row-label {
		text-transform: capitalize;
		color: var(--text-secondary);
	}
	.band-track {
		height: 8px;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: 4px;
		overflow: hidden;
	}
	.band-fill {
		height: 100%;
		transition: width 0.25s ease-out;
	}
	.band-row-pct {
		font-family: monospace;
		text-align: right;
		color: var(--text-primary);
	}
	.profile-ratios {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.profile-ratio {
		font-family: monospace;
		font-size: 0.72rem;
		padding: 0.15rem 0.5rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-secondary);
	}
	.profile-flags {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.profile-flag {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-size: 0.78rem;
		color: var(--text-secondary);
		line-height: 1.35;
	}
	.profile-ok {
		font-size: 0.78rem;
		color: #86efac;
		margin: 0;
	}

	@media (max-width: 480px) {
		.content { padding: 1.25rem 1rem; }
		.baseline-grid { grid-template-columns: 1fr 1fr; }
	}
</style>
