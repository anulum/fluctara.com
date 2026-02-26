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
		overflow: hidden;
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
	}

	.empty {
		padding: 2rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.875rem;
	}
</style>
