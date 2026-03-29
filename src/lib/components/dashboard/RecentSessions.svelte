<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Recent Sessions Component
-->
<script lang="ts">
	import type { Session } from '$lib/types/api';
	import Badge from '$lib/components/ui/Badge.svelte';

	interface Props {
		sessions: Session[];
	}

	let { sessions }: Props = $props();

	function gradeVariant(grade: string | null) {
		if (!grade) return 'default' as const;
		if (grade === 'A') return 'success' as const;
		if (grade === 'B') return 'info' as const;
		if (grade === 'C') return 'warning' as const;
		return 'danger' as const;
	}

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}
</script>

<div class="recent">
	<h3>Recent Sessions</h3>
	{#if sessions.length === 0}
		<p class="empty">No sessions yet. Start your first one.</p>
	{:else}
		<div class="list">
			{#each sessions as s}
				<a href="/app/sessions/{s.id}" class="row">
					<span class="proto">{s.protocol_id ?? 'Unknown'}</span>
					<span class="dur">{formatDuration(s.duration_s)}</span>
					<Badge variant={gradeVariant(s.evs_grade)}>
						{s.evs_grade ?? '—'}
					</Badge>
				</a>
			{/each}
		</div>
	{/if}
</div>

<style>
	.recent {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 1.25rem;
	}

	h3 {
		font-size: 0.9375rem;
		font-weight: 600;
		margin-bottom: 1rem;
	}

	.empty {
		font-size: 0.875rem;
		color: var(--text-muted);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.625rem 0.75rem;
		border-radius: var(--radius-md);
		transition: background var(--transition-fast);
		color: var(--text-primary);
	}

	.row:hover {
		background: var(--bg-card-hover);
		text-decoration: none;
	}

	.proto { flex: 1; font-size: 0.875rem; }
	.dur { font-size: 0.8125rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
</style>
