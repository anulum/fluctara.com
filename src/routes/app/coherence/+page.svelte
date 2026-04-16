<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Global Coherence
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { breathPacerApi, monitorApi, multipersonApi, sessionsApi, spaceweatherApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;
	type GlobalEvent = {
		id: string;
		name: string;
		description: string;
		protocol: string;
		icon: string;
		color: string;
		timeUTC: string;
		duration: number;
		date?: string;
		group: 'weekly' | 'special';
	};
	type RoomEnvelope = {
		id: string;
		name: string;
		join_code: string;
		state: string;
		sync_mode: string;
		max_participants: number;
		participants: { id: string; display_name: string; connected?: boolean; role?: string }[];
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

	const relatedSurfaces = [
		{ href: '/app/multiperson', label: 'Multiperson Session' },
		{ href: '/app/recovery', label: 'Error Recovery' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/community', label: 'Community' }
	] as const;

	const GLOBAL_EVENTS: GlobalEvent[] = [
		{ id: 'coherence-sunday', name: 'Global Coherence Sunday', description: 'Weekly synchronized meditation for planetary harmony', protocol: 'coherence', icon: '🌍', color: '#22c55e', timeUTC: '18:00', duration: 20, group: 'weekly' },
		{ id: 'focus-friday', name: 'Focus Friday', description: 'Collective gamma session for clarity and alignment', protocol: 'focus', icon: '🎯', color: '#3b82f6', timeUTC: '12:00', duration: 15, group: 'weekly' },
		{ id: 'spring-equinox-2026', name: 'Spring Equinox Global Meditation', description: 'Balance the light and dark with an aligned room session', protocol: 'balance', icon: '🌸', color: '#ec4899', timeUTC: '09:00', duration: 30, date: '2026-03-20', group: 'special' },
		{ id: 'summer-solstice-2026', name: 'Summer Solstice Celebration', description: 'Peak solar alignment with a shared coherence room', protocol: 'energy', icon: '☀️', color: '#f59e0b', timeUTC: '12:00', duration: 30, date: '2026-06-21', group: 'special' },
		{ id: 'earth-day-2026', name: 'Earth Day Healing', description: 'Collective healing meditation for the planet', protocol: 'earth-healing', icon: '🌏', color: '#10b981', timeUTC: '12:00', duration: 30, date: '2026-04-22', group: 'special' }
	];

	let loading = $state(true);
	let error = $state('');
	let status = $state<Entity | null>(null);
	let sessions = $state<Session[]>([]);
	let weather = $state<Entity | null>(null);
	let breathStatus = $state<Entity | null>(null);
	let monitorStatus = $state<Entity | null>(null);
	let currentRoom = $state<RoomEnvelope | null>(null);
	let coherence = $state<CoherenceEnvelope | null>(null);
	let roomId = $state('');
	let roomName = $state('Global Coherence Circle');
	let hostName = $state(auth.user?.display_name ?? 'Session Host');
	let guestName = $state(auth.user?.display_name ?? 'Participant');
	let joinCode = $state('');
	let maxParticipants = $state('8');
	let syncMode = $state('adaptive');
	let participantId = $state('');
	let heartRate = $state('68');
	let hrv = $state('52');
	let breathRate = $state('6');
	let coherenceValue = $state('0.82');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Global coherence request failed';
	}

	function userId(): string {
		return auth.user?.id ?? '';
	}

	function applyRoomEnvelope(room: RoomEnvelope) {
		currentRoom = room;
		roomId = room.id;
		participantId = room.participants[0]?.id ?? '';
	}

	async function loadContext() {
		const [statusResult, sessionsResult, weatherResult, breathResult, monitorResult] = await Promise.allSettled([
			multipersonApi.status(),
			sessionsApi.list(8),
			spaceweatherApi.current(),
			breathPacerApi.status(),
			monitorApi.status()
		]);
		if (statusResult.status === 'fulfilled') status = statusResult.value as Entity;
		if (sessionsResult.status === 'fulfilled') sessions = sessionsResult.value as Session[];
		if (weatherResult.status === 'fulfilled') weather = weatherResult.value as Entity;
		if (breathResult.status === 'fulfilled') breathStatus = breathResult.value as Entity;
		if (monitorResult.status === 'fulfilled') monitorStatus = monitorResult.value as Entity;
	}

	async function refreshRoom() {
		if (!roomId) {
			currentRoom = null;
			coherence = null;
			return;
		}
		const [roomResult, coherenceResult] = await Promise.allSettled([
			multipersonApi.room(roomId),
			multipersonApi.coherence(roomId)
		]);
		if (roomResult.status === 'fulfilled') applyRoomEnvelope(roomResult.value as RoomEnvelope);
		if (coherenceResult.status === 'fulfilled') coherence = coherenceResult.value as CoherenceEnvelope;
	}

	async function loadPage() {
		loading = true;
		error = '';
		try {
			await loadContext();
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function createRoom() {
		if (!userId()) {
			error = 'Sign in to create a coherence room';
			return;
		}
		error = '';
		try {
			const room = (await multipersonApi.createRoom({
				name: roomName,
				username: hostName,
				display_name: hostName,
				max_participants: Number(maxParticipants),
				sync_mode: syncMode
			})) as RoomEnvelope;
			applyRoomEnvelope(room);
			await refreshRoom();
			addToast('Coherence room created', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function joinRoom() {
		if (!joinCode.trim()) {
			error = 'Enter a join code to join a coherence room';
			return;
		}
		error = '';
		try {
			const room = (await multipersonApi.joinRoom(joinCode.trim(), {
				username: guestName,
				display_name: guestName
			})) as RoomEnvelope;
			applyRoomEnvelope(room);
			await refreshRoom();
			addToast('Joined coherence room', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function loadRoomById() {
		if (!roomId.trim()) return;
		error = '';
		try {
			await refreshRoom();
			addToast('Room snapshot loaded', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function startSession() {
		if (!currentRoom || !participantId) return;
		error = '';
		try {
			await multipersonApi.startSession(currentRoom.id, participantId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function pauseSession() {
		if (!currentRoom || !participantId) return;
		error = '';
		try {
			await multipersonApi.pauseSession(currentRoom.id, participantId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function endSession() {
		if (!currentRoom || !participantId) return;
		error = '';
		try {
			await multipersonApi.endSession(currentRoom.id, participantId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function applySyncMode() {
		if (!currentRoom || !participantId) return;
		error = '';
		try {
			await multipersonApi.setSyncMode(currentRoom.id, syncMode, participantId);
			await refreshRoom();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function updateBiometrics() {
		if (!currentRoom || !participantId) return;
		error = '';
		try {
			await multipersonApi.updateBiometrics(currentRoom.id, participantId, {
				heart_rate: Number(heartRate),
				hrv: Number(hrv),
				breath_rate: Number(breathRate),
				coherence: Number(coherenceValue)
			});
			await refreshRoom();
			addToast('Coherence biometrics updated', 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function launchEvent(event: GlobalEvent) {
		error = '';
		roomName = event.name;
		syncMode = event.protocol === 'focus' ? 'leader_follows' : 'adaptive';
		try {
			const room = (await multipersonApi.createRoom({
				name: event.name,
				username: hostName,
				display_name: hostName,
				max_participants: Number(maxParticipants),
				sync_mode: syncMode
			})) as RoomEnvelope;
			applyRoomEnvelope(room);
			await refreshRoom();
			addToast(`Launched ${event.name}`, 'success');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(() => {
		void loadPage();
		const interval = setInterval(() => {
			void loadContext();
			void refreshRoom();
		}, 60000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Global Coherence — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone global coherence</p>
			<h1>Global Coherence</h1>
			<p class="lede">Scheduled coherence events, multiperson room orchestration, and live room coherence now live inside Fluctara.</p>
			<div class="quick-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={status?.available ? 'success' : 'warning'}>{status?.status ?? 'loading'}</Badge>
			<Badge variant={monitorStatus ? 'success' : 'default'}>Monitor {monitorStatus ? 'online' : 'offline'}</Badge>
			<Badge variant={breathStatus ? 'success' : 'default'}>Breath {breathStatus ? 'ready' : 'idle'}</Badge>
			<Button variant="primary" onclick={loadPage} loading={loading}>
				{#snippet children()}Refresh context{/snippet}
			</Button>
		</div>
	</section>

	{#if error}
		<Card><p class="error">{error}</p></Card>
	{/if}

	<section class="stats">
		<Card hover={true}><div class="stat"><p class="eyebrow">Active rooms</p><strong>{status?.active_rooms ?? 0}</strong><span>Rooms registered in the multiperson backend.</span></div></Card>
		<Card hover={true}><div class="stat"><p class="eyebrow">Recent sessions</p><strong>{sessions.length}</strong><span>Recent workspace sessions used for the event context.</span></div></Card>
		<Card hover={true}><div class="stat"><p class="eyebrow">Weather context</p><strong>{weather ? 'Loaded' : 'Unavailable'}</strong><span>Space-weather context that influences coherence work.</span></div></Card>
		<Card hover={true}><div class="stat"><p class="eyebrow">Room coherence</p><strong>{coherence ? Math.round(coherence.collective_coherence * 100) / 100 : '—'}</strong><span>{coherence ? `${coherence.participants_in_coherence}/${coherence.total_participants} participants in coherence` : 'Load a room to see the coherence envelope.'}</span></div></Card>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Global events</p>
				<h2>Scheduled coherence sessions</h2>
			</div>
			<p class="section-copy">These are the standalone-style global events rendered as first-class Fluctara launchers.</p>
		</div>
		<div class="event-grid">
			{#each GLOBAL_EVENTS as event}
				<Card hover={true}>
					<div class="event-card">
						<div class="event-top">
							<div>
								<p class="event-icon" style={`color:${event.color}`}>{event.icon}</p>
								<h3>{event.name}</h3>
								<p class="muted">{event.description}</p>
							</div>
							<Badge variant="info">{event.group}</Badge>
						</div>
						<div class="event-meta">
							<span>{event.date ?? 'Weekly'}</span>
							<span>{event.timeUTC} UTC</span>
							<span>{event.duration} min</span>
							<span>{event.protocol}</span>
						</div>
						<div class="event-actions">
							<Button variant="secondary" size="sm" onclick={() => void launchEvent(event)}>Launch room</Button>
							<a href="/app/multiperson"><Button variant="ghost" size="sm">Open multiperson</Button></a>
						</div>
					</div>
				</Card>
			{/each}
		</div>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Room orchestration</p>
				<h2>Coherence room control</h2>
			</div>
			<p class="section-copy">Create, join, and control rooms using the same multiperson contract as the shared workspace.</p>
		</div>
		<div class="form-grid">
			<Card>
				<form class="stack" onsubmit={(event) => { event.preventDefault(); void createRoom(); }}>
					<Input label="Room name" bind:value={roomName} />
					<Input label="Host name" bind:value={hostName} />
					<Input label="Max participants" bind:value={maxParticipants} type="number" min="2" max="20" />
					<label class="field">
						<span class="label">Sync mode</span>
						<select bind:value={syncMode}>
							<option value="adaptive">adaptive</option>
							<option value="democratic">democratic</option>
							<option value="leader_follows">leader_follows</option>
							<option value="independent">independent</option>
						</select>
					</label>
					<Button variant="primary">Create room</Button>
				</form>
			</Card>
			<Card>
				<form class="stack" onsubmit={(event) => { event.preventDefault(); void joinRoom(); }}>
					<Input label="Join code" bind:value={joinCode} />
					<Input label="Guest name" bind:value={guestName} />
					<Button variant="secondary">Join existing room</Button>
				</form>
			</Card>
			<Card>
				<form class="stack" onsubmit={(event) => { event.preventDefault(); void loadRoomById(); }}>
					<Input label="Room ID" bind:value={roomId} />
					<Button variant="ghost">Load room snapshot</Button>
				</form>
			</Card>
		</div>
	</section>

	{#if currentRoom}
		<section class="block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Live room</p>
					<h2>{currentRoom.name}</h2>
				</div>
				<div class="room-actions">
					<Button variant="secondary" onclick={startSession}>Start</Button>
					<Button variant="ghost" onclick={pauseSession}>Pause</Button>
					<Button variant="danger" onclick={endSession}>End</Button>
					<Button variant="ghost" onclick={applySyncMode}>Apply sync mode</Button>
				</div>
			</div>
			<div class="room-grid">
				<Card><div class="metric-card"><p class="eyebrow">Join code</p><strong>{currentRoom.join_code}</strong><span>Share this code to join the room.</span></div></Card>
				<Card><div class="metric-card"><p class="eyebrow">State</p><strong>{currentRoom.state}</strong><span>Room lifecycle status.</span></div></Card>
				<Card><div class="metric-card"><p class="eyebrow">Sync mode</p><strong>{currentRoom.sync_mode}</strong><span>Current coherence synchronisation mode.</span></div></Card>
				<Card><div class="metric-card"><p class="eyebrow">Participants</p><strong>{currentRoom.participants.length}</strong><span>Connected participants in the current room.</span></div></Card>
			</div>
			<div class="form-grid">
				<Card>
					<div class="stack">
						<Input label="Participant ID" bind:value={participantId} />
						<div class="mini-grid">
							<Input label="Heart rate" bind:value={heartRate} type="number" />
							<Input label="HRV" bind:value={hrv} type="number" />
							<Input label="Breath rate" bind:value={breathRate} type="number" />
							<Input label="Coherence" bind:value={coherenceValue} type="number" step="0.01" />
						</div>
						<Button variant="secondary" onclick={updateBiometrics}>Update biometrics</Button>
					</div>
				</Card>
				<Card>
					<div class="stack">
						<h3>Participant roster</h3>
						{#each currentRoom.participants as participant}
							<div class="participant-row">
								<span>{participant.display_name}</span>
								<span class="muted">{participant.role ?? 'member'} · {participant.connected ? 'connected' : 'offline'}</span>
							</div>
						{/each}
					</div>
				</Card>
				<Card>
					<div class="stack">
						<h3>Coherence envelope</h3>
						{#if coherence}
							<div class="mini-grid">
								<div><p class="eyebrow">Collective</p><strong>{coherence.collective_coherence}</strong></div>
								<div><p class="eyebrow">HRV phase</p><strong>{coherence.hrv_phase_coherence}</strong></div>
								<div><p class="eyebrow">HR sync</p><strong>{coherence.hr_synchronization}</strong></div>
								<div><p class="eyebrow">Breath sync</p><strong>{coherence.breath_synchronization}</strong></div>
							</div>
						{:else}
							<p class="muted">Submit biometrics or load a room to calculate the coherence envelope.</p>
						{/if}
					</div>
				</Card>
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1120px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; }
	h3 { margin-bottom: 0.25rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.quick-links, .hero-actions, .event-actions, .room-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.stats, .event-grid, .form-grid, .room-grid, .mini-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.event-card, .stat, .metric-card { padding: 1rem; }
	.event-top { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-start; }
	.event-icon { font-size: 1.5rem; margin-bottom: 0.25rem; }
	.event-meta { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; font-size: 0.82rem; color: var(--text-secondary); margin: 0.75rem 0; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.section-head { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-end; flex-wrap: wrap; }
	.section-copy { color: var(--text-secondary); max-width: 40rem; }
	.stack { display: flex; flex-direction: column; gap: 0.875rem; }
	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	select { padding: 0.5rem 0.75rem; color: var(--text-primary); border: 1px solid var(--border); border-radius: var(--radius-md); background: rgba(255, 255, 255, 0.02); }
	.participant-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; border: 1px solid var(--border); border-radius: var(--radius-md); padding: 0.75rem; }
	.error { color: var(--accent-red); }
	.metric-card strong, .stat strong { display: block; font-size: 1.2rem; margin: 0.2rem 0; }
	@media (max-width: 768px) {
		.hero, .section-head, .event-top, .participant-row { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
		.row span:last-child { text-align: left; }
	}
</style>
