<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Therapy (CBT/ACT/DBT exercise library, outcome tracking, content generation)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { therapyApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { attachDevicesLiveStream } from '$lib/ccw/runtime/devices/live-stream.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import {
		familyLinkVariantByHref,
		filterFamilyLinksByHref,
		healthInsightFamilyLinks,
		monitoringFamilyLinks,
		therapySupportFamilyLinks
	} from '$lib/ccw/core/navigation/families';

	// Core state
	let frameworks = $state<Record<string, unknown>[]>([]);
	let exercises = $state<Record<string, unknown>[]>([]);
	let categories = $state<string[]>([]);
	let assessments = $state<Record<string, unknown>[]>([]);
	let moodHistory = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	const therapyMonitoringLinks = filterFamilyLinksByHref(monitoringFamilyLinks, [
		'/app/biometrics',
		'/app/biofeedback',
		'/app/monitor',
		'/app/cgm'
	]);
	const therapyHealthLinks = filterFamilyLinksByHref(healthInsightFamilyLinks, [
		'/app/therapy',
		'/app/sleep',
		'/app/breathpacer',
		'/app/wellness'
	]);

	// Filters
	let activeTab = $state<'exercises' | 'session' | 'assessments' | 'mood' | 'tools'>('exercises');
	let selectedFramework = $state<string>('');
	let selectedCategory = $state<string>('');

	// Exercise detail
	let selectedExercise = $state<Record<string, unknown> | null>(null);
	let exerciseLoading = $state(false);

	// Chat session
	let chatSession = $state<string | null>(null);
	let chatMessages = $state<Record<string, unknown>[]>([]);
	let chatInput = $state('');
	let chatLoading = $state(false);
	let chatFramework = $state('cbt');

	// Assessments
	let selectedAssessment = $state<Record<string, unknown> | null>(null);
	let assessmentDetail = $state<Record<string, unknown> | null>(null);
	let assessmentResponses = $state<number[]>([]);
	let assessmentResult = $state<Record<string, unknown> | null>(null);
	let assessmentProgress = $state<Record<string, unknown> | null>(null);
	let assessmentLoading = $state(false);

	// Content tools
	let affirmationResult = $state<Record<string, unknown> | null>(null);
	let journalPrompt = $state<Record<string, unknown> | null>(null);
	let meditationScript = $state<Record<string, unknown> | null>(null);
	let reframeResult = $state<Record<string, unknown> | null>(null);
	let reframeThought = $state('');
	let toolLoading = $state('');
	let attachedStream = $state(false);

	// Mood canvas
	let moodCanvas = $state<HTMLCanvasElement | null>(null);

	const userId = $derived(auth.user?.id ?? '');

	function supportVariant(href: string): 'secondary' | 'ghost' {
		return href === '/app/education' ? 'secondary' : 'ghost';
	}

	const liveTelemetry = $derived.by(() => ({
		heartRate: devicesRuntime.heartRate,
		hrvRmssd: devicesRuntime.hrvRmssd,
		hrvCoherence: devicesRuntime.hrvCoherence,
		eegAlpha: devicesRuntime.eegBands?.alpha ?? null
	}));

	onMount(() => {
		let mounted = true;
		let releaseStream: (() => void) | null = null;

		void (async () => {
			await Promise.allSettled([
				attachDevicesLiveStream().then((release) => {
					releaseStream = release;
					if (mounted) attachedStream = true;
				}),
				therapyApi.frameworks().then(f => {
					const raw = f as unknown;
					if (Array.isArray(raw)) frameworks = raw;
					else if (raw && typeof raw === 'object' && 'frameworks' in (raw as Record<string, unknown>))
						frameworks = (raw as Record<string, unknown>).frameworks as Record<string, unknown>[];
				}),
				therapyApi.exercises().then(e => {
					const raw = e as unknown;
					if (Array.isArray(raw)) exercises = raw;
					else if (raw && typeof raw === 'object' && 'exercises' in (raw as Record<string, unknown>))
						exercises = (raw as Record<string, unknown>).exercises as Record<string, unknown>[];
				}),
				therapyApi.exerciseCategories().then(c => {
					const raw = c as unknown;
					if (Array.isArray(raw)) categories = raw;
					else if (raw && typeof raw === 'object' && 'categories' in (raw as Record<string, unknown>))
						categories = (raw as Record<string, unknown>).categories as string[];
				}),
				therapyApi.assessments().then(a => {
					const raw = a as unknown;
					if (Array.isArray(raw)) assessments = raw;
					else if (raw && typeof raw === 'object' && 'measures' in (raw as Record<string, unknown>))
						assessments = (raw as Record<string, unknown>).measures as Record<string, unknown>[];
				}),
				userId ? therapyApi.moodHistory(userId).then(m => {
					const raw = m as unknown;
					if (Array.isArray(raw)) moodHistory = raw;
					else if (raw && typeof raw === 'object' && 'entries' in (raw as Record<string, unknown>))
						moodHistory = (raw as Record<string, unknown>).entries as Record<string, unknown>[];
				}).catch(() => {}) : Promise.resolve(),
			]);
			if (!mounted) return;
			loading = false;
			drawMoodChart();
		})();

		return () => {
			mounted = false;
			releaseStream?.();
			releaseStream = null;
			attachedStream = false;
		};
	});

	// ── Exercises ───────────────────────────────────────────

	let filteredExercises = $derived(() => {
		let result = exercises;
		if (selectedFramework) result = result.filter(e => e.framework === selectedFramework);
		if (selectedCategory) result = result.filter(e => e.category === selectedCategory);
		return result;
	});

	async function loadExercise(id: string) {
		exerciseLoading = true;
		try {
			selectedExercise = await therapyApi.exercise(id);
		} catch { addToast('Failed to load exercise', 'error'); }
		exerciseLoading = false;
	}

	// ── Session ─────────────────────────────────────────────

	async function startChat() {
		chatLoading = true;
		try {
			const res = await therapyApi.startSession(chatFramework);
			chatSession = (res.session_id ?? res.id) as string;
			chatMessages = [];
			addToast(`${chatFramework.toUpperCase()} session started`, 'success');
		} catch { addToast('Failed to start session', 'error'); }
		chatLoading = false;
	}

	async function sendMessage() {
		if (!chatSession || !chatInput.trim()) return;
		const msg = chatInput.trim();
		chatInput = '';
		chatMessages = [...chatMessages, { role: 'user', content: msg }];
		chatLoading = true;
		try {
			const res = await therapyApi.sendMessage(chatSession, msg);
			chatMessages = [...chatMessages, { role: 'assistant', content: res.response ?? res.message ?? '' }];
		} catch { addToast('Message failed', 'error'); }
		chatLoading = false;
	}

	async function endChat() {
		if (!chatSession) return;
		try {
			await therapyApi.endSession(chatSession);
			chatSession = null;
			chatMessages = [];
			addToast('Session ended', 'info');
		} catch { addToast('Failed to end session', 'error'); }
	}

	// ── Assessments ─────────────────────────────────────────

	async function loadAssessment(measureId: string) {
		assessmentLoading = true;
		assessmentResult = null;
		assessmentProgress = null;
		try {
			assessmentDetail = await therapyApi.assessment(measureId);
			const questions = (assessmentDetail?.questions ?? assessmentDetail?.items ?? []) as unknown[];
			assessmentResponses = new Array(questions.length).fill(0);
			assessmentProgress = await therapyApi.assessmentProgress(measureId, userId).catch(() => null);
		} catch { addToast('Failed to load assessment', 'error'); }
		assessmentLoading = false;
	}

	async function submitAssessment() {
		if (!selectedAssessment) return;
		const measureId = (selectedAssessment.id ?? selectedAssessment.measure_id) as string;
		assessmentLoading = true;
		try {
			assessmentResult = await therapyApi.scoreAssessment(measureId, assessmentResponses);
			addToast('Assessment scored', 'success');
		} catch { addToast('Scoring failed', 'error'); }
		assessmentLoading = false;
	}

	// ── Mood ────────────────────────────────────────────────

	async function recordMood(score: number) {
		try {
			await therapyApi.moodEntry({
				user_id: userId,
				score,
				energy: 5,
				anxiety: 3,
				sleep_hours: 7.0,
				heart_rate: liveTelemetry.heartRate,
				hrv_rmssd: liveTelemetry.hrvRmssd,
				hrv_coherence: liveTelemetry.hrvCoherence,
				eeg_alpha: liveTelemetry.eegAlpha
			});
			addToast(`Mood ${score}/10 recorded`, 'success');
			// Refresh history
			const raw = await therapyApi.moodHistory(userId) as unknown;
			if (Array.isArray(raw)) moodHistory = raw;
			else if (raw && typeof raw === 'object' && 'entries' in (raw as Record<string, unknown>))
				moodHistory = (raw as Record<string, unknown>).entries as Record<string, unknown>[];
			drawMoodChart();
		} catch { addToast('Failed to record mood', 'error'); }
	}

	function drawMoodChart() {
		if (!moodCanvas || moodHistory.length < 2) return;
		const ctx = moodCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = moodCanvas.clientWidth;
		const h = moodCanvas.clientHeight;
		moodCanvas.width = w * dpr;
		moodCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = '#0d1117';
		ctx.fillRect(0, 0, w, h);

		const pad = { top: 12, right: 8, bottom: 20, left: 28 };
		const pw = w - pad.left - pad.right;
		const ph = h - pad.top - pad.bottom;

		// Grid
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = 0.5;
		for (let y = 0; y <= 10; y += 2) {
			const py = pad.top + (1 - y / 10) * ph;
			ctx.beginPath();
			ctx.moveTo(pad.left, py);
			ctx.lineTo(pad.left + pw, py);
			ctx.stroke();
			ctx.fillStyle = '#64748b';
			ctx.font = '9px monospace';
			ctx.textAlign = 'right';
			ctx.fillText(String(y), pad.left - 4, py + 3);
		}

		// Score line
		const scores = moodHistory.map(e => Number(e.score ?? e.mood_score ?? 5));
		ctx.strokeStyle = '#00d4ff';
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let i = 0; i < scores.length; i++) {
			const x = pad.left + (i / (scores.length - 1)) * pw;
			const y = pad.top + (1 - scores[i] / 10) * ph;
			if (i === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();

		// Dots
		for (let i = 0; i < scores.length; i++) {
			const x = pad.left + (i / (scores.length - 1)) * pw;
			const y = pad.top + (1 - scores[i] / 10) * ph;
			ctx.fillStyle = scores[i] >= 7 ? '#22c55e' : scores[i] >= 4 ? '#f59e0b' : '#ef4444';
			ctx.beginPath();
			ctx.arc(x, y, 3, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	function liveTone(): 'success' | 'warning' | 'info' {
		if (liveTelemetry.heartRate != null || liveTelemetry.hrvRmssd != null || liveTelemetry.hrvCoherence != null) {
			return 'success';
		}
		return devicesRuntime.wsConnected ? 'warning' : 'info';
	}

	function liveLabel() {
		if (liveTelemetry.heartRate != null || liveTelemetry.hrvRmssd != null || liveTelemetry.hrvCoherence != null) {
			return 'Live device telemetry';
		}
		return devicesRuntime.wsConnected ? 'Awaiting device samples' : 'Device stream idle';
	}

	function liveScoreSuggestion(): number | null {
		if (liveTelemetry.hrvCoherence != null) {
			return Math.max(1, Math.min(10, Math.round(liveTelemetry.hrvCoherence * 10)));
		}
		if (liveTelemetry.heartRate != null) {
			const value = 10 - Math.round((liveTelemetry.heartRate - 60) / 8);
			return Math.max(1, Math.min(10, value));
		}
		return null;
	}

	async function recordSuggestedMood() {
		const suggested = liveScoreSuggestion();
		if (suggested == null) {
			addToast('No live telemetry available yet', 'info');
			return;
		}
		await recordMood(suggested);
	}

	// ── Content tools ───────────────────────────────────────

	async function generateAffirmation() {
		toolLoading = 'affirmation';
		try { affirmationResult = await therapyApi.affirmation('self_worth'); }
		catch { addToast('Failed', 'error'); }
		toolLoading = '';
	}

	async function generateJournalPrompt() {
		toolLoading = 'journal';
		try { journalPrompt = await therapyApi.journalingPrompt('gratitude'); }
		catch { addToast('Failed', 'error'); }
		toolLoading = '';
	}

	async function generateMeditation() {
		toolLoading = 'meditation';
		try { meditationScript = await therapyApi.meditationScript('breath', 10); }
		catch { addToast('Failed', 'error'); }
		toolLoading = '';
	}

	async function generateReframe() {
		if (!reframeThought.trim()) return;
		toolLoading = 'reframe';
		try { reframeResult = await therapyApi.cognitiveReframe(reframeThought, []); }
		catch { addToast('Failed', 'error'); }
		toolLoading = '';
	}
</script>

<svelte:head><title>Therapy — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
	<div class="page-header">
		<div>
			<h2>Therapy</h2>
			<p class="subtitle">CBT / ACT / DBT exercise library, outcome tracking, and AI-guided sessions</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				{#each therapyMonitoringLinks as surface}
					<a href={surface.href}><Button variant={familyLinkVariantByHref(surface.href, { '/app/biometrics': 'primary' })} size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
	</div>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
		{#each therapyHealthLinks as surface}
			<a href={surface.href}><Button variant={familyLinkVariantByHref(surface.href, { '/app/therapy': 'secondary' })} size="sm">{surface.label}</Button></a>
		{/each}
		{#each therapySupportFamilyLinks as surface}
			<a href={surface.href}><Button variant={supportVariant(surface.href)} size="sm">{surface.label}</Button></a>
		{/each}
	</div>

	<!-- Tabs -->
	<div class="tabs">
		<button class="tab" class:active={activeTab === 'exercises'} onclick={() => activeTab = 'exercises'}>Exercise Library</button>
		<button class="tab" class:active={activeTab === 'session'} onclick={() => activeTab = 'session'}>AI Session</button>
		<button class="tab" class:active={activeTab === 'assessments'} onclick={() => activeTab = 'assessments'}>Assessments</button>
		<button class="tab" class:active={activeTab === 'mood'} onclick={() => activeTab = 'mood'}>Mood Tracking</button>
		<button class="tab" class:active={activeTab === 'tools'} onclick={() => activeTab = 'tools'}>Content Tools</button>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>

	{:else if activeTab === 'exercises'}
		<!-- ── Exercise Library ──────────────────────────────── -->
		<div class="filter-row">
			<select bind:value={selectedFramework} class="filter-select">
				<option value="">All Frameworks</option>
				{#each frameworks as fw}
					<option value={fw.id ?? fw.value ?? fw}>{(fw.name ?? fw.id ?? fw) as string}</option>
				{/each}
			</select>
			<select bind:value={selectedCategory} class="filter-select">
				<option value="">All Categories</option>
				{#each categories as cat}
					<option value={cat}>{cat.replace(/_/g, ' ')}</option>
				{/each}
			</select>
			<span class="filter-count">{filteredExercises().length} exercises</span>
		</div>

		<div class="exercise-grid">
			{#each filteredExercises().slice(0, 24) as ex}
				<Card hover>
					<button class="exercise-card" onclick={() => { selectedExercise = null; selectedAssessment = null; loadExercise((ex.id ?? '') as string); }}>
						<div class="ex-header">
							<strong class="ex-name">{ex.name ?? ex.title ?? ex.id}</strong>
							<Badge variant="info">{(ex.framework ?? '') as string}</Badge>
						</div>
						<span class="ex-category">{(ex.category ?? '') as string}</span>
						{#if ex.description}
							<p class="ex-desc">{(ex.description as string).slice(0, 80)}{(ex.description as string).length > 80 ? '...' : ''}</p>
						{/if}
						{#if ex.duration_minutes}
							<span class="ex-duration">{ex.duration_minutes} min</span>
						{/if}
					</button>
				</Card>
			{/each}
		</div>

		<!-- Exercise Detail -->
		{#if exerciseLoading}
			<Card><div class="center-sm"><Spinner /></div></Card>
		{:else if selectedExercise}
			<Card>
				<div class="detail-panel">
					<div class="detail-header">
						<h3>{selectedExercise.name ?? selectedExercise.title}</h3>
						<div class="detail-badges">
							<Badge variant="info">{(selectedExercise.framework ?? '') as string}</Badge>
							<Badge variant="default">{(selectedExercise.category ?? '') as string}</Badge>
							{#if selectedExercise.duration_minutes}
								<Badge variant="warning">{selectedExercise.duration_minutes} min</Badge>
							{/if}
						</div>
					</div>
					{#if selectedExercise.description}
						<p class="detail-desc">{selectedExercise.description}</p>
					{/if}
					{#if selectedExercise.instructions}
						<div class="instructions">
							<h4>Instructions</h4>
							{#if Array.isArray(selectedExercise.instructions)}
								<ol class="instruction-list">
									{#each selectedExercise.instructions as step, i}
										<li>{step}</li>
									{/each}
								</ol>
							{:else}
								<p>{selectedExercise.instructions}</p>
							{/if}
						</div>
					{/if}
					{#if selectedExercise.techniques}
						<div class="techniques">
							<h4>Techniques</h4>
							<div class="tag-row">
								{#each (selectedExercise.techniques as string[]) as t}
									<Badge variant="default">{t}</Badge>
								{/each}
							</div>
						</div>
					{/if}
					{#if selectedExercise.target_emotions}
						<div class="targets">
							<h4>Target Emotions</h4>
							<div class="tag-row">
								{#each (selectedExercise.target_emotions as string[]) as t}
									<Badge variant="warning">{t}</Badge>
								{/each}
							</div>
						</div>
					{/if}
					<Button variant="secondary" size="sm" onclick={() => selectedExercise = null}>Close</Button>
				</div>
			</Card>
		{/if}

	{:else if activeTab === 'session'}
		<!-- ── AI Therapeutic Session ────────────────────────── -->
		{#if !chatSession}
			<Card>
				<div class="session-start">
					<h3>Start a Therapeutic Session</h3>
					<p class="session-desc">Choose a framework for your AI-guided session.</p>
					<div class="fw-grid">
						{#each ['cbt', 'dbt', 'act', 'psychoeducation'] as fw}
							<button class="fw-btn" class:selected={chatFramework === fw} onclick={() => chatFramework = fw}>
								<strong>{fw.toUpperCase()}</strong>
								<span class="fw-sub">
									{fw === 'cbt' ? 'Cognitive Behavioural' : fw === 'dbt' ? 'Dialectical Behaviour' : fw === 'act' ? 'Acceptance & Commitment' : 'Psychoeducation'}
								</span>
							</button>
						{/each}
					</div>
					<Button variant="primary" onclick={startChat} loading={chatLoading}>Start {chatFramework.toUpperCase()} Session</Button>
				</div>
			</Card>
		{:else}
			<Card>
				<div class="chat">
					<div class="chat-header">
						<h3>{chatFramework.toUpperCase()} Session</h3>
						<Button variant="secondary" size="sm" onclick={endChat}>End Session</Button>
					</div>
					<div class="messages">
						{#each chatMessages as msg}
							<div class="msg" class:user={msg.role === 'user'}>
								<Badge variant={msg.role === 'user' ? 'default' : 'success'}>{msg.role}</Badge>
								<p>{msg.content}</p>
							</div>
						{/each}
						{#if chatLoading}
							<div class="msg"><Spinner /></div>
						{/if}
					</div>
					<form class="chat-input" onsubmit={(e) => { e.preventDefault(); sendMessage(); }}>
						<Input label="" placeholder="Type a message..." bind:value={chatInput} />
						<Button variant="primary" size="sm" loading={chatLoading}>Send</Button>
					</form>
				</div>
			</Card>
		{/if}

	{:else if activeTab === 'assessments'}
		<!-- ── Clinical Assessments ──────────────────────────── -->
		<div class="assess-grid">
			{#each assessments as a}
				<Card hover>
					<button class="assess-card" onclick={() => { selectedAssessment = a; loadAssessment((a.id ?? a.measure_id ?? '') as string); }}>
						<strong>{a.name ?? a.measure_id}</strong>
						{#if a.full_name}
							<span class="assess-full">{a.full_name}</span>
						{/if}
						{#if a.min != null && a.max != null}
							<span class="assess-range">Score: {a.min}–{a.max}</span>
						{/if}
					</button>
				</Card>
			{/each}
		</div>

		{#if assessmentLoading}
			<Card><div class="center-sm"><Spinner /></div></Card>
		{:else if assessmentDetail && selectedAssessment}
			<Card>
				<div class="detail-panel">
					<h3>{assessmentDetail.name ?? selectedAssessment.name}</h3>
					{#if assessmentDetail.questions || assessmentDetail.items}
						{@const questions = (assessmentDetail.questions ?? assessmentDetail.items ?? []) as Record<string, unknown>[]}
						<div class="question-list">
							{#each questions as q, i}
								<div class="question">
									<span class="q-num">{i + 1}.</span>
									<span class="q-text">{q.text ?? q.question ?? q}</span>
									<div class="q-options">
										{#each [0, 1, 2, 3] as val}
											<button class="q-btn" class:selected={assessmentResponses[i] === val}
												onclick={() => { assessmentResponses[i] = val; assessmentResponses = [...assessmentResponses]; }}>
												{val}
											</button>
										{/each}
									</div>
								</div>
							{/each}
						</div>
						<Button variant="primary" onclick={submitAssessment} loading={assessmentLoading}>Score Assessment</Button>
					{/if}

					{#if assessmentResult}
						<div class="result-panel">
							<h4>Result</h4>
							{#each Object.entries(assessmentResult).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(1) : String(val)}</span>
								</div>
							{/each}
						</div>
					{/if}

					{#if assessmentProgress}
						<div class="result-panel">
							<h4>Progress History</h4>
							{#each Object.entries(assessmentProgress).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(1) : Array.isArray(val) ? `${(val as unknown[]).length} entries` : String(val)}</span>
								</div>
							{/each}
						</div>
					{/if}

					<Button variant="secondary" size="sm" onclick={() => { selectedAssessment = null; assessmentDetail = null; assessmentResult = null; }}>Close</Button>
				</div>
			</Card>
		{/if}

	{:else if activeTab === 'mood'}
		<!-- ── Mood Tracking ─────────────────────────────────── -->
		<div class="grid-2">
			<section>
				<h3>Record Mood</h3>
				<Card>
					<div class="mood-panel">
						<p class="mood-desc">How are you feeling right now? (1 = very low, 10 = excellent)</p>
						<div class="mood-grid">
							{#each [1,2,3,4,5,6,7,8,9,10] as score}
								<button class="mood-btn" class:low={score <= 3} class:mid={score >= 4 && score <= 6} class:high={score >= 7}
									onclick={() => recordMood(score)}>
									{score}
								</button>
							{/each}
						</div>
					</div>
				</Card>
			</section>

			<section>
				<h3>Live Telemetry</h3>
				<Card>
					<div class="mood-panel">
						<div class="live-status">
							<Badge variant={liveTone()}>{liveLabel()}</Badge>
							<p class="mood-desc">
								{#if liveTelemetry.heartRate != null}
									Heart rate {Math.round(liveTelemetry.heartRate)} bpm
								{/if}
								{#if liveTelemetry.hrvRmssd != null}
									{liveTelemetry.heartRate != null ? ' · ' : ''}HRV RMSSD {liveTelemetry.hrvRmssd.toFixed(1)} ms
								{/if}
								{#if liveTelemetry.hrvCoherence != null}
									{(liveTelemetry.heartRate != null || liveTelemetry.hrvRmssd != null) ? ' · ' : ''}Coherence {liveTelemetry.hrvCoherence.toFixed(2)}
								{/if}
								{#if liveTelemetry.eegAlpha != null}
									{(liveTelemetry.heartRate != null || liveTelemetry.hrvRmssd != null || liveTelemetry.hrvCoherence != null) ? ' · ' : ''}Alpha {liveTelemetry.eegAlpha.toFixed(2)}
								{/if}
							</p>
						</div>
						<div class="live-actions">
							<Button variant="secondary" size="sm" onclick={recordSuggestedMood} disabled={liveScoreSuggestion() == null}>
								Record suggested mood
							</Button>
							<Button variant="ghost" size="sm" onclick={() => devicesRuntime.refresh()}>Refresh devices</Button>
							<Button variant="ghost" size="sm" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
						</div>
					</div>
				</Card>

				<h3>Mood Trend ({moodHistory.length} entries)</h3>
				<Card>
					<div class="mood-chart-wrap">
						<canvas bind:this={moodCanvas} class="mood-canvas"></canvas>
						{#if moodHistory.length < 2}
							<p class="empty-state">Record at least 2 moods to see the trend chart.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		{#if moodHistory.length > 0}
			<section>
				<h3>Recent Entries</h3>
				<div class="mood-list">
					{#each moodHistory.slice(0, 15) as entry}
						<Card>
							<div class="mood-entry">
								<span class="mood-score" class:low={Number(entry.score ?? entry.mood_score) <= 3}
									class:high={Number(entry.score ?? entry.mood_score) >= 7}>
									{entry.score ?? entry.mood_score}
								</span>
								<div class="mood-details">
									{#if entry.energy != null}
										<span>Energy: {entry.energy}/10</span>
									{/if}
									{#if entry.anxiety != null}
										<span>Anxiety: {entry.anxiety}/10</span>
									{/if}
									{#if entry.sleep_hours != null}
										<span>Sleep: {entry.sleep_hours}h</span>
									{/if}
								</div>
								<span class="mood-time">{entry.timestamp ?? entry.created_at ?? ''}</span>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

	{:else if activeTab === 'tools'}
		<!-- ── Content Generation Tools ──────────────────────── -->
		<div class="tools-grid">
			<Card>
				<div class="tool-panel">
					<h3>Affirmation</h3>
					<p class="tool-desc">Generate a personalised self-worth affirmation.</p>
					<Button variant="primary" size="sm" onclick={generateAffirmation} loading={toolLoading === 'affirmation'}>Generate</Button>
					{#if affirmationResult}
						<div class="tool-result">
							{#each Object.entries(affirmationResult).filter(([k]) => !k.startsWith('_')).slice(0, 4) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{String(val)}</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="tool-panel">
					<h3>Journaling Prompt</h3>
					<p class="tool-desc">Get a guided journaling prompt for gratitude practice.</p>
					<Button variant="primary" size="sm" onclick={generateJournalPrompt} loading={toolLoading === 'journal'}>Generate</Button>
					{#if journalPrompt}
						<div class="tool-result">
							{#each Object.entries(journalPrompt).filter(([k]) => !k.startsWith('_')).slice(0, 4) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{String(val)}</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="tool-panel">
					<h3>Meditation Script</h3>
					<p class="tool-desc">Generate a 10-minute guided breath meditation.</p>
					<Button variant="primary" size="sm" onclick={generateMeditation} loading={toolLoading === 'meditation'}>Generate</Button>
					{#if meditationScript}
						<div class="tool-result">
							{#each Object.entries(meditationScript).filter(([k]) => !k.startsWith('_')).slice(0, 6) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val).slice(0, 120)}</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="tool-panel">
					<h3>Cognitive Reframe</h3>
					<p class="tool-desc">Reframe a negative automatic thought using CBT techniques.</p>
					<div class="reframe-input">
						<Input label="" placeholder="Enter a negative thought..." bind:value={reframeThought} />
						<Button variant="primary" size="sm" onclick={generateReframe} loading={toolLoading === 'reframe'}>Reframe</Button>
					</div>
					{#if reframeResult}
						<div class="tool-result">
							{#each Object.entries(reframeResult).filter(([k]) => !k.startsWith('_')).slice(0, 6) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'object' ? JSON.stringify(val).slice(0, 100) : String(val).slice(0, 140)}</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	.page-header { margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }

	/* Tabs */
	.tabs { display: flex; gap: 0; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; overflow-x: auto; }
	.tab {
		padding: 0.5rem 0.875rem; font-size: 0.8125rem; font-weight: 500; white-space: nowrap;
		background: none; border: none; border-bottom: 2px solid transparent;
		color: var(--text-secondary); cursor: pointer; transition: all var(--transition-fast);
	}
	.tab:hover { color: var(--text-primary); }
	.tab.active { color: var(--accent-cyan); border-bottom-color: var(--accent-cyan); }

	/* Filters */
	.filter-row { display: flex; gap: 0.75rem; align-items: center; margin-bottom: 1rem; }
	.filter-select {
		padding: 0.375rem 0.625rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; text-transform: capitalize;
	}
	.filter-count { font-size: 0.75rem; color: var(--text-muted); }

	/* Exercise grid */
	.exercise-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
	.exercise-card {
		width: 100%; background: none; border: none; padding: 0.75rem; cursor: pointer;
		display: flex; flex-direction: column; gap: 0.25rem; text-align: left; color: inherit; font: inherit;
	}
	.ex-header { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
	.ex-name { font-size: 0.875rem; }
	.ex-category { font-size: 0.6875rem; color: var(--text-muted); text-transform: capitalize; }
	.ex-desc { font-size: 0.75rem; color: var(--text-secondary); margin: 0; }
	.ex-duration { font-size: 0.6875rem; color: var(--accent-cyan); font-family: monospace; }

	/* Detail panel */
	.detail-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: flex-start; }
	.detail-header h3 { margin: 0; }
	.detail-badges { display: flex; gap: 0.375rem; }
	.detail-desc { font-size: 0.875rem; color: var(--text-secondary); margin: 0; }
	.instructions { margin-top: 0.5rem; }
	.instruction-list { padding-left: 1.25rem; font-size: 0.8125rem; color: var(--text-primary); }
	.instruction-list li { margin-bottom: 0.375rem; }
	.tag-row { display: flex; gap: 0.375rem; flex-wrap: wrap; }

	/* Session */
	.session-start { padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem; align-items: center; }
	.session-desc { color: var(--text-secondary); font-size: 0.875rem; margin: 0; }
	.fw-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; width: 100%; }
	.fw-btn {
		padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: transparent; color: var(--text-primary); cursor: pointer;
		display: flex; flex-direction: column; align-items: center; gap: 0.25rem;
		transition: all var(--transition-fast);
	}
	.fw-btn:hover { border-color: var(--accent-cyan); }
	.fw-btn.selected { border-color: var(--accent-cyan); background: rgba(0, 212, 255, 0.08); }
	.fw-sub { font-size: 0.6875rem; color: var(--text-muted); }
	.chat { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.chat-header { display: flex; justify-content: space-between; align-items: center; }
	.chat-header h3 { margin: 0; }
	.messages { display: flex; flex-direction: column; gap: 0.5rem; max-height: 400px; overflow-y: auto; }
	.msg { display: flex; gap: 0.5rem; align-items: flex-start; }
	.msg.user { flex-direction: row-reverse; }
	.msg p { margin: 0; font-size: 0.875rem; max-width: 80%; }
	.chat-input { display: flex; gap: 0.5rem; align-items: flex-end; }

	/* Assessments */
	.assess-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
	.assess-card {
		width: 100%; background: none; border: none; padding: 0.75rem; cursor: pointer;
		display: flex; flex-direction: column; gap: 0.25rem; text-align: left; color: inherit; font: inherit;
	}
	.assess-full { font-size: 0.75rem; color: var(--text-secondary); }
	.assess-range { font-size: 0.6875rem; color: var(--text-muted); font-family: monospace; }
	.question-list { display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1rem; }
	.question { display: flex; gap: 0.5rem; align-items: flex-start; }
	.q-num { font-weight: 600; min-width: 1.5rem; color: var(--text-muted); }
	.q-text { flex: 1; font-size: 0.8125rem; }
	.q-options { display: flex; gap: 0.25rem; }
	.q-btn {
		width: 28px; height: 28px; border-radius: var(--radius-sm); border: 1px solid var(--border);
		background: transparent; color: var(--text-secondary); cursor: pointer; font-size: 0.75rem; font-weight: 600;
	}
	.q-btn.selected { background: var(--accent-cyan); color: white; border-color: var(--accent-cyan); }
	.result-panel { padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-md); margin-top: 0.5rem; }

	/* Mood */
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.mood-panel { padding: 1rem; }
	.mood-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0 0 0.75rem; }
	.live-status { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 0.75rem; }
	.live-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.mood-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.5rem; }
	.mood-btn {
		aspect-ratio: 1; border-radius: var(--radius-md); border: 1px solid var(--border);
		background: transparent; color: var(--text-secondary); font-weight: 600; cursor: pointer;
		transition: all var(--transition-fast); font-size: 1rem;
	}
	.mood-btn:hover { border-color: var(--accent-cyan); color: var(--accent-cyan); }
	.mood-btn.low { color: #ef4444; }
	.mood-btn.mid { color: #f59e0b; }
	.mood-btn.high { color: #22c55e; }
	.mood-chart-wrap { padding: 0.75rem; }
	.mood-canvas { width: 100%; height: 140px; border-radius: var(--radius-md); }
	.mood-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.mood-entry { padding: 0.5rem 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.mood-score { font-size: 1.25rem; font-weight: 700; min-width: 2rem; }
	.mood-score.low { color: #ef4444; }
	.mood-score.high { color: #22c55e; }
	.mood-details { flex: 1; display: flex; gap: 0.75rem; font-size: 0.75rem; color: var(--text-muted); }
	.mood-time { font-size: 0.6875rem; color: var(--text-muted); font-family: monospace; }

	/* Content tools */
	.tools-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.tool-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.tool-panel h3 { margin: 0; }
	.tool-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.tool-result { margin-top: 0.5rem; padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: 0.25rem; }
	.reframe-input { display: flex; gap: 0.5rem; align-items: flex-end; }

	/* KV rows */
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 250px; overflow: hidden; text-overflow: ellipsis; }

	.empty-state { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.center-sm { display: flex; justify-content: center; padding: 1.5rem; }

	@media (max-width: 768px) {
		.grid-2, .tools-grid { grid-template-columns: 1fr; }
		.fw-grid { grid-template-columns: repeat(2, 1fr); }
		.exercise-grid { grid-template-columns: 1fr; }
	}
</style>
