<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Dashboard (CCW-parity: readiness ring, goal cards, AI insights, device status)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi, analyticsApi, discoveryApi, devicesApi, intelligenceApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import StatCard from '$lib/components/dashboard/StatCard.svelte';
	import RecentSessions from '$lib/components/dashboard/RecentSessions.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let metrics = $state<Record<string, unknown> | null>(null);
	let readiness = $state<Record<string, unknown> | null>(null);
	let recommendations = $state<Record<string, unknown>[]>([]);
	let connectedDevices = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }

		await Promise.allSettled([
			sessionsApi.list(20).then(s => { sessions = s; }).catch(() => {}),
			analyticsApi.metrics(userId, 'week').then(m => { metrics = m; }).catch(() => {}),
			discoveryApi.readiness({
				prior_sleep_quality: 70, pre_hrv_rmssd: 35, chronotype_alignment: 0.7,
				estimated_stress: 0.4, days_since_last_session: 1, total_session_count: 0,
				hour_of_day: new Date().getHours()
			}).then(r => { readiness = r; }).catch(() => {}),
			intelligenceApi.recommend().then(r => {
				const data = r as unknown as Record<string, unknown>;
				recommendations = (data.recommendations ?? []) as Record<string, unknown>[];
			}).catch(() => {}),
			devicesApi.status().then(d => { connectedDevices = (d ?? []) as Record<string, unknown>[]; }).catch(() => {}),
		]);
		loading = false;
	});

	let totalSessions = $derived((metrics as Record<string, number>)?.sessions_completed ?? sessions.length);
	let avgEvs = $derived(() => {
		const val = (metrics as Record<string, number>)?.average_evs;
		if (val != null) return val.toFixed(0);
		const scored = sessions.filter(s => s.evs_avg != null);
		if (scored.length === 0) return '—';
		return (scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length).toFixed(0);
	});
	let totalMinutes = $derived(() => {
		const val = (metrics as Record<string, number>)?.total_duration_min;
		if (val != null) return Math.round(val);
		return Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60);
	});
	let readinessScore = $derived(() => {
		const score = (readiness as Record<string, number>)?.readiness_score;
		return score != null ? Math.round(score) : null;
	});
	let readinessPct = $derived(() => {
		const s = readinessScore();
		return s != null ? s : 0;
	});
	let tierLabel = $derived(tier.current.charAt(0).toUpperCase() + tier.current.slice(1));

	// SVG ring computation
	const RING_R = 54;
	const RING_CIRC = 2 * Math.PI * RING_R;
	let ringOffset = $derived(() => RING_CIRC - (readinessPct() / 100) * RING_CIRC);
</script>

<svelte:head>
	<title>Dashboard — Fluctara</title>
</svelte:head>

