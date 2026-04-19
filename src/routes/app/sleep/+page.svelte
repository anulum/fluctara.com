<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sleep (polyphasic schedules, lucid dreaming protocols, REM enhancement, circadian)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { sleepApi } from '$lib/api/endpoints';
	import {
		regularityScore,
		sleepDebt,
		stageDistribution
	} from '$lib/ccw/runtime/sleep-stats/stats';
	import type { SleepSession } from '$lib/ccw/runtime/sleep-stats/types';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	const relatedSurfaces = [
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/personalization', label: 'Personalisation' },
	] as const;

	let sessions = $state<Record<string, unknown>[]>([]);
	let circadian = $state<Record<string, unknown> | null>(null);
	let stages = $state<Record<string, unknown>[]>([]);
	let recommendation = $state<Record<string, unknown> | null>(null);
	let dreams = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	let activeSession = $state<string | null>(null);
	let activeDream = $state<string | null>(null);
	let activeTab = $state<'entrainment' | 'polyphasic' | 'dreams' | 'stats' | 'circadian'>('entrainment');

	// Polyphasic schedule data
	const POLYPHASIC_SCHEDULES = [
		{ id: 'monophasic', name: 'Monophasic', total: 8, core: '23:00–07:00', naps: 0, desc: 'Standard single-block sleep' },
		{ id: 'biphasic', name: 'Biphasic (Siesta)', total: 6.5, core: '00:00–06:00', naps: 1, desc: '6h core + 20 min afternoon nap' },
		{ id: 'everyman2', name: 'Everyman 2', total: 5.2, core: '01:00–05:30', naps: 2, desc: '4.5h core + 2×20 min naps' },
		{ id: 'everyman3', name: 'Everyman 3', total: 4, core: '01:00–04:30', naps: 3, desc: '3.5h core + 3×20 min naps' },
		{ id: 'dual_core', name: 'Dual Core 1', total: 5.5, core: '21:30–01:00 + 06:00–07:30', naps: 1, desc: 'Two cores + 1 nap' },
		{ id: 'uberman', name: 'Uberman', total: 2, core: '—', naps: 6, desc: '6×20 min naps every 4h (extreme)' },
	];

	// Dream protocols
	const DREAM_PROTOCOLS = [
		{ id: 'lucid_mild', name: 'MILD (Lucid)', desc: 'Mnemonic Induction — theta entrainment + wake-back-to-bed cue', stage: 'REM', freq: 6.0 },
		{ id: 'lucid_wild', name: 'WILD (Lucid)', desc: 'Wake-Initiated — alpha-theta transition with hypnagogic awareness', stage: 'N1-REM', freq: 8.0 },
		{ id: 'rem_enhancement', name: 'REM Enhancement', desc: 'Extend REM duration via theta entrainment during light sleep', stage: 'REM', freq: 5.5 },
		{ id: 'rem_rebound', name: 'REM Rebound', desc: 'Intentional sleep pressure followed by extended REM', stage: 'REM', freq: 4.5 },
		{ id: 'deep_sleep', name: 'Deep Sleep Enhancement', desc: 'Delta entrainment for slow-wave sleep optimisation', stage: 'N3', freq: 2.0 },
		{ id: 'sleep_onset', name: 'Sleep Onset Aid', desc: 'Progressive theta-delta ramp for faster sleep onset', stage: 'N1', freq: 7.0 },
	];

	let selectedSchedule = $state<string>('monophasic');
	let dreamCueText = $state('');

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			sleepApi.sessions().then(s => { sessions = s; }),
			userId ? sleepApi.circadianProfile(userId).then(c => { circadian = c; }) : Promise.resolve(),
			sleepApi.stages().then(s => { stages = s; }),
			sleepApi.dreams().then(d => { dreams = d; }).catch(() => {}),
		]);
		loading = false;
	});

	async function startSleep(stage: string) {
		try {
			const res = await sleepApi.startSession(stage);
			activeSession = (res.session_id ?? res.id) as string;
			addToast(`Sleep session started (${stage})`, 'success');
		} catch { addToast('Failed to start', 'error'); }
	}

	async function stopSleep() {
		if (!activeSession) return;
		try {
			await sleepApi.stopSession(activeSession);
			activeSession = null;
			sessions = await sleepApi.sessions();
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function startDreamProtocol(protocolId: string) {
		try {
			const res = await sleepApi.dreamStart(protocolId);
			activeDream = (res.session_id ?? res.id) as string;
			addToast(`Dream protocol started: ${protocolId}`, 'success');
		} catch { addToast('Failed to start dream protocol', 'error'); }
	}

	async function sendDreamCue() {
		if (!activeDream || !dreamCueText.trim()) return;
		try {
			await sleepApi.dreamCue(activeDream, dreamCueText.trim());
			dreamCueText = '';
			addToast('Cue sent', 'success');
		} catch { addToast('Cue failed', 'error'); }
	}

	async function stopDream() {
		if (!activeDream) return;
		try {
			await sleepApi.dreamStop(activeDream);
			activeDream = null;
			dreams = await sleepApi.dreams().catch(() => []);
			addToast('Dream session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	let chronotype = $state('intermediate');
	let wakeTime = $state('07:00');
	let sleepTime = $state('23:00');

	async function saveCircadian() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to save circadian settings', 'info');
			return;
		}
		try {
			await sleepApi.setCircadian({
				user_id: userId,
				chronotype, wake_time: wakeTime, sleep_time: sleepTime
			});
			if (userId) circadian = await sleepApi.circadianProfile(userId);
			addToast('Circadian profile saved', 'success');
		} catch { addToast('Failed to save profile', 'error'); }
	}

	async function getRecommendation() {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			recommendation = await sleepApi.circadianRecommend(userId);
		} catch { addToast('No recommendation available', 'info'); }
	}

	let selectedScheduleData = $derived(() => POLYPHASIC_SCHEDULES.find(s => s.id === selectedSchedule) ?? POLYPHASIC_SCHEDULES[0]);

	function normaliseSleepSessions(rows: ReadonlyArray<Record<string, unknown>>): SleepSession[] {
		const out: SleepSession[] = [];
		for (const row of rows) {
			const started = (row.started_at ?? row.start_time ?? row.created_at) as string | undefined;
			let ended = (row.ended_at ?? row.end_time ?? row.stopped_at) as string | undefined;
			if (!ended && started && typeof row.duration_s === 'number') {
				const endMs = Date.parse(started) + row.duration_s * 1000;
				if (Number.isFinite(endMs)) ended = new Date(endMs).toISOString();
			}
			if (!started || !ended) continue;
			const stagesRaw = (row.stage_minutes ?? row.stages ?? null) as
				| Record<string, unknown>
				| null;
			let stageMinutes: SleepSession['stageMinutes'];
			if (stagesRaw && typeof stagesRaw === 'object') {
				const accepted: SleepSession['stageMinutes'] = {};
				for (const [key, val] of Object.entries(stagesRaw)) {
					const lower = key.toLowerCase();
					if (lower === 'wake' || lower === 'n1' || lower === 'n2' || lower === 'n3' || lower === 'rem') {
						if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
							accepted[lower] = val;
						}
					}
				}
				if (Object.keys(accepted).length > 0) stageMinutes = accepted;
			}
			out.push({
				id: typeof row.id === 'string' ? row.id : undefined,
				startedAt: started,
				endedAt: ended,
				stageMinutes
			});
		}
		return out;
	}

	let normalisedSessions = $derived(normaliseSleepSessions(sessions));
	let localDebt = $derived(sleepDebt(normalisedSessions));
	let localRegularity = $derived(regularityScore(normalisedSessions));
	let localStages = $derived(stageDistribution(normalisedSessions));

	const STAGE_COLOUR: Record<'wake' | 'n1' | 'n2' | 'n3' | 'rem', string> = {
		wake: '#f59e0b',
		n1: '#06b6d4',
		n2: '#8b5cf6',
		n3: '#6366f1',
		rem: '#22c55e'
	};
</script>

<svelte:head><title>Sleep — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Sleep &amp; Dreams</h2>
			<p class="subtitle">Sleep stage entrainment, polyphasic schedules, lucid dreaming protocols, circadian profiling</p>
		</div>
		{#if activeSession}
			<Badge variant="success">Session Active</Badge>
		{/if}
	</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
		<a href="/app/voice"><Button variant="ghost" size="sm">Voice AI</Button></a>
		<a href="/app/wellness"><Button variant="ghost" size="sm">Wellness AI</Button></a>
		<a href="/app/education"><Button variant="ghost" size="sm">Learn</Button></a>
		<a href="/app/discoveries"><Button variant="ghost" size="sm">Discoveries</Button></a>
		<a href="/app/favorites"><Button variant="ghost" size="sm">Favorites</Button></a>
	</div>

	<!-- Tabs -->
	<div class="tabs">
		<button class="tab" class:active={activeTab === 'entrainment'} onclick={() => activeTab = 'entrainment'}>Entrainment</button>
		<button class="tab" class:active={activeTab === 'polyphasic'} onclick={() => activeTab = 'polyphasic'}>Polyphasic</button>
		<button class="tab" class:active={activeTab === 'dreams'} onclick={() => activeTab = 'dreams'}>Dream Protocols</button>
		<button class="tab" class:active={activeTab === 'stats'} onclick={() => activeTab = 'stats'}>Stats</button>
		<button class="tab" class:active={activeTab === 'circadian'} onclick={() => activeTab = 'circadian'}>Circadian</button>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>

	{:else if activeTab === 'entrainment'}
		<!-- ── Sleep Stage Entrainment ────────────────────── -->
		{#if activeSession}
			<Card>
				<div class="active-session">
					<Badge variant="success">Active</Badge>
					<p>Sleep entrainment session in progress</p>
					<Button variant="danger" size="sm" onclick={stopSleep}>Stop</Button>
				</div>
			</Card>
		{:else}
			<div class="stage-grid">
				{#each ['N1', 'N2', 'N3', 'REM'] as stage}
					{@const info = stage === 'N1' ? { desc: 'Light sleep onset — theta waves (4–7 Hz)', colour: '#06b6d4', hz: '4–7 Hz' }
						: stage === 'N2' ? { desc: 'Spindle-rich sleep — sigma bursts (12–16 Hz)', colour: '#8b5cf6', hz: '12–16 Hz' }
						: stage === 'N3' ? { desc: 'Deep slow-wave — delta entrainment (0.5–4 Hz)', colour: '#6366f1', hz: '0.5–4 Hz' }
						: { desc: 'Dream state — theta with phasic activity', colour: '#22c55e', hz: '4–8 Hz' }}
					<Card hover>
						<button class="stage-card" onclick={() => startSleep(stage)}>
							<div class="stage-header">
								<strong class="stage-name">{stage}</strong>
								<span class="stage-hz" style:color={info.colour}>{info.hz}</span>
							</div>
							<p class="stage-desc">{info.desc}</p>
							<div class="stage-bar" style:background={info.colour + '33'}>
								<div class="stage-fill" style:background={info.colour} style:width="60%"></div>
							</div>
						</button>
					</Card>
				{/each}
			</div>
		{/if}

		{#if sessions.length > 0}
			<section>
				<h3>Recent Sessions ({sessions.length})</h3>
				<div class="session-list">
					{#each sessions.slice(0, 10) as s}
						<Card>
							<div class="session-row">
								<Badge variant="info">{s.target_stage ?? '—'}</Badge>
								<span class="session-dur">{s.duration_s ? `${Math.round(Number(s.duration_s) / 60)} min` : '—'}</span>
								<span class="session-date">{s.created_at ? new Date(String(s.created_at)).toLocaleDateString() : ''}</span>
								<Badge variant={s.status === 'completed' ? 'success' : 'default'}>{s.status ?? 'done'}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

	{:else if activeTab === 'polyphasic'}
		<!-- ── Polyphasic Schedules ──────────────────────── -->
		<section>
			<h3>Select Schedule</h3>
			<div class="poly-grid">
				{#each POLYPHASIC_SCHEDULES as sched}
					<Card hover>
						<button class="poly-card" class:selected={selectedSchedule === sched.id}
							onclick={() => selectedSchedule = sched.id}>
							<strong>{sched.name}</strong>
							<span class="poly-total">{sched.total}h total</span>
							<span class="poly-naps">{sched.naps} nap{sched.naps !== 1 ? 's' : ''}</span>
						</button>
					</Card>
				{/each}
			</div>
		</section>

		<Card>
			<div class="poly-detail">
				<h3>{selectedScheduleData().name}</h3>
				<p class="poly-desc">{selectedScheduleData().desc}</p>
				<div class="poly-info">
					<div class="kv-row"><span class="kv-key">Total sleep</span><span class="kv-val">{selectedScheduleData().total} hours</span></div>
					<div class="kv-row"><span class="kv-key">Core window</span><span class="kv-val">{selectedScheduleData().core}</span></div>
					<div class="kv-row"><span class="kv-key">Naps</span><span class="kv-val">{selectedScheduleData().naps}</span></div>
				</div>

				<!-- Visual schedule bar -->
				<div class="schedule-bar">
					<span class="sbar-label">24h</span>
					<div class="sbar-track">
						{#if selectedSchedule === 'monophasic'}
							<div class="sbar-block core" style:left="95.8%" style:width="33.3%"></div>
						{:else if selectedSchedule === 'biphasic'}
							<div class="sbar-block core" style:left="0%" style:width="25%"></div>
							<div class="sbar-block nap" style:left="58.3%" style:width="1.4%"></div>
						{:else if selectedSchedule === 'everyman2'}
							<div class="sbar-block core" style:left="4.2%" style:width="18.75%"></div>
							<div class="sbar-block nap" style:left="33.3%" style:width="1.4%"></div>
							<div class="sbar-block nap" style:left="62.5%" style:width="1.4%"></div>
						{:else if selectedSchedule === 'everyman3'}
							<div class="sbar-block core" style:left="4.2%" style:width="14.6%"></div>
							<div class="sbar-block nap" style:left="29.2%" style:width="1.4%"></div>
							<div class="sbar-block nap" style:left="50%" style:width="1.4%"></div>
							<div class="sbar-block nap" style:left="70.8%" style:width="1.4%"></div>
						{:else if selectedSchedule === 'uberman'}
							{#each [0, 16.7, 33.3, 50, 66.7, 83.3] as pos}
								<div class="sbar-block nap" style:left="{pos}%" style:width="1.4%"></div>
							{/each}
						{:else}
							<div class="sbar-block core" style:left="89.6%" style:width="14.6%"></div>
							<div class="sbar-block core" style:left="25%" style:width="6.25%"></div>
							<div class="sbar-block nap" style:left="50%" style:width="1.4%"></div>
						{/if}
					</div>
					<div class="sbar-hours">
						{#each [0, 6, 12, 18, 24] as h}
							<span>{h}h</span>
						{/each}
					</div>
				</div>

				{#if selectedSchedule !== 'monophasic'}
					<div class="poly-warning">
						<Badge variant="warning">Adaptation Required</Badge>
						<span>Polyphasic schedules require 2–4 weeks adaptation. Consult a sleep specialist before attempting.</span>
					</div>
				{/if}
			</div>
		</Card>

	{:else if activeTab === 'dreams'}
		<!-- ── Dream Protocols ───────────────────────────── -->
		{#if activeDream}
			<Card>
				<div class="active-session">
					<Badge variant="success">Dream Protocol Active</Badge>
					<div class="dream-cue-row">
						<input type="text" bind:value={dreamCueText} placeholder="Send a lucidity cue..." class="cue-input" />
						<Button variant="secondary" size="sm" onclick={sendDreamCue}>Send Cue</Button>
					</div>
					<Button variant="danger" size="sm" onclick={stopDream}>Stop</Button>
				</div>
			</Card>
		{:else}
			<div class="dream-grid">
				{#each DREAM_PROTOCOLS as proto}
					<Card hover>
						<button class="dream-card" onclick={() => startDreamProtocol(proto.id)}>
							<div class="dream-header">
								<strong>{proto.name}</strong>
								<Badge variant={proto.stage === 'REM' ? 'success' : proto.stage === 'N3' ? 'info' : 'default'}>{proto.stage}</Badge>
							</div>
							<p class="dream-desc">{proto.desc}</p>
							<span class="dream-freq">{proto.freq.toFixed(1)} Hz target</span>
						</button>
					</Card>
				{/each}
			</div>
		{/if}

		{#if dreams.length > 0}
			<section>
				<h3>Dream Sessions ({dreams.length})</h3>
				<div class="session-list">
					{#each dreams.slice(0, 10) as d}
						<Card>
							<div class="session-row">
								<Badge variant="info">{d.protocol ?? '—'}</Badge>
								<span class="session-dur">{d.duration_s ? `${Math.round(Number(d.duration_s) / 60)} min` : '—'}</span>
								<span class="session-date">{d.created_at ? new Date(String(d.created_at)).toLocaleDateString() : ''}</span>
								<Badge variant={d.lucid_achieved ? 'success' : 'default'}>{d.lucid_achieved ? 'Lucid' : 'Non-lucid'}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

	{:else if activeTab === 'stats'}
		<!-- ── Local Sleep Statistics ─────────────────────── -->
		<div class="grid-2">
			<Card>
				<div class="stat-panel">
					<div class="stat-panel-head">
						<h3>Sleep Debt</h3>
						<Badge variant={localDebt.debtHours > 2 ? 'warning' : localDebt.debtHours > 0 ? 'info' : 'success'}>
							{localDebt.nightsCounted} night{localDebt.nightsCounted === 1 ? '' : 's'}
						</Badge>
					</div>
					{#if localDebt.nightsCounted === 0}
						<p class="empty">No complete sessions yet. Run an entrainment session to accumulate data.</p>
					{:else}
						<div class="kv-row"><span class="kv-key">Logged</span><span class="kv-val">{localDebt.totalHoursLogged.toFixed(1)} h</span></div>
						<div class="kv-row"><span class="kv-key">Target</span><span class="kv-val">{localDebt.totalHoursTarget.toFixed(1)} h</span></div>
						{#if localDebt.debtHours > 0}
							<div class="kv-row"><span class="kv-key">Debt</span><span class="kv-val" style:color="#f59e0b">−{localDebt.debtHours.toFixed(1)} h</span></div>
						{:else if localDebt.surplusHours > 0}
							<div class="kv-row"><span class="kv-key">Surplus</span><span class="kv-val" style:color="#22c55e">+{localDebt.surplusHours.toFixed(1)} h</span></div>
						{:else}
							<div class="kv-row"><span class="kv-key">Balance</span><span class="kv-val" style:color="#22c55e">on target</span></div>
						{/if}
					{/if}
				</div>
			</Card>

			<Card>
				<div class="stat-panel">
					<div class="stat-panel-head">
						<h3>Regularity</h3>
						<Badge variant={localRegularity.score >= 80 ? 'success' : localRegularity.score >= 60 ? 'info' : 'warning'}>
							{localRegularity.samples} sample{localRegularity.samples === 1 ? '' : 's'}
						</Badge>
					</div>
					{#if localRegularity.samples === 0}
						<p class="empty">Need at least one session to compute bedtime / waketime regularity.</p>
					{:else}
						<div class="score-row">
							<span class="score-num">{localRegularity.score.toFixed(0)}</span>
							<span class="score-unit">/ 100</span>
						</div>
						<div class="kv-row"><span class="kv-key">Bedtime σ</span><span class="kv-val">{localRegularity.bedtimeStdHours.toFixed(2)} h</span></div>
						<div class="kv-row"><span class="kv-key">Wake σ</span><span class="kv-val">{localRegularity.waketimeStdHours.toFixed(2)} h</span></div>
					{/if}
				</div>
			</Card>
		</div>

		<section>
			<div class="section-head">
				<h3>Stage Distribution</h3>
				{#if localStages.totalMinutes > 0}
					<Badge variant={localStages.withinRecommendedRange ? 'success' : 'warning'}>
						{localStages.withinRecommendedRange ? 'Within NSF band' : 'Outside NSF band'}
					</Badge>
				{/if}
			</div>
			<Card>
				<div class="stage-dist">
					{#if localStages.totalMinutes === 0}
						<p class="empty">No per-stage data in the session log. Wearable / polysomnography integration populates this view.</p>
					{:else}
						<div class="kv-row">
							<span class="kv-key">Tracked total</span>
							<span class="kv-val">{(localStages.totalMinutes / 60).toFixed(1)} h</span>
						</div>
						<div class="stage-bars">
							{#each (['wake', 'n1', 'n2', 'n3', 'rem'] as const) as stageId}
								{@const fraction = localStages.fractions[stageId]}
								{@const pct = fraction * 100}
								<div class="stage-bar-row">
									<span class="stage-bar-label">{stageId.toUpperCase()}</span>
									<div class="stage-bar-track">
										<div class="stage-bar-fill"
											style:width="{Math.min(100, Math.max(0, pct)).toFixed(1)}%"
											style:background={STAGE_COLOUR[stageId]}></div>
									</div>
									<span class="stage-bar-pct">{pct.toFixed(1)}%</span>
								</div>
							{/each}
						</div>
						<p class="band-note">Reference bands per National Sleep Foundation 2015 consensus.</p>
					{/if}
				</div>
			</Card>
		</section>

	{:else if activeTab === 'circadian'}
		<!-- ── Circadian Profile ─────────────────────────── -->
		<div class="grid-2">
			<section>
				<h3>Circadian Profile</h3>
				<Card>
					<div class="circadian">
						{#if circadian}
							{#each Object.entries(circadian).filter(([k]) => k !== 'user_id').slice(0, 8) as [key, val]}
								<div class="circ-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span class="val">{typeof val === 'number' ? (val as number).toFixed(2) : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No circadian profile set.</p>
						{/if}
						<div class="circ-form">
							<div class="form-row">
								<label for="chrono">Chronotype:</label>
								<select id="chrono" bind:value={chronotype}>
									<option value="early">Early (Lion)</option>
									<option value="intermediate">Intermediate (Bear)</option>
									<option value="late">Late (Wolf)</option>
									<option value="irregular">Irregular (Dolphin)</option>
								</select>
							</div>
							<div class="form-row">
								<label for="wake">Wake:</label>
								<input id="wake" type="time" bind:value={wakeTime} />
							</div>
							<div class="form-row">
								<label for="bed">Sleep:</label>
								<input id="bed" type="time" bind:value={sleepTime} />
							</div>
							<div class="form-actions">
								<Button variant="primary" size="sm" onclick={saveCircadian}>Save</Button>
								<Button variant="secondary" size="sm" onclick={getRecommendation}>Recommend</Button>
							</div>
						</div>
					</div>
				</Card>
			</section>

			<section>
				<h3>Recommendation</h3>
				<Card>
					<div class="circadian">
						{#if recommendation}
							{#each Object.entries(recommendation).filter(([k]) => k !== 'user_id').slice(0, 10) as [key, val]}
								<div class="circ-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span class="val">{typeof val === 'number' ? (val as number).toFixed(2) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">Click "Recommend" to get your personalised circadian schedule.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }

	/* Tabs */
	.tabs { display: flex; gap: 0; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
	.tab {
		padding: 0.5rem 1rem; font-size: 0.8125rem; font-weight: 500;
		background: none; border: none; border-bottom: 2px solid transparent;
		color: var(--text-secondary); cursor: pointer; transition: all var(--transition-fast);
	}
	.tab:hover { color: var(--text-primary); }
	.tab.active { color: var(--accent-cyan); border-bottom-color: var(--accent-cyan); }

	/* Stages */
	.stage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1.5rem; }
	.stage-card {
		width: 100%; padding: 1rem; background: none; border: none; cursor: pointer;
		display: flex; flex-direction: column; gap: 0.5rem; text-align: left; color: inherit; font: inherit;
	}
	.stage-header { display: flex; justify-content: space-between; align-items: center; }
	.stage-name { font-size: 1rem; }
	.stage-hz { font-size: 0.75rem; font-family: monospace; font-weight: 600; }
	.stage-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.stage-bar { height: 4px; border-radius: 2px; overflow: hidden; }
	.stage-fill { height: 100%; border-radius: 2px; }

	.active-session { padding: 1.5rem; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }

	/* Sessions */
	.session-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.session-row { padding: 0.5rem 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.session-dur { font-weight: 600; font-family: monospace; }
	.session-date { font-size: 0.6875rem; color: var(--text-muted); font-family: monospace; margin-left: auto; }

	/* Polyphasic */
	.poly-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; margin-bottom: 1rem; }
	.poly-card {
		width: 100%; padding: 0.75rem; background: none; border: none; cursor: pointer;
		display: flex; flex-direction: column; gap: 0.25rem; text-align: center; color: inherit; font: inherit;
		transition: all var(--transition-fast);
	}
	.poly-card.selected { outline: 2px solid var(--accent-cyan); border-radius: var(--radius-md); }
	.poly-total { font-size: 1.125rem; font-weight: 700; color: var(--accent-cyan); font-family: monospace; }
	.poly-naps { font-size: 0.75rem; color: var(--text-muted); }
	.poly-detail { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.poly-desc { font-size: 0.875rem; color: var(--text-secondary); margin: 0; }
	.poly-info { display: flex; flex-direction: column; gap: 0.25rem; }
	.poly-warning { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; color: var(--text-secondary); padding: 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); }

	/* Schedule bar */
	.schedule-bar { margin-top: 0.75rem; }
	.sbar-label { font-size: 0.625rem; color: var(--text-muted); text-transform: uppercase; }
	.sbar-track { position: relative; height: 24px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 4px; margin: 0.25rem 0; overflow: hidden; }
	.sbar-block { position: absolute; top: 2px; height: 20px; border-radius: 3px; }
	.sbar-block.core { background: #6366f1; }
	.sbar-block.nap { background: #22c55e; }
	.sbar-hours { display: flex; justify-content: space-between; font-size: 0.625rem; color: var(--text-muted); font-family: monospace; }

	/* Dream protocols */
	.dream-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
	.dream-card {
		width: 100%; padding: 0.75rem; background: none; border: none; cursor: pointer;
		display: flex; flex-direction: column; gap: 0.375rem; text-align: left; color: inherit; font: inherit;
	}
	.dream-header { display: flex; justify-content: space-between; align-items: center; }
	.dream-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.dream-freq { font-size: 0.75rem; color: var(--accent-cyan); font-family: monospace; }
	.dream-cue-row { display: flex; gap: 0.5rem; align-items: center; width: 100%; max-width: 400px; }
	.cue-input {
		flex: 1; padding: 0.375rem 0.625rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem;
	}

	/* Circadian */
	.circadian { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.circ-row { display: flex; justify-content: space-between; text-transform: capitalize; font-size: 0.875rem; }
	.val { font-weight: 600; font-family: monospace; }
	.circ-form { margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 0.5rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { min-width: 80px; color: var(--text-secondary); }
	.form-row select, .form-row input { padding: 0.25rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; }
	.form-actions { display: flex; gap: 0.5rem; }

	/* KV rows */
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }

	/* Local stats */
	.stat-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.stat-panel-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem; }
	.stat-panel-head h3 { margin: 0; }
	.score-row { display: flex; align-items: baseline; gap: 0.375rem; margin-bottom: 0.25rem; }
	.score-num { font-size: 2rem; font-weight: 700; font-family: monospace; color: var(--accent-cyan); }
	.score-unit { font-size: 0.8125rem; color: var(--text-muted); font-family: monospace; }
	.section-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.section-head h3 { margin: 0; }
	.stage-dist { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.stage-bars { display: flex; flex-direction: column; gap: 0.375rem; margin-top: 0.5rem; }
	.stage-bar-row { display: grid; grid-template-columns: 3rem 1fr 3rem; gap: 0.5rem; align-items: center; font-size: 0.75rem; }
	.stage-bar-label { font-family: monospace; font-weight: 600; color: var(--text-secondary); }
	.stage-bar-track { height: 10px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 5px; overflow: hidden; }
	.stage-bar-fill { height: 100%; transition: width var(--transition-fast); }
	.stage-bar-pct { font-family: monospace; text-align: right; color: var(--text-primary); }
	.band-note { font-size: 0.6875rem; color: var(--text-muted); margin: 0.25rem 0 0 0; }

	.empty { color: var(--text-muted); font-size: 0.8125rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2, .stage-grid, .poly-grid { grid-template-columns: 1fr; } .dream-grid { grid-template-columns: 1fr; } }
</style>
