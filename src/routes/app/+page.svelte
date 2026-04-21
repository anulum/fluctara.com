<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Operator Workspace
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi, analyticsApi, intelligenceApi } from '$lib/api/endpoints';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { operationalFamilyLinks } from '$lib/ccw/core/navigation/families';
	import RecentSessions from '$lib/components/dashboard/RecentSessions.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let metrics = $state<Record<string, unknown> | null>(null);
	let recommendations = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	const coreStations = [
		{ href: '/app/player', label: 'Session Runtime', note: 'Launch live entrainment control' },
		{ href: '/app/audio', label: 'Audio Lab', note: 'Generate binaural, chaotic, and generative audio' },
		{ href: '/app/protocols', label: 'Protocol Library', note: 'Select and stage protocol families' },
		{ href: '/app/workflows', label: 'Workflows', note: 'Browse guided session templates and recommendations' },
		{ href: '/app/favorites', label: 'Favorites', note: 'Save and relaunch your most-used protocols' },
		{ href: '/app/devices', label: 'Device Matrix', note: 'Attach hardware and signal sources' },
		{ href: '/app/enterprise', label: 'Enterprise', note: 'Review provider and partner operations' },
		{ href: '/app/partners', label: 'Partners Hub', note: 'Manage partner access and webhooks' },
		{ href: '/app/research', label: 'Research Ops', note: 'Jump into study coordination flows' },
		{ href: '/app/studies', label: 'Studies', note: 'Manage research studies and templates' },
		{ href: '/app/brain-health', label: 'Brain Health', note: 'Review EVS trends, consistency, and fingerprinting' },
		{ href: '/app/messages', label: 'Collective Channel', note: 'Coordinate multi-user messaging' },
		{ href: '/app/voice-commands', label: 'Voice Commands', note: 'Submit and inspect command orchestration' },
		{ href: '/app/xr', label: 'Immersive Runtime', note: 'Open XR and immersive specialist tools' },
		{ href: '/app/hardware', label: 'Hardware Matrix', note: 'Inspect device connections and alerts' }
	] as const;

	const specialistSurfaces = [
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/voice', label: 'Voice AI' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		{ href: '/app/reporting', label: 'Reports' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/chakra-system', label: 'Chakra System' },
		{ href: '/app/biofeedback', label: 'Biofeedback' },
		{ href: '/app/biometrics', label: 'Biometric Dashboard' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
		{ href: '/app/clinical', label: 'Clinical' },
		{ href: '/app/developer', label: 'Developer Portal' },
		{ href: '/app/gamification', label: 'Gamification' },
		{ href: '/app/alerts', label: 'Alerts' },
		{ href: '/app/calibration', label: 'Calibration' },
		{ href: '/app/closedloop-dashboard', label: 'Closed-Loop' },
		{ href: '/app/cgm', label: 'Glucose' },
		{ href: '/app/cgp', label: 'Cosmogram' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/education', label: 'Education' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/federated', label: 'Federated' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/av-studio', label: 'AV Studio' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/marketplace-browse', label: 'Marketplace' },
		{ href: '/app/group', label: 'Group Session' },
		{ href: '/app/research-collab', label: 'Research Collaboration' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/coherence', label: 'Global Coherence' },
		{ href: '/app/recovery', label: 'Error Recovery' },
		{ href: '/app/sync', label: 'Sync Center' },
		{ href: '/app/notifications', label: 'Notification Center' },
		{ href: '/app/cloud', label: 'Cloud & Clinical Suite' },
		{ href: '/app/ai-gen', label: 'AI Generator' },
		{ href: '/app/natural-language', label: 'Natural Language' },
		{ href: '/app/xr', label: 'WebXR' },
		{ href: '/app/vibrana', label: 'VIBRANA' },
		{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/ssgf', label: 'SSGF' },
		{ href: '/app/personalization', label: 'Personalisation' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/tenant', label: 'Tenant Console' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/onboarding', label: 'Onboarding' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/brain-health', label: 'Brain Health' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/profile-transfer', label: 'Profile Transfer' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/privacy', label: 'Privacy' },
		{ href: '/app/marketplace-browse', label: 'Marketplace' },
		{ href: '/app/presets', label: 'Presets' },
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/multiperson', label: 'Multiperson Session' },
		{ href: '/app/somatic', label: 'Somatic' }
	] as const;

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }

		await Promise.allSettled([
			sessionsApi.list(12).then(s => { sessions = s; }).catch(() => {}),
			analyticsApi.metrics(userId, 'week').then(m => { metrics = m; }).catch(() => {}),
			intelligenceApi.recommend().then(r => {
				const data = r as unknown as Record<string, unknown>;
				recommendations = (data.recommendations ?? []) as Record<string, unknown>[];
			}).catch(() => {}),
			devicesRuntime.bootstrap().catch(() => {}),
		]);
		loading = false;
	});

	let totalSessions = $derived((metrics as Record<string, number>)?.sessions_completed ?? sessions.length);
	let totalMinutes = $derived.by(() => {
		const val = (metrics as Record<string, number>)?.total_duration_min;
		if (val != null) return Math.round(val);
		return Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60);
	});
	let tierLabel = $derived(tier.current.charAt(0).toUpperCase() + tier.current.slice(1));
	let activeRuntime = $derived(sessionRuntime.statusLabel);
	let recommendationSummary = $derived(recommendations[0]?.protocol_id ?? recommendations[0]?.title ?? 'Awaiting session data');