<div class="dashboard">
	<div class="header-row">
		<h2>Welcome back{auth.user ? `, ${auth.user.display_name}` : ''}</h2>
		<div class="header-badges">
			<Badge variant={tier.current === 'free' ? 'default' : 'success'}>{tierLabel}</Badge>
			{#if connectedDevices.length > 0}
				<Badge variant="success">{connectedDevices.length} device{connectedDevices.length > 1 ? 's' : ''}</Badge>
			{/if}
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Hero: Readiness ring + goal cards -->
		<div class="hero-row">
			<div class="readiness-ring">
				<svg viewBox="0 0 120 120" class="ring-svg">
					<circle cx="60" cy="60" r={RING_R} fill="none" stroke="var(--border)" stroke-width="8" />
					<circle cx="60" cy="60" r={RING_R} fill="none" stroke="url(#ring-grad)" stroke-width="8"
						stroke-linecap="round" stroke-dasharray={RING_CIRC} stroke-dashoffset={ringOffset()}
						transform="rotate(-90 60 60)" class="ring-progress" />
					<defs>
						<linearGradient id="ring-grad" x1="0%" y1="0%" x2="100%" y2="0%">
							<stop offset="0%" stop-color="var(--accent-cyan)" />
							<stop offset="100%" stop-color="var(--accent-purple)" />
						</linearGradient>
					</defs>
				</svg>
				<div class="ring-label">
					<span class="ring-value">{readinessScore() ?? '—'}</span>
					<span class="ring-sub">Readiness</span>
				</div>
			</div>

			<div class="goal-cards">
				{#each [
					{ label: 'Focus', icon: '🎯', href: '/app/player', protocol: 'deep_focus' },
					{ label: 'Relax', icon: '🧘', href: '/app/player', protocol: 'instant_calm' },
					{ label: 'Sleep', icon: '🌙', href: '/app/player', protocol: 'gentle_relax' },
					{ label: 'Meditate', icon: '🔮', href: '/app/player', protocol: 'hrv_coherence' },
				] as goal}
					<a href={goal.href} class="goal-card">
						<span class="goal-icon">{goal.icon}</span>
						<span class="goal-label">{goal.label}</span>
					</a>
				{/each}
			</div>
		</div>

		<!-- Stats -->
		<div class="stats">
			<StatCard label="Sessions" value={totalSessions} />
			<StatCard label="Avg EVS" value={avgEvs()} sub="out of 100" />
			<StatCard label="Total Time" value="{totalMinutes()} min" />
		</div>

		<div class="grid">
			<!-- Sessions list -->
			<RecentSessions {sessions} />

			<div class="side">
				<!-- AI Recommendations -->
				<Card>
					<div class="side-panel">
						<h3>AI Insights</h3>
						{#if recommendations.length > 0}
							{#each recommendations.slice(0, 3) as rec}
								<div class="insight-card">
									<strong>{rec.protocol_id ?? rec.title ?? 'Recommendation'}</strong>
									<p>{rec.reason ?? rec.description ?? ''}</p>
									{#if rec.confidence}
										<span class="confidence">{Math.round(Number(rec.confidence) * 100)}% match</span>
									{/if}
								</div>
							{/each}
						{:else}
							<p class="muted">Complete a few sessions to get personalised recommendations.</p>
						{/if}
					</div>
				</Card>

				<!-- Quick actions -->
				<Card>
					<div class="side-panel">
						<h3>Quick Start</h3>
						<p class="muted">Begin an entrainment session with a recommended protocol.</p>
						<a href="/app/player"><Button variant="primary">Open Player</Button></a>
					</div>
				</Card>

				{#if tier.current === 'free'}
					<Card>
						<div class="side-panel upgrade">
							<strong>Unlock more</strong>
							<p class="muted">Upgrade to Premium for analytics, biometrics, devices, and AI features.</p>
							<a href="/app/billing" class="upgrade-link">View plans</a>
						</div>
					</Card>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.dashboard { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin: 0; }
	h3 { font-size: 0.9375rem; font-weight: 600; margin-bottom: 0.75rem; }
	.header-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.5rem; }
	.header-badges { display: flex; gap: 0.5rem; }

	.hero-row { display: flex; align-items: center; gap: 2rem; margin-bottom: 1.5rem; }

	.readiness-ring { position: relative; width: 120px; height: 120px; flex-shrink: 0; }
	.ring-svg { width: 100%; height: 100%; }
	.ring-progress { transition: stroke-dashoffset 0.8s ease; }
	.ring-label {
		position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; justify-content: center; pointer-events: none;
	}
	.ring-value { font-size: 1.75rem; font-weight: 700; font-variant-numeric: tabular-nums; }
	.ring-sub { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }

	.goal-cards { display: flex; gap: 0.75rem; flex: 1; }
	.goal-card {
		flex: 1; display: flex; flex-direction: column; align-items: center; gap: 0.375rem;
		padding: 1rem; background: var(--bg-card); border: 1px solid var(--border);
		border-radius: var(--radius-lg); text-decoration: none; color: var(--text-primary);
		transition: border-color var(--transition-fast), transform var(--transition-fast);
		cursor: pointer;
	}
	.goal-card:hover { border-color: var(--accent-cyan); transform: translateY(-2px); }
	.goal-icon { font-size: 1.5rem; }
	.goal-label { font-size: 0.8125rem; font-weight: 500; }

	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
	.grid { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
	.side { display: flex; flex-direction: column; gap: 1rem; }
	.side-panel { padding: 1.25rem; }

	.insight-card { margin-bottom: 0.75rem; }
	.insight-card strong { font-size: 0.875rem; text-transform: capitalize; }
	.insight-card p { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0; }
	.confidence { font-size: 0.75rem; color: var(--accent-cyan); }

	.muted { font-size: 0.8125rem; color: var(--text-muted); }
	.upgrade { text-align: center; }
	.upgrade-link { font-size: 0.8125rem; color: var(--accent-cyan); display: inline-block; margin-top: 0.5rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.grid { grid-template-columns: 1fr; }
		.hero-row { flex-direction: column; align-items: flex-start; }
		.goal-cards { flex-wrap: wrap; }
	}
</style>
