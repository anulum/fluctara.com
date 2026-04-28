<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Theta-Gamma Coupling Panel
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { thetaGammaApi } from '$lib/api/endpoints';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type RecordMap = Record<string, unknown>;

	let protocols = $state<RecordMap[]>([]);
	let modes = $state<RecordMap[]>([]);
	let targets = $state<RecordMap[]>([]);
	let selectedTarget = $state('working_memory');
	let iafHz = $state(10);
	let thetaFreq = $state(6);
	let memoryItems = $state(7);
	let personalized = $state<RecordMap | null>(null);
	let gammaCalc = $state<RecordMap | null>(null);
	let session = $state<RecordMap | null>(null);
	let sessionState = $state<RecordMap | null>(null);
	let loading = $state(true);
	let busy = $state('');
	let error = $state('');

	onMount(loadPanel);

	function asRecord(value: unknown): RecordMap {
		return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordMap : {};
	}

	function asList(value: unknown): RecordMap[] {
		return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') as RecordMap[] : [];
	}

	function num(value: unknown): number | null {
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	function text(value: unknown): string {
		return String(value ?? '—').replace(/_/g, ' ');
	}

	function fixed(value: unknown, digits = 1): string {
		const n = num(value);
		return n == null ? '—' : n.toFixed(digits);
	}

	function pct(value: unknown): number {
		const n = num(value);
		return n == null ? 0 : Math.round(Math.max(0, Math.min(1, n)) * 100);
	}

	function protocolParams(protocol: RecordMap): RecordMap {
		return asRecord(protocol.parameters);
	}

	let selectedProtocol = $derived.by(() =>
		protocols.find((protocol) => protocol.target === selectedTarget) ?? protocols[0] ?? null
	);
	let selectedParams = $derived.by(() => selectedProtocol ? protocolParams(selectedProtocol) : {});
	let personalisedParams = $derived.by(() =>
		asRecord(personalized?.personalized_parameters ?? personalized?.parameters)
	);
	let activeParams = $derived.by(() =>
		Object.keys(personalisedParams).length > 0 ? personalisedParams : selectedParams
	);
	let sessionId = $derived.by(() => String(session?.session_id ?? sessionState?.session_id ?? ''));
	let phaseName = $derived.by(() =>
		text(sessionState?.current_phase ?? sessionState?.phase ?? selectedProtocol?.name)
	);

	async function loadPanel() {
		loading = true;
		error = '';
		const [protocolResult, modeResult, targetResult, gammaResult] = await Promise.allSettled([
			thetaGammaApi.protocols(),
			thetaGammaApi.couplingModes(),
			thetaGammaApi.cognitiveTargets(),
			thetaGammaApi.calculateGamma(thetaFreq, memoryItems)
		]);

		if (protocolResult.status === 'fulfilled') {
			const body = protocolResult.value;
			protocols = asList(body.protocols ?? body);
			selectedTarget = String(protocols[0]?.target ?? selectedTarget);
		}
		if (modeResult.status === 'fulfilled') modes = asList(modeResult.value.modes);
		if (targetResult.status === 'fulfilled') targets = asList(targetResult.value.targets);
		if (gammaResult.status === 'fulfilled') gammaCalc = gammaResult.value;
		if (protocolResult.status === 'rejected') error = 'Theta-gamma catalogue unavailable';
		loading = false;
	}

	async function refreshGamma() {
		busy = 'gamma';
		try {
			gammaCalc = await thetaGammaApi.calculateGamma(thetaFreq, memoryItems);
			error = '';
		} catch {
			error = 'Gamma calculation failed';
		}
		busy = '';
	}

	async function personalize() {
		busy = 'personalize';
		try {
			personalized = await thetaGammaApi.personalize(selectedTarget, iafHz);
			error = '';
		} catch {
			error = 'Personalisation failed';
		}
		busy = '';
	}

	async function startSession() {
		busy = 'start';
		try {
			session = await thetaGammaApi.startSession(selectedTarget, iafHz);
			sessionState = await thetaGammaApi.sessionState(String(session.session_id), 0);
			error = '';
		} catch {
			error = 'Session start failed';
		}
		busy = '';
	}

	async function adjust(delta: number) {
		if (!sessionId) return;
		busy = delta > 0 ? 'up' : 'down';
		try {
			sessionState = await thetaGammaApi.adjustSession(sessionId, delta);
			error = '';
		} catch {
			error = 'Session adjustment failed';
		}
		busy = '';
	}

	async function endSession() {
		if (!sessionId) return;
		busy = 'end';
		try {
			sessionState = await thetaGammaApi.endSession(sessionId);
			session = null;
			error = '';
		} catch {
			error = 'Session end failed';
		}
		busy = '';
	}
</script>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Theta-gamma coupling</p>
			<h1>Theta-Gamma Coupling</h1>
		</div>
		<div class="hero-actions">
			<Button variant="secondary" onclick={loadPanel} loading={loading}>Refresh</Button>
			<Button variant="primary" onclick={startSession} loading={busy === 'start'}>Start Session</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if error}
			<Card><div class="notice">{error}</div></Card>
		{/if}

		<div class="control-grid">
			<Card>
				<div class="control-panel">
					<label>
						<span>Target</span>
						<select bind:value={selectedTarget}>
							{#each protocols as protocol}
								<option value={String(protocol.target)}>{text(protocol.name ?? protocol.target)}</option>
							{/each}
						</select>
					</label>
					<label>
						<span>IAF</span>
						<input type="number" min="7.5" max="13" step="0.1" bind:value={iafHz} />
					</label>
					<Button variant="secondary" onclick={personalize} loading={busy === 'personalize'}>Personalise</Button>
				</div>
			</Card>

			<Card>
				<div class="control-panel">
					<label>
						<span>Theta</span>
						<input type="number" min="4" max="8" step="0.1" bind:value={thetaFreq} />
					</label>
					<label>
						<span>Items</span>
						<input type="number" min="3" max="12" step="1" bind:value={memoryItems} />
					</label>
					<Button variant="secondary" onclick={refreshGamma} loading={busy === 'gamma'}>Calculate Gamma</Button>
				</div>
			</Card>
		</div>

		<div class="metrics-grid">
			<Card>
				<div class="metric">
					<span>Theta</span>
					<strong>{fixed(activeParams.theta_frequency ?? activeParams.theta_hz ?? thetaFreq, 2)} Hz</strong>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<span>Gamma</span>
					<strong>{fixed(activeParams.gamma_frequency ?? activeParams.gamma_hz ?? gammaCalc?.optimal_gamma, 2)} Hz</strong>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<span>Ratio</span>
					<strong>{fixed(activeParams.gamma_to_theta_ratio ?? gammaCalc?.gamma_to_theta_ratio, 1)}×</strong>
				</div>
			</Card>
			<Card>
				<div class="metric">
					<span>Coupling</span>
					<strong>{pct(sessionState?.coupling_strength ?? activeParams.coupling_strength)}%</strong>
				</div>
			</Card>
		</div>

		<Card>
			<div class="oscilloscope" aria-label="theta gamma coupling visualisation">
				{#each Array.from({ length: 18 }) as _, index}
					<div
						class="theta-bar"
						style:height={`${34 + Math.round(28 * Math.sin((index / 17) * Math.PI))}%`}
					>
						<span
							class="gamma-dot"
							style:transform={`translateY(${Math.round(10 * Math.cos(index * 1.7))}px)`}
						></span>
					</div>
				{/each}
			</div>
		</Card>

		<div class="detail-grid">
			<Card>
				<div class="detail-panel">
					<div class="detail-head">
						<div>
							<p class="eyebrow">Protocol</p>
							<h2>{text(selectedProtocol?.name)}</h2>
						</div>
						<Badge variant="info">{text(selectedProtocol?.coupling_mode)}</Badge>
					</div>
					<p>{text(selectedProtocol?.description)}</p>
					<div class="chip-row">
						<Badge variant="success">{text(selectedProtocol?.evidence_level)}</Badge>
						<Badge variant="info">{fixed(selectedProtocol?.duration_minutes, 0)} min</Badge>
					</div>
				</div>
			</Card>

			<Card>
				<div class="detail-panel">
					<div class="detail-head">
						<div>
							<p class="eyebrow">Session</p>
							<h2>{sessionId ? 'Active coupling' : 'Idle'}</h2>
						</div>
						<Badge variant={sessionId ? 'success' : 'info'}>{phaseName}</Badge>
					</div>
					<div class="session-actions">
						<Button variant="secondary" onclick={() => adjust(-0.05)} loading={busy === 'down'} disabled={!sessionId}>Reduce</Button>
						<Button variant="secondary" onclick={() => adjust(0.05)} loading={busy === 'up'} disabled={!sessionId}>Increase</Button>
						<Button variant="danger" onclick={endSession} loading={busy === 'end'} disabled={!sessionId}>End</Button>
					</div>
				</div>
			</Card>
		</div>

		<div class="list-grid">
			<Card>
				<h3>Cognitive Targets</h3>
				<div class="chip-row">
					{#each targets as target}
						<Badge variant={target.target === selectedTarget ? 'success' : 'info'}>{text(target.target)}</Badge>
					{/each}
				</div>
			</Card>
			<Card>
				<h3>Coupling Modes</h3>
				<div class="chip-row">
					{#each modes as mode}
						<Badge variant="info">{text(mode.mode)}</Badge>
					{/each}
				</div>
			</Card>
		</div>
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.25rem;
	}

	.hero,
	.control-grid,
	.metrics-grid,
	.detail-grid,
	.list-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 1rem;
		align-items: stretch;
	}

	.hero {
		align-items: end;
	}

	h1,
	h2,
	h3,
	p {
		margin: 0;
	}

	h1 {
		font-size: 2rem;
		line-height: 1.1;
	}

	h2 {
		font-size: 1.1rem;
		line-height: 1.2;
	}

	h3 {
		margin-bottom: 0.75rem;
		font-size: 1rem;
	}

	.eyebrow,
	.metric span,
	label span {
		color: var(--muted);
		font-size: 0.78rem;
		font-weight: 700;
		text-transform: uppercase;
	}

	.hero-actions,
	.session-actions,
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	.hero-actions {
		justify-content: flex-end;
	}

	.control-panel,
	.detail-panel,
	.metric {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	label {
		display: grid;
		gap: 0.35rem;
	}

	input,
	select {
		width: 100%;
		min-height: 2.5rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		color: var(--text);
		padding: 0 0.75rem;
	}

	.metric strong {
		font-size: 1.55rem;
	}

	.oscilloscope {
		display: grid;
		grid-template-columns: repeat(18, minmax(8px, 1fr));
		align-items: center;
		min-height: 190px;
		gap: 0.45rem;
		padding: 1rem;
		border-radius: 8px;
		background:
			linear-gradient(180deg, color-mix(in srgb, var(--accent-cyan) 10%, transparent), transparent),
			var(--surface-2);
		overflow: hidden;
	}

	.theta-bar {
		position: relative;
		min-height: 3rem;
		border-radius: 999px;
		background: linear-gradient(180deg, var(--accent-cyan), var(--accent-purple));
		box-shadow: 0 0 16px color-mix(in srgb, var(--accent-cyan) 35%, transparent);
	}

	.gamma-dot {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 0.5rem;
		height: 0.5rem;
		margin: -0.25rem 0 0 -0.25rem;
		border-radius: 999px;
		background: var(--accent-amber);
		box-shadow: 0 0 14px color-mix(in srgb, var(--accent-amber) 80%, transparent);
	}

	.detail-head {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		align-items: start;
	}

	.notice,
	.center {
		display: flex;
		min-height: 5rem;
		align-items: center;
		justify-content: center;
		color: var(--muted);
	}

	@media (max-width: 700px) {
		.page {
			padding: 1rem;
		}

		.hero-actions {
			justify-content: flex-start;
		}
	}
</style>
