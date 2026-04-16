<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Export Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { sessionsApi, researchApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import type { Session } from '$lib/types/api';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions: Session[] = $state([]);
	let selected = $state(new Set<string>());
	let format: 'csv' | 'json' = $state('csv');
	let loading = $state(true);
	let exporting = $state(false);

	onMount(async () => {
		try {
			sessions = await sessionsApi.list(200);
		} catch {
			addToast('Failed to load sessions', 'error');
		}
		loading = false;
	});

	function toggle(id: string) {
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		selected = next;
	}

	function toggleAll() {
		if (selected.size === sessions.length) {
			selected = new Set();
		} else {
			selected = new Set(sessions.map((s) => s.id));
		}
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleDateString('en-GB', {
			day: '2-digit',
			month: 'short',
			year: 'numeric'
		});
	}

	function formatDuration(s: number): string {
		const m = Math.floor(s / 60);
		const sec = Math.round(s % 60);
		return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
	}

	function buildCsv(rows: Session[]): string {
		const header = 'id,created_at,protocol_id,duration_s,evs_grade,evs_avg,evs_peak';
		const lines = rows.map(
			(s) =>
				`${s.id},${s.created_at},${s.protocol_id ?? ''},${s.duration_s},${s.evs_grade ?? ''},${s.evs_avg ?? ''},${s.evs_peak ?? ''}`
		);
		return [header, ...lines].join('\n');
	}

	function download(content: string, filename: string, mime: string) {
		const blob = new Blob([content], { type: mime });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}

	async function handleExport() {
		const rows = sessions.filter((s) => selected.has(s.id));
		if (rows.length === 0) {
			addToast('Select at least one session', 'warning');
			return;
		}

		exporting = true;
		try {
			const ts = new Date().toISOString().slice(0, 10);
			if (format === 'csv') {
				download(buildCsv(rows), `fluctara-sessions-${ts}.csv`, 'text/csv');
			} else {
				const json = JSON.stringify({ exported: ts, sessions: rows }, null, 2);
				download(json, `fluctara-sessions-${ts}.json`, 'application/json');
			}
			addToast(`Exported ${rows.length} session${rows.length > 1 ? 's' : ''} as ${format.toUpperCase()}`, 'success');
		} catch {
			addToast('Export failed', 'error');
		}
		exporting = false;
	}
</script>

<svelte:head><title>Export — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="export-page">
	<h2>Export Sessions</h2>
	<div class="quick-links">
		<a href="/app/sessions"><Button variant="secondary">Open Sessions</Button></a>
		<a href="/app/research"><Button variant="ghost">Research</Button></a>
		<a href="/app/reporting"><Button variant="ghost">Reports</Button></a>
		<a href="/app/enterprise"><Button variant="ghost">Enterprise</Button></a>
		<a href="/app/community"><Button variant="ghost">Community</Button></a>
		<a href="/app/group"><Button variant="ghost">Group</Button></a>
		<a href="/app/partners"><Button variant="ghost">Partners</Button></a>
		<a href="/app/messages"><Button variant="ghost">Messages</Button></a>
		<a href="/app/research-collab"><Button variant="ghost">Research Collab</Button></a>
		<a href="/app/settings"><Button variant="ghost">Settings</Button></a>
		<a href="/app/profile"><Button variant="ghost">Profile</Button></a>
	</div>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin:0.75rem 0 1.25rem;">
		<a href="/app/sessions"><Button variant="secondary">Open Sessions</Button></a>
		<a href="/app/reporting"><Button variant="ghost">Open Reports</Button></a>
		<a href="/app/research-collab"><Button variant="ghost">Open Research Collab</Button></a>
		<a href="/app/community"><Button variant="ghost">Open Community</Button></a>
		<a href="/app/group"><Button variant="ghost">Open Group</Button></a>
		<a href="/app/partners"><Button variant="ghost">Open Partners</Button></a>
	</div>

	{#if loading}
		<div class="centre"><Spinner /></div>
	{:else}
		<div class="controls">
			<fieldset class="format-picker" role="radiogroup" aria-label="Export format">
				<label class:active={format === 'csv'}>
					<input type="radio" name="format" value="csv" bind:group={format} /> CSV
				</label>
				<label class:active={format === 'json'}>
					<input type="radio" name="format" value="json" bind:group={format} /> JSON
				</label>
			</fieldset>

			<div class="actions">
				<button class="select-all" onclick={toggleAll} disabled={sessions.length === 0}>
					{selected.size === sessions.length ? 'Deselect all' : 'Select all'}
				</button>
				<Button
					variant="primary"
					loading={exporting}
					disabled={selected.size === 0}
					onclick={handleExport}
				>
					{#snippet children()}Download {format.toUpperCase()}{/snippet}
				</Button>
			</div>
		</div>

		{#if sessions.length === 0}
			<Card><p class="empty">No sessions to export.</p></Card>
		{:else}
			<Card padding="0">
				<div class="session-list" role="list" aria-label="Sessions">
					{#each sessions as s (s.id)}
						<label class="session-row" role="listitem">
							<input
								type="checkbox"
								checked={selected.has(s.id)}
								onchange={() => toggle(s.id)}
								aria-label="Select session {s.id}"
							/>
							<span class="date">{formatDate(s.created_at)}</span>
							<span class="protocol">{s.protocol_id ?? '—'}</span>
							<span class="duration">{formatDuration(s.duration_s)}</span>
							<span class="evs">{s.evs_grade ?? '—'}</span>
						</label>
					{/each}
				</div>
			</Card>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.export-page {
		max-width: 800px;
		margin: 0 auto;
		padding: 2rem 1rem;
	}

	h2 {
		margin-bottom: 1.5rem;
	}

	.centre {
		display: flex;
		justify-content: center;
		padding: 4rem 0;
	}

	.empty {
		text-align: center;
		color: var(--text-muted);
		padding: 2rem;
	}

	.controls {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 1rem;
		gap: 1rem;
		flex-wrap: wrap;
	}

	.format-picker {
		display: flex;
		gap: 0.5rem;
		border: none;
		padding: 0;
		margin: 0;
	}

	.format-picker label {
		padding: 0.375rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: 0.8125rem;
		cursor: pointer;
		transition: all var(--transition-fast);
	}

	.format-picker label.active {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
		background: rgba(0, 212, 255, 0.08);
	}

	.format-picker input[type='radio'] {
		display: none;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.quick-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.75rem 0 0.5rem;
	}

	.select-all {
		background: none;
		border: none;
		color: var(--text-secondary);
		font-size: 0.8125rem;
		cursor: pointer;
		padding: 0.375rem 0;
	}

	.select-all:hover {
		color: var(--text-primary);
	}

	.select-all:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.session-list {
		max-height: 28rem;
		overflow-y: auto;
	}

	.session-row {
		display: grid;
		grid-template-columns: 1.5rem 7rem 1fr 4.5rem 3rem;
		gap: 0.75rem;
		align-items: center;
		padding: 0.625rem 1rem;
		border-bottom: 1px solid var(--border);
		font-size: 0.8125rem;
		cursor: pointer;
		transition: background var(--transition-fast);
	}

	.session-row:hover {
		background: var(--bg-card-hover);
	}

	.session-row:last-child {
		border-bottom: none;
	}

	.date {
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.protocol {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.duration {
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
	}

	.evs {
		text-align: centre;
		font-weight: 600;
	}

	@media (max-width: 480px) {
		.session-row {
			grid-template-columns: 1.5rem 5.5rem 1fr 3.5rem;
		}

		.evs {
			display: none;
		}

		.controls {
			flex-direction: column;
			align-items: stretch;
		}

		.quick-links {
			justify-content: flex-start;
		}
	}
</style>
