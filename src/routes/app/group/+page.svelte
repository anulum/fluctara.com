<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Group Session Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { WsChannel } from '$lib/api/ws';
	import { auth } from '$lib/stores/auth.svelte';
	import { groupSession } from '$lib/stores/group.svelte';
	import { communityApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import ParticipantList from '$lib/components/group/ParticipantList.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import type { WsMessage } from '$lib/types/api';

	type Tab = 'create' | 'join';
	let tab: Tab = $state('create');
	let joinCode = $state('');
	let chatText = $state('');
	let ws: WsChannel | null = $state(null);
	let activeSessions = $state<Record<string, unknown>[]>([]);
	const relatedStations = [
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/partners', label: 'Partners' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/enterprise', label: 'Enterprise' }
	];

	function userId(): string {
		return auth.user?.id ?? 'anonymous';
	}

	function displayName(): string {
		return auth.user?.display_name ?? 'Guest';
	}

	function handleMessage(msg: WsMessage) {
		const d = msg as Record<string, unknown>;

		if (msg.type === 'room_created') {
			groupSession.setRoom(d.room_id as string, true);
			groupSession.addParticipant({
				user_id: userId(),
				display_name: displayName(),
				evs_score: 0
			});
		} else if (msg.type === 'joined') {
			groupSession.setRoom(d.room_id as string, false);
			groupSession.addParticipant({
				user_id: userId(),
				display_name: displayName(),
				evs_score: 0
			});
			ws?.send({ action: 'status' });
		} else if (msg.type === 'participant_joined') {
			groupSession.addParticipant({
				user_id: d.user_id as string,
				display_name: (d.display_name as string) || (d.user_id as string),
				evs_score: 0
			});
		} else if (msg.type === 'participant_left') {
			groupSession.removeParticipant(d.user_id as string);
		} else if (msg.type === 'evs_update') {
			groupSession.updateEvs(
				d.user_id as string,
				d.evs_score as number,
				d.group_avg as number
			);
		} else if (msg.type === 'session_started') {
			groupSession.setStatus('active');
		} else if (msg.type === 'session_ended') {
			groupSession.setStatus('ended');
		} else if (msg.type === 'room_status') {
			const list = (d.participants as { user_id: string; display_name: string; evs_score: number }[]) ?? [];
			groupSession.syncParticipants(list, (d.group_avg as number) ?? 0);
			groupSession.setStatus((d.status as string) === 'active' ? 'active' : 'waiting');
		} else if (msg.type === 'chat') {
			groupSession.addChat({ user_id: d.user_id as string, text: d.text as string });
		} else if (msg.type === 'error') {
			addToast((d.msg as string) ?? 'Group session error', 'error');
		}
	}

	function createRoom() {
		ws?.send({
			action: 'create',
			user_id: userId(),
			display_name: displayName(),
			max_participants: 10
		});
	}

	function joinRoom() {
		if (!joinCode.trim()) {
			addToast('Enter a room code', 'warning');
			return;
		}
		ws?.send({
			action: 'join',
			user_id: userId(),
			display_name: displayName(),
			room_id: joinCode.trim()
		});
	}

	function startSession() {
		ws?.send({ action: 'start' });
	}

	function endSession() {
		ws?.send({ action: 'end' });
	}

	function sendChat() {
		if (!chatText.trim()) return;
		ws?.send({ action: 'chat', text: chatText.trim() });
		chatText = '';
	}

	onMount(() => {
		communityApi.activeSessions()
			.then(s => { activeSessions = s; })
			.catch(() => {});

		ws = new WsChannel('/ws/group');
		ws.onmessage(handleMessage);
		ws.connect();

		return () => {
			ws?.close();
			groupSession.reset();
		};
	});
</script>

