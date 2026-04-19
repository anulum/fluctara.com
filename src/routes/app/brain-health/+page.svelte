<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Brain Health
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import type { Session } from '$lib/types/api';
	import { sessionsApi, closedLoopApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';

	type Entity = Record<string, unknown>;

	interface CalendarCell {
		date: string;
		count: number;
		level: number;
		isToday: boolean;
	}

	interface TrendPoint {
		index: number;
		score: number;
		date: string;
		label: string;
	}

	const RANGE_OPTIONS = [30, 90, 365] as const;
	const FINGERPRINT_UNLOCK = 5;

	let loading = $state(true);
	let refreshing = $state(false);
	let trendRange = $state<(typeof RANGE_OPTIONS)[number]>(30);
	let sessions = $state<Session[]>([]);
	let closedLoopStatus = $state<Entity | null>(null);
	let closedLoopHistory = $state<Entity[]>([]);

	function sessionDate(session: Session): Date {
		const raw = String(session.created_at ?? session.updated_at ?? new Date().toISOString());
		const parsed = new Date(raw);
		return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
	}

	function sessionScore(session: Session): number {
		const state = (session.state ?? {}) as Record<string, unknown>;
		const legacy = session as Session & { evs_score?: unknown };
		const raw = session.evs_avg ?? legacy.evs_score ?? state['evs_avg'] ?? 0;
		const value = Number(raw);
		return Number.isFinite(value) ? value : 0;
	}

	function sessionDurationMinutes(session: Session): number {
		const state = (session.state ?? {}) as Record<string, unknown>;
		const duration = Number(session.duration_s ?? state['duration_s'] ?? 0);
		return Number.isFinite(duration) ? Math.max(1, Math.round(duration / 60)) : 1;
	}

	function frequencyKey(session: Session): string {
		const state = (session.state ?? {}) as Record<string, unknown>;
		return String(state['target_hz'] ?? state['beat_hz'] ?? state['frequency_hz'] ?? session.protocol_id ?? 'unknown');
	}

	function timeOfDay(session: Session): string {
		const hour = sessionDate(session).getHours();
		if (hour < 6) return 'night';
		if (hour < 12) return 'morning';
		if (hour < 18) return 'afternoon';
		return 'evening';
	}

	function dayKey(date: Date): string {
		return date.toISOString().slice(0, 10);
	}

	function readableDate(date: Date): string {
		return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}

	function pathFor(scores: number[]): string {
		if (scores.length === 0) return '';
		if (scores.length === 1) return 'M 0 50';
		return scores
			.map((score, index) => {
				const x = (index / (scores.length - 1)) * 100;
				const y = 100 - Math.max(0, Math.min(100, score));
				return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
			})
			.join(' ');
	}

	function movingAverage(values: number[], window = 7): number[] {
		if (values.length === 0) return [];
		return values.map((_, index) => {
			const start = Math.max(0, index - window + 1);
			const slice = values.slice(start, index + 1);
			return slice.reduce((a, b) => a + b, 0) / slice.length;
		});
	}

	function countMapFor(list: Session[]): Map<string, number> {
		const map = new Map<string, number>();
		for (const session of list) {
			const key = dayKey(sessionDate(session));
			map.set(key, (map.get(key) ?? 0) + 1);
		}
		return map;
	}

	function buildCalendar(list: Session[]): CalendarCell[] {
		const today = new Date();
		const start = new Date(today);
		start.setDate(start.getDate() - 364);
		start.setHours(0, 0, 0, 0);
		const map = countMapFor(list);
		const cells: CalendarCell[] = [];
		for (let i = 0; i < 365; i += 1) {
			const date = new Date(start);
			date.setDate(start.getDate() + i);
			const key = dayKey(date);
			const count = map.get(key) ?? 0;
			cells.push({
				date: key,
				count,
				level: count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count === 3 ? 3 : 4,
				isToday: key === dayKey(today)
			});
		}
		return cells;
	}

	let visibleSessions = $derived.by(() => {
		const cutoff = new Date();
		cutoff.setDate(cutoff.getDate() - trendRange);
		return sessions
			.slice()
			.sort((a, b) => sessionDate(a).getTime() - sessionDate(b).getTime())
			.filter((session) => sessionDate(session) >= cutoff);
	});

	let trendScores = $derived.by(() => visibleSessions.map((session) => sessionScore(session)));
	let trendAverage = $derived.by(() => {
		if (trendScores.length === 0) return 0;
		return trendScores.reduce((a, b) => a + b, 0) / trendScores.length;
	});
	let trendPeak = $derived.by(() => (trendScores.length ? Math.max(...trendScores) : 0));
	let trendDelta = $derived.by(() => {
		if (trendScores.length < 4) return 0;
		const split = Math.floor(trendScores.length / 2);
		const first = trendScores.slice(0, split);
		const second = trendScores.slice(split);
		const firstAvg = first.reduce((a, b) => a + b, 0) / (first.length || 1);
		const secondAvg = second.reduce((a, b) => a + b, 0) / (second.length || 1);
		return secondAvg - firstAvg;
	});
	let trendPoints = $derived.by(() =>
		visibleSessions.map((session, index) => ({
			index,
			score: sessionScore(session),
			date: sessionDate(session).toISOString(),
			label: readableDate(sessionDate(session))
		}))
	);
	let trendPath = $derived.by(() => pathFor(trendScores));
	let trendAveragePath = $derived.by(() => pathFor(movingAverage(trendScores)));
	let calendarCells = $derived.by(() => buildCalendar(sessions));
	let totalSessions = $derived.by(() => sessions.length);
	let totalMinutes = $derived.by(() => sessions.reduce((acc, session) => acc + sessionDurationMinutes(session), 0));
	let averageScore = $derived.by(() => {
		if (sessions.length === 0) return 0;
		return sessions.reduce((acc, session) => acc + sessionScore(session), 0) / sessions.length;
	});
	let peakScore = $derived.by(() => (sessions.length ? Math.max(...sessions.map((session) => sessionScore(session))) : 0));

	let currentStreak = $derived.by(() => {
		const days = new Set(sessions.map((session) => dayKey(sessionDate(session))));
		const today = new Date();
		let streak = 0;
		for (let i = 0; i < 365; i += 1) {
			const date = new Date(today);
			date.setDate(date.getDate() - i);
			if (days.has(dayKey(date))) {
				streak += 1;
			} else if (i === 0) {
				return 0;
			} else {
				break;
			}
		}
		return streak;
	});

	let longestStreak = $derived.by(() => {
		const days = new Set(sessions.map((session) => dayKey(sessionDate(session))));
		let streak = 0;
		let longest = 0;
		for (let i = 364; i >= 0; i -= 1) {
			const date = new Date();
			date.setDate(date.getDate() - i);
			if (days.has(dayKey(date))) {
				streak += 1;
				longest = Math.max(longest, streak);
			} else {
				streak = 0;
			}
		}
		return longest;
	});

	let consistencyScore = $derived.by(() => {
		const days = new Set(sessions.map((session) => dayKey(sessionDate(session))));
		const today = new Date();
		let hits = 0;
		for (let i = 0; i < 30; i += 1) {
			const date = new Date(today);
			date.setDate(date.getDate() - i);
			if (days.has(dayKey(date))) hits += 1;
		}
		return Math.round((hits / 30) * 100);
	});

	let bestFrequency = $derived.by(() => {
		const groups = new Map<string, number[]>();
		for (const session of sessions) {
			const key = frequencyKey(session);
			const scores = groups.get(key) ?? [];
			scores.push(sessionScore(session));
			groups.set(key, scores);
		}
		let best = { key: 'unknown', score: 0 };
		for (const [key, scores] of groups.entries()) {
			if (scores.length < 2) continue;
			const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
			if (avg > best.score) best = { key, score: avg };
		}
		return best;
	});

	let bestDuration = $derived.by(() => {
		const groups = new Map<number, number[]>();
		for (const session of sessions) {
			const key = sessionDurationMinutes(session);
			const scores = groups.get(key) ?? [];
			scores.push(sessionScore(session));
			groups.set(key, scores);
		}
		let best = { key: 0, score: 0 };
		for (const [key, scores] of groups.entries()) {
			if (scores.length < 2) continue;
			const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
			if (avg > best.score) best = { key, score: avg };
		}
		return best;
	});

	let bestTimeOfDay = $derived.by(() => {
		const groups = new Map<string, number[]>();
		for (const session of sessions) {
			const key = timeOfDay(session);
			const scores = groups.get(key) ?? [];
			scores.push(sessionScore(session));
			groups.set(key, scores);
		}
		let best = { key: 'morning', score: 0 };
		for (const [key, scores] of groups.entries()) {
			if (scores.length < 2) continue;
			const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
			if (avg > best.score) best = { key, score: avg };
		}
		return best;
	});

	let fingerprintUnlocked = $derived.by(() => sessions.length >= FINGERPRINT_UNLOCK);

	async function loadData() {
		refreshing = true;
		try {
			const [sessionList, status, history] = await Promise.allSettled([
				sessionsApi.list(120),
				closedLoopApi.status(),
				closedLoopApi.history()
			]);

			if (sessionList.status === 'fulfilled') sessions = sessionList.value;
			if (status.status === 'fulfilled') closedLoopStatus = status.value;
			if (history.status === 'fulfilled') closedLoopHistory = history.value;
		} catch {
			// keep the page usable even if one surface fails
		} finally {
			refreshing = false;
			loading = false;
		}
	}

	async function refreshAll() {
		await loadData();
	}

	function openRecommendedSurface() {
		goto('/app/player');
	}

	onMount(async () => {
		await loadData();
	});
</script>

<svelte:head>
	<title>Brain Health — Fluctara</title>
</svelte:head>

<TierGate required="premium">
<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone Brain Health parity</p>
			<h1>Brain Health</h1>
			<p class="lede">
				Longitudinal EVS trends, session consistency, fingerprinting, and closed-loop visibility from the
				same data surfaces the workspace already tracks.
			</p>
			<div class="hero-links">
				<a href="/app/sessions"><Button variant="secondary">Sessions</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="secondary">Closed-Loop</Button></a>
				<a href="/app/analytics"><Button variant="secondary">Analytics</Button></a>
				<a href="/app/smart"><Button variant="secondary">Smart</Button></a>
				<a href="/app/therapy"><Button variant="secondary">Therapy</Button></a>
				<a href="/app/sleep"><Button variant="secondary">Sleep</Button></a>
				<a href="/app/evs-dashboard"><Button variant="secondary">EVS Dashboard</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={fingerprintUnlocked ? 'success' : 'warning'}>
				{fingerprintUnlocked ? 'Fingerprint unlocked' : `${sessions.length} / ${FINGERPRINT_UNLOCK}`}
			</Badge>
			<Button variant="ghost" onclick={refreshAll} loading={refreshing}>Refresh</Button>
			<Button variant="primary" onclick={openRecommendedSurface}>Open Session Runtime</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="metrics">
			<Card><div class="metric"><p class="eyebrow">Sessions</p><h2>{totalSessions}</h2><p>Total entrainment sessions in the current library.</p></div></Card>
			<Card><div class="metric"><p class="eyebrow">Avg EVS</p><h2>{averageScore.toFixed(1)}</h2><p>Mean EVS across the selected history.</p></div></Card>
			<Card><div class="metric"><p class="eyebrow">Peak EVS</p><h2>{peakScore.toFixed(0)}</h2><p>Highest EVS reached in the selected history.</p></div></Card>
			<Card><div class="metric"><p class="eyebrow">Consistency</p><h2>{consistencyScore}%</h2><p>Days with at least one session in the last 30 days.</p></div></Card>
		</section>

		<section class="columns">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<h2>EVS Trend</h2>
							<p class="muted">30 / 90 / 365 day trend with moving average</p>
						</div>
						<div class="range-pills">
							{#each RANGE_OPTIONS as range}
								<button class="pill" class:active={trendRange === range} onclick={() => (trendRange = range)}>{range}d</button>
							{/each}
						</div>
					</div>
					{#if trendScores.length > 1}
						<div class="trend-wrap">
							<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="EVS trend chart">
								<defs>
									<linearGradient id="brain-health-fill" x1="0" x2="0" y1="0" y2="1">
										<stop offset="0%" stop-color="rgba(34,197,94,0.32)" />
										<stop offset="100%" stop-color="rgba(34,197,94,0)" />
									</linearGradient>
								</defs>
								{#if trendAveragePath}
									<path d={trendAveragePath} class="trend-line trend-line--average" />
								{/if}
								{#if trendPath}
									<path d={trendPath} class="trend-line" />
								{/if}
							</svg>
						</div>
						<div class="trend-stats">
							<div class="trend-stat"><span>Average</span><strong>{trendAverage.toFixed(1)}</strong></div>
							<div class="trend-stat"><span>Peak</span><strong>{trendPeak.toFixed(0)}</strong></div>
							<div class="trend-stat"><span>Delta</span><strong>{trendDelta > 0 ? '+' : ''}{trendDelta.toFixed(1)}</strong></div>
							<div class="trend-stat"><span>Sessions</span><strong>{visibleSessions.length}</strong></div>
						</div>
					{:else}
						<div class="empty">Not enough sessions for this trend range.</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<h2>Closed-Loop Visibility</h2>
							<p class="muted">Current adaptation state and recent activity</p>
						</div>
						<Badge variant={closedLoopStatus ? 'success' : 'default'}>
							{closedLoopStatus?.active === true || closedLoopStatus?.state === 'running' ? 'Active' : 'Idle'}
						</Badge>
					</div>
					<div class="detail-grid">
						{#each Object.entries(closedLoopStatus ?? {}).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)).slice(0, 8) as [key, value]}
							<div class="detail-item">
								<span class="detail-label">{key.replace(/_/g, ' ')}</span>
								<span class="detail-value">{String(value)}</span>
							</div>
						{/each}
					</div>
					<div class="summary">
						<strong>Recent Adaptations</strong>
						{#if closedLoopHistory.length > 0}
							<div class="history-list">
								{#each closedLoopHistory.slice(0, 6) as item}
									<div class="history-row">
										<strong>{String(item.metric ?? item.rule ?? item.type ?? 'Adaptation')}</strong>
										<p>{String(item.action ?? item.result ?? item.status ?? '')}</p>
									</div>
								{/each}
							</div>
						{:else}
							<div class="empty">No closed-loop history available.</div>
						{/if}
					</div>
				</div>
			</Card>
		</section>

		<section class="columns">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<h2>Session Calendar</h2>
							<p class="muted">GitHub-style consistency view for the last year</p>
						</div>
						<div class="calendar-meta">
							<span>{currentStreak} day streak</span>
							<span>{longestStreak} best streak</span>
						</div>
					</div>
					<div class="calendar-grid">
								{#each calendarCells as cell}
							<div
								class="calendar-cell"
								class:is-today={cell.isToday}
								data-level={cell.level}
								title={`${cell.date}: ${cell.count} session${cell.count === 1 ? '' : 's'}`}
							></div>
						{/each}
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<h2>Brain Fingerprint</h2>
							<p class="muted">Preference profile based on sessions and EVS outcomes</p>
						</div>
						<Badge variant={fingerprintUnlocked ? 'success' : 'warning'}>
							{fingerprintUnlocked ? 'Unlocked' : 'Locked'}
						</Badge>
					</div>
					{#if fingerprintUnlocked}
						<div class="fingerprint-grid">
							<div class="fingerprint-card"><span>Best Frequency</span><strong>{bestFrequency.key} Hz</strong><small>Average EVS {bestFrequency.score.toFixed(1)}</small></div>
							<div class="fingerprint-card"><span>Optimal Duration</span><strong>{bestDuration.key} min</strong><small>Highest mean EVS</small></div>
							<div class="fingerprint-card"><span>Best Time</span><strong>{bestTimeOfDay.key}</strong><small>Best mean EVS {bestTimeOfDay.score.toFixed(1)}</small></div>
							<div class="fingerprint-card"><span>Consistency</span><strong>{consistencyScore}%</strong><small>30 day session consistency</small></div>
							<div class="fingerprint-card"><span>Improvement</span><strong>{trendDelta > 0 ? '+' : ''}{trendDelta.toFixed(1)}</strong><small>Recent trend delta</small></div>
							<div class="fingerprint-card"><span>Minutes Tracked</span><strong>{totalMinutes}</strong><small>Total session runtime</small></div>
						</div>
					{:else}
						<div class="fingerprint-locked">
							<div class="fingerprint-lock-icon">🧬</div>
							<div>
								<strong>Brain fingerprint locked</strong>
								<p>Complete {FINGERPRINT_UNLOCK} sessions to unlock the preference profile.</p>
								<p>{sessions.length} / {FINGERPRINT_UNLOCK} sessions completed</p>
							</div>
						</div>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="panel-head">
				<div>
					<h2>Recent Sessions</h2>
					<p class="muted">Latest EVS entries used by the brain health model</p>
				</div>
				<div class="inline-actions">
					<a href="/app/sessions"><Button variant="secondary" size="sm">Sessions</Button></a>
					<a href="/app/analytics"><Button variant="ghost" size="sm">Analytics</Button></a>
					<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop</Button></a>
				</div>
			</div>
			<div class="session-list">
				{#each sessions.slice(-8).reverse() as session}
					<Card hover={true}>
						<div class="session-row">
							<div class="session-copy">
								<strong>{String(session.protocol_id ?? 'Unknown protocol')}</strong>
								<p>{sessionDate(session).toLocaleString()}</p>
								<small>Duration {sessionDurationMinutes(session)} min · Frequency {frequencyKey(session)}</small>
							</div>
							<div class="session-actions">
								<Badge variant="success">{sessionScore(session).toFixed(0)} EVS</Badge>
								<a href={`/app/player?replay=${session.id}`}><Button variant="ghost" size="sm">Replay</Button></a>
							</div>
						</div>
					</Card>
				{/each}
			</div>
		</section>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 1180px; display: flex; flex-direction: column; gap: 1rem; }
	.hero {
		padding: 1.4rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.5rem); margin: 0.15rem 0 0.35rem; }
	h2 { font-size: 1.1rem; margin: 0; }
	.lede, .muted, p, small { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions, .inline-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
	.hero-actions { justify-content: flex-end; }
	.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.metric { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.metric h2 { font-size: 1.5rem; }
	.columns { display: grid; grid-template-columns: 1.4fr 1fr; gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.9rem; }
	.panel-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.range-pills { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.pill {
		padding: 0.34rem 0.7rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		cursor: pointer;
	}
	.pill.active { border-color: var(--accent-cyan); color: var(--text-primary); }
	.trend-wrap {
		height: 220px;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
		overflow: hidden;
	}
	svg { width: 100%; height: 100%; display: block; }
	.trend-line { fill: none; stroke: var(--accent-cyan); stroke-width: 2.5; }
	.trend-line--average { stroke: rgba(255,255,255,0.35); stroke-width: 1.8; }
	.trend-stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 0.5rem;
	}
	.trend-stat {
		padding: 0.65rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.trend-stat span { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); }
	.trend-stat strong { font-size: 1.05rem; }
	.detail-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 0.5rem;
	}
	.detail-item {
		padding: 0.7rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.detail-label { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); }
	.detail-value { font-size: 0.88rem; color: var(--text-primary); word-break: break-word; }
	.summary {
		padding: 0.85rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.history-list { display: flex; flex-direction: column; gap: 0.45rem; }
	.history-row {
		padding: 0.65rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.calendar-meta { display: flex; gap: 0.75rem; flex-wrap: wrap; font-size: 0.8rem; color: var(--text-secondary); }
	.calendar-grid {
		display: grid;
		grid-template-columns: repeat(53, minmax(10px, 1fr));
		grid-auto-rows: 10px;
		gap: 3px;
	}
	.calendar-cell {
		border-radius: 3px;
		background: rgba(255, 255, 255, 0.05);
		border: 1px solid rgba(255,255,255,0.03);
	}
	.calendar-cell[data-level='1'] { background: rgba(34,197,94,0.18); }
	.calendar-cell[data-level='2'] { background: rgba(34,197,94,0.34); }
	.calendar-cell[data-level='3'] { background: rgba(34,197,94,0.55); }
	.calendar-cell[data-level='4'] { background: rgba(34,197,94,0.82); }
	.calendar-cell.is-today { outline: 1px solid var(--accent-cyan); }
	.fingerprint-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.5rem;
	}
	.fingerprint-card {
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.fingerprint-card span, .fingerprint-locked p { color: var(--text-secondary); font-size: 0.75rem; }
	.fingerprint-card strong { font-size: 1rem; }
	.fingerprint-locked {
		display: flex;
		gap: 0.9rem;
		align-items: center;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255,255,255,0.02);
	}
	.fingerprint-lock-icon { font-size: 2rem; }
	.session-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.session-row { padding: 1rem; display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.session-copy { display: flex; flex-direction: column; gap: 0.2rem; }
	.session-actions { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 960px) {
		.hero, .columns { grid-template-columns: 1fr; flex-direction: column; }
	}
	@media (max-width: 720px) {
		.calendar-grid { grid-template-columns: repeat(26, minmax(8px, 1fr)); }
		.session-row { flex-direction: column; align-items: flex-start; }
	}
</style>
