<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Participant List Component
-->
<script lang="ts">
	import type { GroupParticipant } from '$lib/stores/group.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';

	interface Props {
		participants: GroupParticipant[];
		group_avg: number;
	}

	let { participants, group_avg }: Props = $props();

	function evsVariant(score: number): 'success' | 'warning' | 'danger' | 'default' {
		if (score >= 50) return 'success';
		if (score >= 30) return 'warning';
		if (score > 0) return 'danger';
		return 'default';
	}
</script>

<div class="participant-list" role="list" aria-label="Participants">
	{#each participants as p (p.user_id)}
		<div class="participant" role="listitem">
			<span class="name">{p.display_name || p.user_id}</span>
			<Badge variant={evsVariant(p.evs_score)}>
				{#snippet children()}{p.evs_score.toFixed(0)}{/snippet}
			</Badge>
		</div>
	{/each}

	{#if participants.length > 0}
		<div class="avg">
			<span>Group average</span>
			<strong>{group_avg.toFixed(1)}</strong>
		</div>
	{/if}
</div>

<style>
	.participant-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.participant {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--border);
	}

	.participant:last-of-type {
		border-bottom: none;
	}

	.name {
		font-size: 0.875rem;
	}

	.avg {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding-top: 0.75rem;
		border-top: 2px solid var(--border);
		font-size: 0.875rem;
		color: var(--text-secondary);
	}

	.avg strong {
		color: var(--accent-cyan);
		font-variant-numeric: tabular-nums;
	}
</style>
