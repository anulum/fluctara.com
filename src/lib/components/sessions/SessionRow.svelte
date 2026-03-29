<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Row Component
-->
<script lang="ts">
	import type { Session } from '$lib/types/api';
	import EVSBadge from './EVSBadge.svelte';

	interface Props {
		session: Session;
	}

	let { session }: Props = $props();

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	}
</script>

<a href="/app/sessions/{session.id}" class="row">
	<span class="date">{formatDate(session.created_at)}</span>
	<span class="proto">{session.protocol_id ?? 'Unknown'}</span>
	<span class="dur">{formatDuration(session.duration_s)}</span>
	<EVSBadge grade={session.evs_grade} score={session.evs_avg} />
</a>

<style>
	.row {
		display: grid;
		grid-template-columns: 160px 1fr 80px 80px;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
		border-radius: var(--radius-md);
		color: var(--text-primary);
		transition: background var(--transition-fast);
		min-height: 44px;
		min-width: 420px;
	}

	.row:hover {
		background: var(--bg-card-hover);
		text-decoration: none;
	}

	.date { font-size: 0.8125rem; color: var(--text-secondary); }
	.proto { font-size: 0.875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.dur { font-size: 0.8125rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }

	@media (max-width: 480px) {
		.row {
			grid-template-columns: 100px 1fr 60px 60px;
			gap: 0.5rem;
			min-width: 320px;
		}
	}
</style>
