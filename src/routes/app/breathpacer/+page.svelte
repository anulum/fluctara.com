<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Breath Pacer Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { breathPacerApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	const relatedSurfaces = [
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/biometrics', label: 'Biometric Dashboard' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/alerts', label: 'Alerts' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
	] as const;

	type BreathPattern = {
		id: string;
		name: string;
		description: string;
		inhale: number;
		hold_in?: number;
		inhale2?: number;
		exhale: number;
		hold_out?: number;
		frequency_hz: number;
		breaths_per_min: number;
		benefits?: string[];
		recommended_for?: string[];
	};

	type BreathStatus = {
		service: string;
		status: string;
		version: string;
		available_patterns: string[];
		default_resonance_hz: number;
		features: string[];
	};

	type PatternsEnvelope = {
		patterns: Record<string, BreathPattern>;
		count: number;
	};

	type ResonanceEnvelope = {
		user_id: string;
		resonance_frequency_hz: number;
		breaths_per_minute: number;
		inhale_seconds: number;
		exhale_seconds: number;
		is_default: boolean;
		status?: string;
	};

	type RecommendationEnvelope = {
		recommended_pattern: BreathPattern;
		reason: string;
		user_resonance_applied: boolean;
	};

	type BreathSessionState = {
		session_id: string;
		is_active: boolean;
		is_paused?: boolean;
		is_complete?: boolean;
		pattern_id?: string;
		pattern_name?: string;
		current_phase?: string;
		phase_progress?: number;
		cycle_count?: number;
		elapsed_seconds?: number;
		remaining_seconds?: number;
		coherence?: number;
		coherence_level?: string;
		breaths_per_min?: number;
		target_frequency_hz?: number;
		summary?: Record<string, unknown>;
	};

	type HrvUpdateEnvelope = {
		coherence: number;
		coherence_avg: number;
		coherence_level: string;
		sample_count: number;
	};

	let serviceStatus = $state<BreathStatus | null>(null);
	let patterns = $state<Record<string, BreathPattern>>({});
	let recommendation = $state<RecommendationEnvelope | null>(null);
	let resonance = $state<ResonanceEnvelope | null>(null);
	let sessionState = $state<BreathSessionState | null>(null);
	let hrvUpdate = $state<HrvUpdateEnvelope | null>(null);
	let stopSummary = $state<Record<string, unknown> | null>(null);
	let error = $state('');
	let loading = $state(true);
	let refreshing = $state(false);

	let userId = $state(auth.user?.id ?? '');
	let goal = $state('stress relief');
	let selectedPatternId = $state('coherence');
	let durationMinutes = $state('6');
	let resonanceFrequency = $state('0.10');
	let customInhale = $state('');
	let customHoldIn = $state('');
	let customExhale = $state('');
	let customHoldOut = $state('');
	let rrIntervals = $state('860, 845, 830, 818, 804, 790, 776, 764, 750, 738');
	let hrvHeartRate = $state('66');
	let sessionId = $state('');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Breath pacer request failed';
	}

	function numericValue(value: string): number | undefined {
		const trimmed = value.trim();
		return trimmed ? Number(trimmed) : undefined;
	}

	function metric(value: unknown, digits = 2): string {
		return typeof value === 'number' ? value.toFixed(digits) : 'n/a';
	}

	function parseIntervals(value: string): number[] {
		return value
			.split(/[,\s]+/)
			.map((item) => Number(item.trim()))
			.filter((item) => Number.isFinite(item));
	}

	function selectedPattern(): BreathPattern | null {
		return patterns[selectedPatternId] ?? null;
	}

	async function loadStatus() {
		serviceStatus = (await breathPacerApi.status()) as BreathStatus;
	}

	async function loadPatterns() {
		const result = (await breathPacerApi.patterns()) as PatternsEnvelope;
		patterns = result.patterns ?? {};
		if (!patterns[selectedPatternId]) {
			selectedPatternId = Object.keys(patterns)[0] ?? 'coherence';
		}
	}

	async function loadResonance() {
		if (!userId) {
			resonance = null;
			return;
		}
		resonance = (await breathPacerApi.userResonance(userId)) as ResonanceEnvelope;
		resonanceFrequency = String(resonance.resonance_frequency_hz ?? resonanceFrequency);
	}

	async function refreshSession() {
		if (!sessionId) return;
		sessionState = (await breathPacerApi.sessionState(sessionId)) as BreathSessionState;
	}

	async function loadPage() {
		loading = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadPatterns(), loadResonance()]);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function refreshBreathPacer() {
		refreshing = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadPatterns(), loadResonance(), refreshSession()]);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			refreshing = false;
		}
	}

	async function saveResonance() {
		if (!userId) {
			error = 'Sign in to save resonance settings';
			return;
		}
		error = '';
		try {
			resonance = (await breathPacerApi.setUserResonance(userId, Number(resonanceFrequency))) as ResonanceEnvelope;
			await loadResonance();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function recommendPattern() {
		if (!userId) {
			error = 'Sign in to get a personalized pattern';
			return;
		}
		error = '';
		try {
			recommendation = (await breathPacerApi.recommend(goal, userId)) as RecommendationEnvelope;
			selectedPatternId = recommendation.recommended_pattern.id;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function startSession() {
		if (!userId) {
			error = 'Sign in to start a breath session';
			return;
		}
		error = '';
		try {
			const config: Record<string, unknown> = {
				pattern_id: selectedPatternId,
				duration_minutes: Number(durationMinutes),
				enable_audio_cues: true,
				enable_haptic_cues: false,
				target_coherence: 0.7
			};
			if (customInhale.trim()) {
				config.custom_inhale = Number(customInhale);
				config.custom_hold_in = numericValue(customHoldIn) ?? 0;
				config.custom_exhale = numericValue(customExhale) ?? Number(customInhale);
				config.custom_hold_out = numericValue(customHoldOut) ?? 0;
			}
			const result = await breathPacerApi.startSession(config, userId);
			sessionId = String((result as Record<string, unknown>).session_id ?? '');
			stopSummary = null;
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function updateHrv() {
		if (!sessionId) return;
		error = '';
		try {
			hrvUpdate = (await breathPacerApi.updateHrv(
				sessionId,
				parseIntervals(rrIntervals),
				numericValue(hrvHeartRate)
			)) as HrvUpdateEnvelope;
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function pauseSession() {
		if (!sessionId) return;
		error = '';
		try {
			await breathPacerApi.pauseSession(sessionId);
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function resumeSession() {
		if (!sessionId) return;
		error = '';
		try {
			await breathPacerApi.resumeSession(sessionId);
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function stopSession() {
		if (!sessionId) return;
		error = '';
		try {
			stopSummary = await breathPacerApi.stopSession(sessionId);
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(() => {
		void loadPage();
	});
</script>

<svelte:head><title>Breath Pacer — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Breath Pacer</h2>
				<p class="lead">
					Standalone breath pacing on the `/api/v2/breath-pacer/*` contract: personalised resonance tuning, pattern recommendation, and live coherence updates from RR intervals.
				</p>
			</div>
			<Button variant="secondary" onclick={refreshBreathPacer} loading={loading || refreshing}>
				{#snippet children()}Refresh breath pacer{/snippet}
			</Button>
		</div>
		<div class="header-actions">
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Service</p>
				<p class="metric">{serviceStatus?.status ?? 'loading'}</p>
				<p class="muted">{serviceStatus?.service ?? 'breath_pacer'} · v{serviceStatus?.version ?? 'n/a'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Patterns</p>
				<p class="metric">{serviceStatus?.available_patterns?.length ?? Object.keys(patterns).length}</p>
				<p class="muted">Multiple standalone breathing protocols are available.</p>
			</Card>
			<Card>
				<p class="eyebrow">Resonance</p>
				<p class="metric">{metric(resonance?.breaths_per_minute, 1)}</p>
				<p class="muted">{metric(resonance?.resonance_frequency_hz, 3)} Hz target frequency</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>User Resonance</h3>
				<div class="stack">
					<Input label="User ID" bind:value={userId} placeholder="default" />
					<Input label="Resonance frequency" bind:value={resonanceFrequency} type="number" step="0.001" />
					<Button variant="primary" onclick={saveResonance}>
						{#snippet children()}Save resonance{/snippet}
					</Button>
					<div class="kv-list">
						<div class="kv"><span>Breaths per minute</span><strong>{metric(resonance?.breaths_per_minute, 1)}</strong></div>
						<div class="kv"><span>Inhale / exhale</span><strong>{metric(resonance?.inhale_seconds, 1)}s / {metric(resonance?.exhale_seconds, 1)}s</strong></div>
						<div class="kv"><span>Preset</span><strong>{resonance?.is_default ? 'default' : 'custom'}</strong></div>
					</div>
				</div>
			</Card>

			<Card>
				<h3>Recommendation</h3>
				<div class="stack">
					<Input label="Goal" bind:value={goal} placeholder="stress relief" />
					<Button variant="secondary" onclick={recommendPattern}>
						{#snippet children()}Recommend pattern{/snippet}
					</Button>
					{#if recommendation}
						<div class="recommendation">
							<p class="alert-title">{recommendation.recommended_pattern.name}</p>
							<p class="muted">{recommendation.reason}</p>
							<p class="muted">Resonance adjusted: {recommendation.user_resonance_applied ? 'yes' : 'no'}</p>
						</div>
					{:else}
						<p class="muted">Use the goal recommender to pick a standalone-style breathing pattern.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<h3>Start Session</h3>
				<div class="stack">
					<label class="field">
						<span class="label">Pattern</span>
						<select bind:value={selectedPatternId}>
							{#each Object.values(patterns) as pattern}
								<option value={pattern.id}>{pattern.name}</option>
							{/each}
						</select>
					</label>
					<Input label="Duration minutes" bind:value={durationMinutes} type="number" />
					<Input label="Custom inhale" bind:value={customInhale} type="number" step="0.1" />
					<Input label="Custom hold in" bind:value={customHoldIn} type="number" step="0.1" />
					<Input label="Custom exhale" bind:value={customExhale} type="number" step="0.1" />
					<Input label="Custom hold out" bind:value={customHoldOut} type="number" step="0.1" />
					<Button variant="primary" onclick={startSession}>
						{#snippet children()}Start breath session{/snippet}
					</Button>
					<div class="session-pill">
						<span>Session ID</span>
						<strong>{sessionId || 'not started'}</strong>
					</div>
				</div>
			</Card>

			<Card>
				<h3>Selected Pattern</h3>
				{#if selectedPattern()}
					<div class="pattern-card">
						<p class="alert-title">{selectedPattern()?.name}</p>
						<p class="muted">{selectedPattern()?.description}</p>
						<div class="kv-list">
							<div class="kv"><span>Breaths/min</span><strong>{metric(selectedPattern()?.breaths_per_min, 1)}</strong></div>
							<div class="kv"><span>Frequency</span><strong>{metric(selectedPattern()?.frequency_hz, 3)} Hz</strong></div>
							<div class="kv"><span>Inhale / exhale</span><strong>{metric(selectedPattern()?.inhale, 1)}s / {metric(selectedPattern()?.exhale, 1)}s</strong></div>
						</div>
						{#if selectedPattern()?.benefits?.length}
							<p class="muted">Benefits: {selectedPattern()?.benefits?.join(', ')}</p>
						{/if}
					</div>
				{:else}
					<p class="muted">Loading pattern catalogue.</p>
				{/if}
			</Card>

			<Card>
				<h3>Live Session</h3>
				{#if sessionState}
					<div class="monitor-metrics">
						<div class="metric-card">
							<span>Phase</span>
							<strong>{sessionState.current_phase ?? 'n/a'}</strong>
						</div>
						<div class="metric-card">
							<span>Progress</span>
							<strong>{metric(sessionState.phase_progress, 2)}</strong>
						</div>
						<div class="metric-card">
							<span>Coherence</span>
							<strong>{metric(sessionState.coherence, 3)}</strong>
						</div>
						<div class="metric-card">
							<span>Level</span>
							<strong>{sessionState.coherence_level ?? 'n/a'}</strong>
						</div>
					</div>
					<div class="action-row">
						<Button variant="ghost" onclick={pauseSession} disabled={!sessionState.is_active || !!sessionState.is_paused}>
							{#snippet children()}Pause session{/snippet}
						</Button>
						<Button variant="ghost" onclick={resumeSession} disabled={!sessionState.is_paused}>
							{#snippet children()}Resume session{/snippet}
						</Button>
						<Button variant="danger" onclick={stopSession} disabled={!sessionId}>
							{#snippet children()}Stop session{/snippet}
						</Button>
					</div>
				{:else}
					<p class="muted">Start a breath session to stream phase and coherence state.</p>
				{/if}
			</Card>

			<Card>
				<h3>HRV Update</h3>
				<div class="stack">
					<Input label="RR intervals" bind:value={rrIntervals} placeholder="860, 845, 830, ..." />
					<Input label="Heart rate" bind:value={hrvHeartRate} type="number" />
					<Button variant="secondary" onclick={updateHrv} disabled={!sessionId}>
						{#snippet children()}Update HRV{/snippet}
					</Button>
					{#if hrvUpdate}
						<div class="kv-list breath-hrv-result">
							<div class="kv"><span>Instant coherence</span><strong>{metric(hrvUpdate.coherence, 3)}</strong></div>
							<div class="kv"><span>Rolling average</span><strong>{metric(hrvUpdate.coherence_avg, 3)}</strong></div>
							<div class="kv"><span>Level</span><strong>{hrvUpdate.coherence_level}</strong></div>
						</div>
					{:else}
						<p class="muted">Send at least 2 RR intervals. The compat engine produces meaningful coherence after larger samples.</p>
					{/if}
				</div>
			</Card>

			<div class="breath-session-summary">
				<Card>
					<h3>Session Summary</h3>
					{#if stopSummary}
						<div class="kv-list">
							<div class="kv"><span>Duration</span><strong>{String(stopSummary.duration_seconds ?? 'n/a')}</strong></div>
							<div class="kv"><span>Average coherence</span><strong>{String(stopSummary.average_coherence ?? 'n/a')}</strong></div>
							<div class="kv"><span>Samples</span><strong>{String(stopSummary.sample_count ?? '0')}</strong></div>
						</div>
					{:else if sessionState?.summary}
						<pre>{JSON.stringify(sessionState.summary, null, 2)}</pre>
					{:else}
						<p class="muted">Stopping the session returns a compat summary with coherence history statistics.</p>
					{/if}
				</Card>
			</div>
		</div>
	</div>
</TierGate>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.page-header h2 {
		margin: 0 0 0.35rem;
	}

	.lead {
		margin: 0;
		color: var(--text-secondary);
		max-width: 72ch;
	}

	.hero-grid,
	.content-grid,
	.monitor-metrics {
		display: grid;
		gap: 1rem;
	}

	.hero-grid {
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	}

	.content-grid {
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		align-items: start;
	}

	.monitor-metrics {
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.eyebrow,
	.label {
		margin: 0;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.metric {
		margin: 0.35rem 0 0;
		font-size: clamp(1.9rem, 3vw, 2.4rem);
		font-weight: 700;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.field select {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-secondary);
		color: inherit;
	}

	.muted {
		margin: 0;
		color: var(--text-secondary);
	}

	.error {
		margin: 0;
		color: var(--accent-red, #ef4444);
	}

	.kv-list {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.kv,
	.metric-card,
	.session-pill,
	.recommendation,
	.pattern-card {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.8rem 0.95rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 76%, transparent);
	}

	.metric-card,
	.recommendation,
	.pattern-card {
		flex-direction: column;
		align-items: flex-start;
	}

	.alert-title {
		margin: 0;
		font-weight: 700;
	}

	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 1rem;
	}

	pre {
		margin: 0;
		padding: 1rem;
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		overflow-x: auto;
		font-size: 0.8rem;
	}

	@media (max-width: 720px) {
		.page-header {
			flex-direction: column;
		}
	}
</style>
