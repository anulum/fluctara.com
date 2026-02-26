<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import type { Session } from '$lib/types/api';
	import { sessionsApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import EVSBadge from '$lib/components/sessions/EVSBadge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let session = $state<Session | null>(null);
	let loading = $state(true);
	let error = $state('');

	onMount(async () => {
		try {
			session = await sessionsApi.get($page.params.id!);
		} catch {
			error = 'Session not found';
		}
		loading = false;
	});

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleString();
	}
</script>

<svelte:head>
	<title>Session Detail — Fluctara</title>
</svelte:head>

<div class="page">
	<a href="/app/sessions" class="back">&larr; Sessions</a>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if error}
		<p class="error-msg">{error}</p>
	{:else if session}
		<h2>Session Detail</h2>

		<div class="grid">
			<Card>
				<dl>
					<dt>Protocol</dt><dd>{session.protocol_id ?? '—'}</dd>
					<dt>Date</dt><dd>{formatDate(session.created_at)}</dd>
					<dt>Duration</dt><dd>{formatDuration(session.duration_s)}</dd>
				</dl>
			</Card>
			<Card>
				<dl>
					<dt>EVS Grade</dt>
					<dd><EVSBadge grade={session.evs_grade} score={session.evs_avg} /></dd>
					<dt>EVS Peak</dt><dd>{session.evs_peak?.toFixed(0) ?? '—'}</dd>
				</dl>
			</Card>
		</div>
	{/if}
</div>

<style>
	.page { max-width: 700px; }

	.back {
		display: inline-block;
		font-size: 0.8125rem;
		color: var(--text-secondary);
		margin-bottom: 1rem;
	}

	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 1.5rem; }

	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.5rem 1rem;
	}

	dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; }

	.center { display: flex; justify-content: center; padding: 3rem; }
	.error-msg { color: var(--accent-red); }

	@media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
</style>