</script>

<svelte:head>
	<title>Workspace — Fluctara</title>
</svelte:head>

<div class="workspace-page" data-test="ccw-workspace-home">
	<section class="hero">
		<div class="hero-copy">
			<p class="eyebrow">Operator Surface</p>
			<h1>Operator Workspace</h1>
			<p class="lede">
				Run the entrainment core, open dedicated specialist pages, and coordinate device,
				collaboration, research, and immersive runtimes from a single workspace.
			</p>
		</div>
		<div class="hero-actions">
			<Badge variant={tier.current === 'free' ? 'default' : 'success'}>{tierLabel}</Badge>
			{#if devicesRuntime.connectedDevices.length > 0}
				<Badge variant="success">{devicesRuntime.connectedDevices.length} device{devicesRuntime.connectedDevices.length > 1 ? 's' : ''}</Badge>
			{/if}
			<a href="/app/player"><Button variant="primary">Enter Session Runtime</Button></a>
			<a href="/app/protocols"><Button variant="secondary">Open Protocol Library</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="runtime-grid" aria-label="Workspace runtime state">
			<Card hover={true}>
				<div class="runtime-card">
					<p class="eyebrow">Live runtime</p>
					<h2>{activeRuntime}</h2>
					<p>Current entrainment runtime state for the operator surface.</p>
				</div>
			</Card>
			<Card hover={true}>
				<div class="runtime-card">
					<p class="eyebrow">Session history</p>
					<h2>{totalSessions}</h2>
					<p>{totalMinutes} total minutes executed in this workspace.</p>
				</div>
			</Card>
			<Card hover={true}>
				<div class="runtime-card">
					<p class="eyebrow">Device matrix</p>
					<h2>{devicesRuntime.connectedDevices.length}</h2>
					<p>{devicesRuntime.connectedDevices.length > 0 ? 'Attached signal streams ready for routing.' : 'No live device streams attached yet.'}</p>
				</div>
			</Card>
			<Card hover={true}>
				<div class="runtime-card">
					<p class="eyebrow">Intelligence queue</p>
					<h2>{recommendations.length}</h2>
					<p>{recommendationSummary}</p>
				</div>
			</Card>
		</section>

		<section class="section-block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Operator stations</p>
					<h2>Core Workspace Stations</h2>
				</div>
				<p class="section-copy">These are the primary operator launches replacing the old dashboard-card landing.</p>
			</div>
			<div class="station-grid">
				{#each coreStations as station}
					<a href={station.href} class="station-card">
						<strong>{station.label}</strong>
						<span>{station.note}</span>
					</a>
				{/each}
			</div>
		</section>

		<section class="section-block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Operational control</p>
					<h2>Alert and resilience surfaces</h2>
				</div>
				<p class="section-copy">These routes are the live operational envelope for monitor, alerts, recovery, and environmental tracking.</p>
			</div>
			<div class="surface-grid">
				{#each operationalFamilyLinks as surface}
					<a href={surface.href} class="surface-card">{surface.label}</a>
				{/each}
			</div>
		</section>

		<section class="section-block">
			<div class="section-head">
				<div>
					<p class="eyebrow">Dedicated pages</p>
					<h2>Specialist Surfaces</h2>
				</div>
				<p class="section-copy">These remain first-class surfaces instead of being collapsed into generic dashboard panels.</p>
			</div>
			<div class="surface-grid">
				{#each specialistSurfaces as surface}
					<a href={surface.href} class="surface-card">{surface.label}</a>
				{/each}
			</div>
		</section>

		<div class="lower-grid">
			<RecentSessions {sessions} />

			<Card>
				<div class="insight-panel">
					<p class="eyebrow">Adaptive suggestions</p>
					<h2>Intelligence Queue</h2>
					{#if recommendations.length > 0}
						{#each recommendations.slice(0, 3) as rec}
							<div class="insight-card">
								<strong>{rec.protocol_id ?? rec.title ?? 'Recommendation'}</strong>
								<p>{rec.reason ?? rec.description ?? ''}</p>
							</div>
						{/each}
					{:else}
						<p class="muted">Complete live sessions to populate adaptive recommendations.</p>
					{/if}
				</div>
			</Card>
		</div>
	{/if}
</div>

<style>
	.workspace-page {
		display: flex;
		flex-direction: column;
		gap: 1.35rem;
		max-width: 1120px;
	}

	.hero {
		padding: 1.5rem;
		border-radius: 1.4rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background:
			radial-gradient(circle at top right, rgba(0, 212, 255, 0.12), transparent 32%),
			linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}

	.hero-copy {
		max-width: 44rem;
	}

	.eyebrow {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	h1 {
		font-size: clamp(2rem, 4vw, 2.8rem);
		line-height: 1.05;
		margin-top: 0.35rem;
	}

	h2 {
		font-size: 1.15rem;
	}

	.lede,
	.section-copy,
	.runtime-card p,
	.insight-card p,
	.muted {
		color: var(--text-muted);
		line-height: 1.5;
	}

	.hero-actions {
		display: flex;
		align-items: flex-start;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.6rem;
	}

	.runtime-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 1rem;
	}

	.runtime-card {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.section-block {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.section-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: end;
	}

	.section-copy {
		max-width: 26rem;
		font-size: 0.9rem;
	}

	.station-grid,
	.surface-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.9rem;
	}

	.station-card,
	.surface-card {
		padding: 1rem;
		border-radius: var(--radius-lg);
		border: 1px solid var(--border);
		background: rgba(20, 26, 46, 0.72);
		color: var(--text-primary);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.station-card:hover,
	.surface-card:hover {
		text-decoration: none;
		border-color: rgba(0, 212, 255, 0.32);
		transform: translateY(-1px);
	}

	.station-card span {
		color: var(--text-muted);
		font-size: 0.82rem;
		line-height: 1.45;
	}

	.surface-card {
		justify-content: center;
		min-height: 5.4rem;
	}

	.lower-grid {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(18rem, 1fr);
		gap: 1rem;
	}

	.insight-panel {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.insight-card {
		padding: 0.8rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: rgba(15, 20, 36, 0.72);
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 3rem;
	}

	@media (max-width: 1100px) {
		.runtime-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.station-grid,
		.surface-grid,
		.lower-grid {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 820px) {
		.hero,
		.section-head {
			flex-direction: column;
			align-items: flex-start;
		}

		.station-grid,
		.surface-grid,
		.runtime-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
