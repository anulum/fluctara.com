<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Multiperson Session Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { multipersonApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	type MultipersonStatus = {
		status: string;
		available: boolean;
		active_rooms: number;
	};

	type Participant = {
		id: string;
		username: string;
		display_name: string;
		role: string;
		connected: boolean;
		biometrics: Record<string, number> | null;
	};

	type RoomEnvelope = {
		status: string;
		id: string;
		name: string;
		join_code: string;
		state: string;
		max_participants: number;
		sync_mode: string;
		created_at?: string;
		participants: Participant[];
		group_coherence?: Record<string, number>;
	};

	type CoherenceEnvelope = {
		collective_coherence: number;
		hrv_phase_coherence: number;
		hr_synchronization: number;
		breath_synchronization: number;
		inter_brain_coherence: number;
		participants_in_coherence: number;
		total_participants: number;
	};

	let serviceStatus = $state<MultipersonStatus | null>(null);
	let room = $state<RoomEnvelope | null>(null);
	let coherence = $state<CoherenceEnvelope | null>(null);
	let leaderId = $state('');
	let selectedParticipantId = $state('');
	let error = $state('');
	let loading = $state(true);

	let roomName = $state('Research Circle');
	let hostName = $state(auth.user?.display_name ?? 'Session Host');
	let guestName = $state('Guest Two');
	let maxParticipants = $state('8');
	let createSyncMode = $state('adaptive');
	let controlSyncMode = $state('democratic');
	let heartRate = $state('68');
	let hrv = $state('52');
	let breathRate = $state('6');
	let coherenceValue = $state('0.82');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Multiperson request failed';
	}

	async function loadStatus() {
		loading = true;
		error = '';
		try {
			serviceStatus = (await multipersonApi.status()) as MultipersonStatus;
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function refreshRoom() {
		if (!room) return;
		const [roomResult, coherenceResult] = await Promise.all([
			multipersonApi.room(room.id),
			multipersonApi.coherence(room.id)
		]);
		room = roomResult as RoomEnvelope;
		coherence = coherenceResult as CoherenceEnvelope;
		if (!selectedParticipantId && room.participants.length) {
			selectedParticipantId = room.participants[0].id;
		}
	}

	async function createRoom() {
		error = '';
		try {
			room = (await multipersonApi.createRoom({
				name: roomName,
				username: hostName,
				display_name: hostName,
				max_participants: Number(maxParticipants),
				sync_mode: createSyncMode
			})) as RoomEnvelope;
			leaderId = room.participants[0]?.id ?? '';
			selectedParticipantId = leaderId;
			controlSyncMode = room.sync_mode;
			await Promise.all([refreshRoom(), loadStatus()]);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function joinParticipant() {
		if (!room) return;
		error = '';
		try {
			room = (await multipersonApi.joinRoom(room.join_code, {
				username: guestName,
				display_name: guestName
			})) as RoomEnvelope;
			const newest = room.participants[room.participants.length - 1];
			selectedParticipantId = newest?.id ?? selectedParticipantId;
			await Promise.all([refreshRoom(), loadStatus()]);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function startSession() {
		if (!room || !leaderId) return;
		error = '';
		try {
			await multipersonApi.startSession(room.id, leaderId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function pauseSession() {
		if (!room || !leaderId) return;
		error = '';
		try {
			await multipersonApi.pauseSession(room.id, leaderId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function endSession() {
		if (!room || !leaderId) return;
		error = '';
		try {
			await multipersonApi.endSession(room.id, leaderId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function applySyncMode() {
		if (!room || !leaderId) return;
		error = '';
		try {
			await multipersonApi.setSyncMode(room.id, controlSyncMode, leaderId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function updateBiometrics() {
		if (!room || !selectedParticipantId) return;
		error = '';
		try {
			await multipersonApi.updateBiometrics(room.id, selectedParticipantId, {
				heart_rate: Number(heartRate),
				hrv: Number(hrv),
				breath_rate: Number(breathRate),
				coherence: Number(coherenceValue)
			});
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(loadStatus);
</script>

<svelte:head><title>Multiperson Session — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Multiperson Session</h2>
				<p class="lead">
					REST-driven room orchestration for the standalone multiperson contract: create rooms, add participants, switch sync mode, and observe coherence.
				</p>
			</div>
			<Button variant="secondary" onclick={loadStatus} loading={loading}>
				{#snippet children()}Refresh service{/snippet}
			</Button>
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Availability</p>
				<p class="metric">{serviceStatus?.available ? 'ready' : 'offline'}</p>
				<p class="muted">Service state: {serviceStatus?.status ?? 'loading'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Active Rooms</p>
				<p class="metric">{serviceStatus?.active_rooms ?? 0}</p>
				<p class="muted">Rooms are in-memory and reset on backend restart.</p>
			</Card>
			<Card>
				<p class="eyebrow">Participants in Coherence</p>
				<p class="metric">{coherence?.participants_in_coherence ?? 0}</p>
				<p class="muted">Computed from submitted biometrics, not a live signal engine.</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Create Room</h3>
				<form class="stack" onsubmit={(event) => {
					event.preventDefault();
					void createRoom();
				}}>
					<Input label="Room name" bind:value={roomName} placeholder="Research Circle" />
					<Input label="Host name" bind:value={hostName} placeholder="Session Host" />
					<Input label="Max participants" bind:value={maxParticipants} type="number" min="2" max="20" />
					<label class="field">
						<span class="label">Initial sync mode</span>
						<select bind:value={createSyncMode}>
							<option value="adaptive">adaptive</option>
							<option value="democratic">democratic</option>
							<option value="leader_follows">leader_follows</option>
							<option value="independent">independent</option>
						</select>
					</label>
					<Button variant="primary">
						{#snippet children()}Create room{/snippet}
					</Button>
				</form>
			</Card>

			<Card>
				<h3>Room Snapshot</h3>
				{#if room}
					<div class="snapshot">
						<div>
							<p class="eyebrow">Join code</p>
							<code>{room.join_code}</code>
						</div>
						<div>
							<p class="eyebrow">State</p>
							<p>{room.state}</p>
						</div>
						<div>
							<p class="eyebrow">Sync mode</p>
							<p>{room.sync_mode}</p>
						</div>
						<div>
							<p class="eyebrow">Participants</p>
							<p>{room.participants.length}</p>
						</div>
					</div>
				{:else}
					<p class="muted">Create a room to load the multiperson room contract.</p>
				{/if}
			</Card>
		</div>

		{#if room}
			<div class="content-grid">
				<Card>
					<h3>Participants</h3>
					<div class="stack">
						<Input label="Guest name" bind:value={guestName} placeholder="Guest Two" />
						<Button variant="secondary" onclick={joinParticipant}>
							{#snippet children()}Add participant{/snippet}
						</Button>
						<div class="participant-list">
							{#each room.participants as participant}
								<div class="participant-row">
									<span>{participant.display_name}</span>
									<span class="muted">{participant.role} · {participant.connected ? 'connected' : 'offline'}</span>
								</div>
							{/each}
						</div>
					</div>
				</Card>

				<Card>
					<h3>Session Controls</h3>
					<div class="stack">
						<div class="actions">
							{#if room.state === 'waiting'}
								<Button variant="secondary" onclick={startSession}>
									{#snippet children()}Start session{/snippet}
								</Button>
							{/if}
							{#if room.state === 'running'}
								<Button variant="ghost" onclick={pauseSession}>
									{#snippet children()}Pause session{/snippet}
								</Button>
							{/if}
							{#if room.state !== 'ended'}
								<Button variant="danger" onclick={endSession}>
									{#snippet children()}End session{/snippet}
								</Button>
							{/if}
							<Button variant="ghost" onclick={refreshRoom}>
								{#snippet children()}Refresh room{/snippet}
							</Button>
						</div>

						<label class="field">
							<span class="label">Control sync mode</span>
							<select bind:value={controlSyncMode}>
								<option value="adaptive">adaptive</option>
								<option value="democratic">democratic</option>
								<option value="leader_follows">leader_follows</option>
								<option value="independent">independent</option>
							</select>
						</label>
						<Button variant="secondary" onclick={applySyncMode}>
							{#snippet children()}Apply sync mode{/snippet}
						</Button>
					</div>
				</Card>
			</div>

			<div class="content-grid">
				<Card>
					<h3>Biometrics</h3>
					<div class="stack">
						<label class="field">
							<span class="label">Participant</span>
							<select bind:value={selectedParticipantId}>
								{#each room.participants as participant}
									<option value={participant.id}>{participant.display_name}</option>
								{/each}
							</select>
						</label>
						<div class="biometric-grid">
							<Input label="Heart rate" bind:value={heartRate} type="number" />
							<Input label="HRV" bind:value={hrv} type="number" />
							<Input label="Breath rate" bind:value={breathRate} type="number" />
							<Input label="Coherence" bind:value={coherenceValue} type="number" step="0.01" />
						</div>
						<Button variant="secondary" onclick={updateBiometrics}>
							{#snippet children()}Update biometrics{/snippet}
						</Button>
					</div>
				</Card>

				<Card>
					<h3>Coherence Snapshot</h3>
					{#if coherence}
						<div class="snapshot">
							<div>
								<p class="eyebrow">Collective</p>
								<p>{coherence.collective_coherence}</p>
							</div>
							<div>
								<p class="eyebrow">HRV phase</p>
								<p>{coherence.hrv_phase_coherence}</p>
							</div>
							<div>
								<p class="eyebrow">HR sync</p>
								<p>{coherence.hr_synchronization}</p>
							</div>
							<div>
								<p class="eyebrow">Breath sync</p>
								<p>{coherence.breath_synchronization}</p>
							</div>
						</div>
					{:else}
						<p class="muted">Submit biometrics to calculate the coherence envelope.</p>
					{/if}
				</Card>
			</div>
		{/if}
	</div>
</TierGate>

<style>
	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header,
	.actions {
		display: flex;
		gap: 1rem;
		flex-wrap: wrap;
		justify-content: space-between;
	}

	h2,
	h3,
	p {
		margin: 0;
	}

	.lead,
	.muted {
		color: var(--text-secondary);
	}

	.hero-grid,
	.content-grid,
	.snapshot,
	.biometric-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 1rem;
	}

	.stack,
	.participant-list {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	.metric {
		font-size: clamp(1.875rem, 5vw, 2.75rem);
		font-weight: 600;
	}

	.eyebrow,
	.label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	select,
	code,
	.participant-row {
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
	}

	select {
		padding: 0.5rem 0.75rem;
		color: var(--text-primary);
	}

	code,
	.participant-row {
		padding: 0.75rem;
	}

	.participant-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.error {
		color: var(--accent-red);
	}

	@media (max-width: 640px) {
		.page {
			padding-inline: 0.75rem;
		}

		.participant-row {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
