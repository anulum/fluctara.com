<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — WebXR Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { webxrApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let environments = $state<Record<string, unknown>[]>([]);
	let visualisations = $state<Record<string, unknown>[]>([]);
	let sessions = $state<Record<string, unknown>[]>([]);
	let rooms = $state<Record<string, unknown>[]>([]);
	let xrNodes = $state<any[]>([]);
	let loading = $state(true);
	const relatedStations = [
		{ href: '/app/vibrana', label: 'VIBRANA' },
		{ href: '/app/cgp', label: 'Cosmogram' },
		{ href: '/app/cosmic', label: 'Cosmic' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/multiperson', label: 'Multiperson' },
		{ href: '/app/federated', label: 'Federated' }
	];

	onMount(async () => {
		await Promise.allSettled([
			webxrApi.environments().then(e => { environments = e; }),
			webxrApi.visualisations().then(v => { visualisations = v; }),
			webxrApi.sessions().then(s => { sessions = s; }),
			webxrApi.rooms().then(r => { rooms = r; }),
			webxrApi.mapping(2.0, 'metatron').then(res => { xrNodes = res.nodes; })
		]);
		loading = false;
	});

	async function startXrSession(envId: string) {
		try {
			await webxrApi.createSession({ environment_id: envId });
			addToast('XR session created', 'success');
			sessions = await webxrApi.sessions();
		} catch {
			addToast('Failed to create session', 'error');
		}
	}

	async function joinRoom(roomId: string) {
		try {
			await webxrApi.joinRoom(roomId);
			addToast('Joined room', 'success');
		} catch {
			addToast('Failed to join', 'error');
		}
	}
</script>

<svelte:head><title>WebXR — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>WebXR</h2>
	<p class="subtitle">Immersive VR entrainment environments with spatial audio</p>
	<div class="top-actions">
		<a href="/app/vibrana"><Button variant="secondary" size="sm">VIBRANA</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
		<a href="/app/ssgf"><Button variant="ghost" size="sm">SSGF</Button></a>
		<a href="/app/immersive"><Button variant="ghost" size="sm">Immersive</Button></a>
		<a href="/app/developer"><Button variant="ghost" size="sm">Developer</Button></a>
		<a href="/app/docs"><Button variant="ghost" size="sm">Docs</Button></a>
		<a href="/app/gamification"><Button variant="ghost" size="sm">Gamification</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section>
			<h3>Environments</h3>
			<div class="env-grid">
				{#each environments as env}
					<Card hover>
						<div class="env-card">
							<div class="env-preview"></div>
							<strong>{env.name ?? env.env_id ?? 'Environment'}</strong>
							<p class="meta">{env.description ?? 'Spatial audio + biometric feedback'}</p>
							<Button variant="primary" size="sm"
								onclick={() => startXrSession(String(env.env_id ?? env.id))}>
								Launch
							</Button>
						</div>
					</Card>
				{/each}
				{#if environments.length === 0}
					<Card><div class="empty">No environments available.</div></Card>
				{/if}
			</div>
		</section>

		{#if rooms.length > 0}
			<section>
				<h3>Active Rooms</h3>
				<div class="room-grid">
					{#each rooms as room}
						<Card hover>
							<div class="room-card">
								<strong>{room.room_id ?? 'Room'}</strong>
								<Badge variant="success">{room.participant_count ?? 0} users</Badge>
								<Button variant="secondary" size="sm"
									onclick={() => joinRoom(String(room.room_id))}>
									Join
								</Button>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		{#if sessions.length > 0}
			<section>
				<h3>Recent Sessions</h3>
				{#each sessions.slice(0, 5) as s}
					<Card>
						<div class="session-row">
							<span>{s.environment_id ?? '—'}</span>
							<span class="val">{s.duration_s ? `${Math.round(Number(s.duration_s) / 60)} min` : '—'}</span>
							<Badge>{s.status ?? 'active'}</Badge>
						</div>
					</Card>
				{/each}
			</section>
		{/if}

		{#if visualisations.length > 0}
			<section>
				<h3>Visualisations</h3>
				<div class="vis-grid">
					{#each visualisations as vis}
						<Card>
							<div class="vis-card">
								<strong>{vis.name ?? vis.id}</strong>
								<p class="meta">{vis.description ?? ''}</p>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<Card>
			<div class="xr-info">
				<h3>Requirements</h3>
				<ul>
					<li>WebXR-compatible browser (Chrome, Edge)</li>
					<li>VR headset (Quest, Vive, Index) or passthrough AR</li>
					<li>Connected EEG device for real-time biofeedback</li>
				</ul>
			</div>
		</Card>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.env-grid, .room-grid, .vis-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; }
	.env-card, .room-card, .vis-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.env-preview { height: 80px; background: linear-gradient(135deg, var(--bg-secondary), var(--bg-card)); border-radius: var(--radius-md); }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.session-row { padding: 0.75rem; display: flex; justify-content: space-between; align-items: center; }
	.val { font-weight: 600; font-family: monospace; }
	.xr-info { padding: 1.25rem; }
	.xr-info ul { padding-left: 1.25rem; font-size: 0.875rem; color: var(--text-secondary); }
	.xr-info li { margin-bottom: 0.375rem; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
        .node-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.75rem; }
        .node-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
        .node-header { display: flex; justify-content: space-between; align-items: center; }
        .node-id { font-size: 0.75rem; font-weight: 700; color: var(--accent-cyan); text-transform: uppercase; }
        .node-coords { display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; font-family: monospace; font-size: 0.6875rem; color: var(--text-muted); }

</style>
