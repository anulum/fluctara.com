<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sessions (list, detail expand, delete, refresh, EVS summary)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let loading = $state(true);
	let refreshing = $state(false);
	let expandedId = $state<string | null>(null);
	let expandedDetail = $state<Session | null>(null);
	let loadingDetail = $state(false);
	let deleting = $state('');

	onMount(async () => {
		await fetchSessions();
	});

	async function fetchSessions() {
		loading = true;
		try {
			sessions = await sessionsApi.list(50);
		} catch { /* API unavailable */ }
		loading = false;
	}

	async function refreshSessions() {
		refreshing = true;
		try {
			sessions = await sessionsApi.list(50);
			addToast(`${sessions.length} sessions loaded`, 'success');
		} catch { addToast('Refresh failed', 'error'); }
		refreshing = false;
	}

	async function toggleDetail(id: string) {
		if (expandedId === id) {
			expandedId = null;
			expandedDetail = null;
			return;
		}
		expandedId = id;
		loadingDetail = true;
		try {
			expandedDetail = await sessionsApi.get(id);
		} catch {
			expandedDetail = sessions.find(s => s.id === id) ?? null;
		}
		loadingDetail = false;
	}

	async function deleteSession(id: string) {
		deleting = id;
		try {
			await sessionsApi.delete(id);
			sessions = sessions.filter(s => s.id !== id);
			if (expandedId === id) { expandedId = null; expandedDetail = null; }
			addToast('Session deleted', 'info');
		} catch {
			addToast('Failed to delete session', 'error');
		}
		deleting = '';
	}

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	}

	function evsVariant(grade: string | null): 'success' | 'warning' | 'danger' | 'info' {
		if (!grade) return 'info';
		if (grade === 'A' || grade === 'A+') return 'success';
		if (grade === 'B' || grade === 'B+') return 'info';
		if (grade === 'C') return 'warning';
		return 'danger';
	}

	let totalDuration = $derived(() => {
		return sessions.reduce((acc, s) => acc + s.duration_s, 0);
	});

	let avgEvs = $derived(() => {
		const withEvs = sessions.filter(s => s.evs_avg != null);
		if (withEvs.length === 0) return null;
		return withEvs.reduce((acc, s) => acc + (s.evs_avg ?? 0), 0) / withEvs.length;
	});
</script>

<svelte:head>
	<title>Sessions — Fluctara</title>
</svelte:head>

