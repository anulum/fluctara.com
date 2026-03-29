<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Table Component
-->
<script lang="ts">
	import type { Session } from '$lib/types/api';
	import SessionRow from './SessionRow.svelte';

	interface Props {
		sessions: Session[];
	}

	let { sessions }: Props = $props();
</script>

<div class="table">
	<div class="header">
		<span>Date</span>
		<span>Protocol</span>
		<span>Duration</span>
		<span>EVS</span>
	</div>
	{#if sessions.length === 0}
		<p class="empty">No sessions found.</p>
	{:else}
		{#each sessions as s (s.id)}
			<SessionRow session={s} />
		{/each}
	{/if}
</div>

<style>
	.table {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
	}

	.header {
		display: grid;
		grid-template-columns: 160px 1fr 80px 80px;
		gap: 1rem;
		padding: 0.625rem 1rem;
		font-size: 0.75rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		border-bottom: 1px solid var(--border);
		min-width: 420px;
	}

	.empty {
		padding: 2rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	@media (max-width: 480px) {
		.header {
			grid-template-columns: 100px 1fr 60px 60px;
			gap: 0.5rem;
			min-width: 320px;
		}
	}
</style>