<svelte:head><title>Group Session — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="group-page">
	<h2>Group Session</h2>
	<div class="quick-links">
		<a href="/app/community"><Button variant="secondary">Open Community</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
		{/each}
	</div>

	{#if groupSession.status === 'idle'}
		<div class="tabs" role="tablist" aria-label="Group session mode">
			<button
				class="tab"
				class:active={tab === 'create'}
				role="tab"
				aria-selected={tab === 'create'}
				onclick={() => (tab = 'create')}
			>
				Create
			</button>
			<button
				class="tab"
				class:active={tab === 'join'}
				role="tab"
				aria-selected={tab === 'join'}
				onclick={() => (tab = 'join')}
			>
				Join
			</button>
		</div>

		{#if tab === 'create'}
			<Card>
				<p>Create a new group session. Share the room code with participants.</p>
				<Button variant="primary" onclick={createRoom}>
					{#snippet children()}Create Room{/snippet}
				</Button>
			</Card>
		{:else}
			<Card>
				<div class="join-form">
					<Input label="Room code" bind:value={joinCode} placeholder="e.g. abc-123" />
					<Button variant="primary" onclick={joinRoom}>
						{#snippet children()}Join{/snippet}
					</Button>
				</div>
			</Card>
		{/if}

	{:else}
		<div class="room-header">
			<span class="room-code">Room: <code>{groupSession.room_id}</code></span>
			<span class="status-badge" class:active={groupSession.status === 'active'}>
				{groupSession.status}
			</span>
		</div>

		<div class="room-grid">
			<Card>
				<h3>Participants ({groupSession.participants.length})</h3>
				<ParticipantList
					participants={groupSession.participants}
					group_avg={groupSession.group_avg}
				/>
			</Card>

			<Card>
				<h3>Chat</h3>
				<div class="chat-log" aria-live="polite" role="log">
					{#each groupSession.chat as msg}
						<p class="chat-msg"><strong>{msg.user_id}:</strong> {msg.text}</p>
					{/each}
					{#if groupSession.chat.length === 0}
						<p class="empty">No messages yet.</p>
					{/if}
				</div>
				<form class="chat-input" onsubmit={(e) => { e.preventDefault(); sendChat(); }}>
					<Input bind:value={chatText} placeholder="Type a message" />
					<Button variant="secondary" disabled={!chatText.trim()}>
						{#snippet children()}Send{/snippet}
					</Button>
				</form>
			</Card>
		</div>

		<div class="room-controls">
			{#if groupSession.is_host && groupSession.status === 'waiting'}
				<Button variant="primary" onclick={startSession}>
					{#snippet children()}Start Session{/snippet}
				</Button>
			{/if}
			{#if groupSession.is_host && groupSession.status === 'active'}
				<Button variant="danger" onclick={endSession}>
					{#snippet children()}End Session{/snippet}
				</Button>
			{/if}
			{#if groupSession.status === 'ended'}
				<p class="ended">Session ended. Group average: <strong>{groupSession.group_avg.toFixed(1)}</strong></p>
			{/if}
		</div>
	{/if}
</div>
</TierGate>

<style>
	.group-page {
		max-width: 900px;
		margin: 0 auto;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	h2 { margin: 0; }
	h3 { margin: 0 0 0.75rem; font-size: 0.9375rem; }
	.quick-links { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }

	.tabs {
		display: flex;
		gap: 0.25rem;
		border-bottom: 1px solid var(--border);
	}

	.tab {
		background: none;
		border: none;
		padding: 0.5rem 1rem;
		font-size: 0.875rem;
		color: var(--text-secondary);
		cursor: pointer;
		border-bottom: 2px solid transparent;
		transition: all var(--transition-fast);
	}

	.tab.active {
		color: var(--accent-cyan);
		border-bottom-color: var(--accent-cyan);
	}

	.join-form {
		display: flex;
		gap: 0.75rem;
		align-items: flex-end;
	}

	.room-header {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.room-code {
		font-size: 0.875rem;
		color: var(--text-secondary);
	}

	.room-code code {
		color: var(--accent-cyan);
		font-size: 0.9375rem;
	}

	.status-badge {
		font-size: 0.6875rem;
		font-weight: 600;
		padding: 0.2rem 0.5rem;
		border-radius: var(--radius-full);
		background: var(--bg-card);
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.status-badge.active {
		background: rgba(16, 185, 129, 0.15);
		color: var(--accent-green);
	}

	.room-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}

	.chat-log {
		max-height: 200px;
		overflow-y: auto;
		margin-bottom: 0.75rem;
	}

	.chat-msg {
		font-size: 0.8125rem;
		margin: 0.25rem 0;
	}

	.chat-msg strong {
		color: var(--accent-cyan);
	}

	.chat-input {
		display: flex;
		gap: 0.5rem;
		align-items: flex-end;
	}

	.empty {
		color: var(--text-muted);
		font-size: 0.8125rem;
	}

	.room-controls {
		display: flex;
		gap: 0.75rem;
		align-items: center;
	}

	.ended {
		color: var(--text-secondary);
		font-size: 0.875rem;
	}

	.ended strong {
		color: var(--accent-cyan);
	}

	@media (max-width: 768px) {
		.room-grid {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 480px) {
		.join-form {
			flex-direction: column;
			align-items: stretch;
		}
	}

	@media (max-width: 768px) {
		.quick-links { justify-content: flex-start; }
	}
</style>