<div class="page">
	<div class="page-header">
		<div>
			<h2>Sessions</h2>
			<p class="subtitle">{sessions.length} sessions · {formatDuration(totalDuration())} total{avgEvs() != null ? ` · EVS avg ${(avgEvs() as number).toFixed(1)}` : ''}</p>
			<div class="quick-links">
				<a href="/app/workflows"><Button variant="secondary" size="sm">Workflows</Button></a>
				<a href="/app/audio"><Button variant="secondary" size="sm">Audio Lab</Button></a>
				<a href="/app/brain-health"><Button variant="secondary" size="sm">Brain Health</Button></a>
				<a href="/app/export"><Button variant="secondary" size="sm">Export</Button></a>
				<a href="/app/research"><Button variant="ghost" size="sm">Research</Button></a>
				<a href="/app/reporting"><Button variant="ghost" size="sm">Reporting</Button></a>
				<a href="/app/enterprise"><Button variant="ghost" size="sm">Enterprise</Button></a>
				<a href="/app/community"><Button variant="ghost" size="sm">Community</Button></a>
				<a href="/app/group"><Button variant="ghost" size="sm">Group</Button></a>
				<a href="/app/partners"><Button variant="ghost" size="sm">Partners</Button></a>
				<a href="/app/messages"><Button variant="ghost" size="sm">Messages</Button></a>
				<a href="/app/research-collab"><Button variant="ghost" size="sm">Research Collab</Button></a>
				<a href="/app/coherence"><Button variant="ghost" size="sm">Global Coherence</Button></a>
				<a href="/app/recovery"><Button variant="ghost" size="sm">Error Recovery</Button></a>
				<a href="/app/sync"><Button variant="ghost" size="sm">Sync Center</Button></a>
				<a href="/app/notifications"><Button variant="ghost" size="sm">Notification Center</Button></a>
				<a href="/app/cloud"><Button variant="ghost" size="sm">Cloud Suite</Button></a>
				<a href="/app/settings"><Button variant="ghost" size="sm">Settings</Button></a>
				<a href="/app/profile"><Button variant="ghost" size="sm">Profile</Button></a>
			</div>
		</div>
		<div class="header-actions">
			<Button variant="secondary" size="sm" onclick={refreshSessions} loading={refreshing}>Refresh</Button>
			<a href="/app/player"><Button variant="primary" size="sm">New Session</Button></a>
			<a href="/app/workflows"><Button variant="ghost" size="sm">Workflows</Button></a>
			<a href="/app/audio"><Button variant="ghost" size="sm">Audio Lab</Button></a>
			<a href="/app/brain-health"><Button variant="ghost" size="sm">Brain Health</Button></a>
			<a href="/app/export"><Button variant="ghost" size="sm">Export</Button></a>
			<a href="/app/community"><Button variant="ghost" size="sm">Community</Button></a>
			<a href="/app/research-collab"><Button variant="ghost" size="sm">Research Collab</Button></a>
			<a href="/app/messages"><Button variant="ghost" size="sm">Messages</Button></a>
			<a href="/app/group"><Button variant="ghost" size="sm">Group</Button></a>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if sessions.length === 0}
		<Card>
			<div class="empty">
				<p>No sessions yet. Start your first entrainment session.</p>
				<a href="/app/player"><Button variant="primary">Start Session</Button></a>
			</div>
		</Card>
	{:else}
		<div class="session-list">
			<div class="list-header">
				<span>Date</span>
				<span>Protocol</span>
				<span>Duration</span>
				<span>EVS</span>
				<span></span>
			</div>
			{#each sessions as s (s.id)}
				<div class="session-item" class:expanded={expandedId === s.id}>
					<button class="session-row" onclick={() => toggleDetail(s.id)}>
						<span class="date">{formatDate(s.created_at)}</span>
						<span class="proto">{s.protocol_id ?? 'Unknown'}</span>
						<span class="dur">{formatDuration(s.duration_s)}</span>
						<Badge variant={evsVariant(s.evs_grade)}>{s.evs_grade ?? '—'} {s.evs_avg != null ? (s.evs_avg as number).toFixed(0) : ''}</Badge>
						<span class="expand-icon">{expandedId === s.id ? '\u25B2' : '\u25BC'}</span>
					</button>
					{#if expandedId === s.id}
						<div class="detail-panel">
							{#if loadingDetail}
								<div class="center-sm"><Spinner /></div>
							{:else if expandedDetail}
								<div class="detail-grid">
									<div class="detail-item">
										<span class="detail-label">Protocol</span>
										<span class="detail-value">{expandedDetail.protocol_id ?? '—'}</span>
									</div>
									<div class="detail-item">
										<span class="detail-label">Duration</span>
										<span class="detail-value">{formatDuration(expandedDetail.duration_s)}</span>
									</div>
									<div class="detail-item">
										<span class="detail-label">EVS Grade</span>
										<Badge variant={evsVariant(expandedDetail.evs_grade)}>{expandedDetail.evs_grade ?? '—'}</Badge>
									</div>
									<div class="detail-item">
										<span class="detail-label">EVS Average</span>
										<span class="detail-value">{expandedDetail.evs_avg != null ? (expandedDetail.evs_avg as number).toFixed(1) : '—'}</span>
									</div>
									<div class="detail-item">
										<span class="detail-label">EVS Peak</span>
										<span class="detail-value">{expandedDetail.evs_peak != null ? (expandedDetail.evs_peak as number).toFixed(0) : '—'}</span>
									</div>
									<div class="detail-item">
										<span class="detail-label">Created</span>
										<span class="detail-value small">{new Date(expandedDetail.created_at).toLocaleString()}</span>
									</div>
									<div class="detail-item">
										<span class="detail-label">Updated</span>
										<span class="detail-value small">{new Date(expandedDetail.updated_at).toLocaleString()}</span>
									</div>
								</div>
								{#if Object.keys(expandedDetail.state).length > 0}
									<div class="state-section">
										<h4>Session State</h4>
										<div class="state-grid">
											{#each Object.entries(expandedDetail.state).slice(0, 12) as [key, val]}
												<div class="state-chip">
													<span class="state-key">{key.replace(/_/g, ' ')}</span>
													<span class="state-val">{typeof val === 'number' ? (val as number).toFixed(2) : String(val)}</span>
												</div>
											{/each}
										</div>
									</div>
								{/if}
								<div class="detail-actions">
									<a href="/app/player?replay={s.id}"><Button variant="primary" size="sm">Replay</Button></a>
									<a href="/app/sessions/{s.id}"><Button variant="secondary" size="sm">Full Detail</Button></a>
									<Button variant="secondary" size="sm" loading={deleting === s.id} onclick={() => deleteSession(s.id)}>Delete</Button>
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h4 { font-size: 0.8125rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
	.header-actions { display: flex; gap: 0.5rem; }

	.session-list { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-lg); overflow: hidden; }
	.list-header {
		display: grid;
		grid-template-columns: 140px 1fr 80px 100px 30px;
		gap: 0.75rem;
		padding: 0.625rem 1rem;
		font-size: 0.75rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		border-bottom: 1px solid var(--border);
	}

	.session-item { border-bottom: 1px solid var(--border); }
	.session-item:last-child { border-bottom: none; }
	.session-item.expanded { background: var(--bg-card-hover, var(--bg-secondary)); }

	.session-row {
		display: grid;
		grid-template-columns: 140px 1fr 80px 100px 30px;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		width: 100%;
		background: none;
		border: none;
		cursor: pointer;
		font: inherit;
		color: var(--text-primary);
		text-align: left;
		transition: background 0.15s;
	}
	.session-row:hover { background: var(--bg-card-hover, var(--bg-secondary)); }

	.date { font-size: 0.8125rem; color: var(--text-secondary); }
	.proto { font-size: 0.875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.dur { font-size: 0.8125rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
	.expand-icon { font-size: 0.625rem; color: var(--text-muted); }

	.detail-panel { padding: 0 1rem 1rem; }
	.detail-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; }
	.detail-item { text-align: center; }
	.detail-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 0.125rem; }
	.detail-value { font-size: 0.875rem; font-weight: 600; font-family: monospace; }
	.detail-value.small { font-size: 0.75rem; }

	.state-section { margin-top: 0.5rem; }
	.state-grid { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.state-chip {
		font-size: 0.75rem;
		padding: 0.25rem 0.5rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		display: flex;
		gap: 0.375rem;
	}
	.state-key { color: var(--text-muted); text-transform: capitalize; }
	.state-val { font-weight: 600; font-family: monospace; }

	.detail-actions { display: flex; gap: 0.5rem; margin-top: 0.75rem; }

	.empty { text-align: center; padding: 3rem; color: var(--text-secondary); }
	.empty p { margin-bottom: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.center-sm { display: flex; justify-content: center; padding: 1rem; }
	@media (max-width: 768px) {
		.list-header, .session-row { grid-template-columns: 100px 1fr 60px 80px 24px; gap: 0.5rem; }
		.detail-grid { grid-template-columns: repeat(2, 1fr); }
		.page-header { flex-direction: column; gap: 0.5rem; }
		.quick-links { justify-content: flex-start; }
	}
</style>
