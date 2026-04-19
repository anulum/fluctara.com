<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Body Atlas Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { audioApi } from '$lib/api/endpoints';
	import { atlasApi } from '$lib/api/endpoints';
	import { audioController } from '$lib/audio/controller';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Button from '$lib/components/ui/Button.svelte';

	let chakras = $state<Record<string, unknown>[]>([]);
	let meridians = $state<Record<string, unknown>[]>([]);
	let acupoints = $state<Record<string, unknown>[]>([]);
	let selectedChakra = $state<Record<string, unknown> | null>(null);
	let selectedPoint = $state<Record<string, unknown> | null>(null);
	let clinicalTab = $state<'overview' | 'needling' | 'scpn' | 'audio'>('overview');
	let loadingAudio = $state(false);
	let loading = $state(true);
	const relatedStations = [
		{ href: '/app/cgp', label: 'Cosmogram' },
		{ href: '/app/cosmic', label: 'Cosmic' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/player', label: 'Player' },
		{ href: '/app/av-studio', label: 'AV Studio' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/vibrana', label: 'VIBRANA' },
		{ href: '/app/xr', label: 'WebXR' }
	] as const;

	onMount(async () => {
		await Promise.allSettled([
			atlasApi.chakras().then(c => { chakras = c; }),
			atlasApi.meridians().then(m => { meridians = m; }),
			atlasApi.acupoints().then(a => { acupoints = a; })
		]);
		const hash = window.location.hash.replace('#', '');
		if (hash === 'needling' || hash === 'scpn' || hash === 'audio' || hash === 'overview') {
			clinicalTab = hash;
		}
		loading = false;
	});

	async function selectChakra(id: string) {
		try {
			selectedChakra = await atlasApi.chakra(id);
		} catch { addToast('Failed to load chakra', 'error'); }
	}

	async function loadMeridianPoints(abbr: string) {
		try {
			acupoints = await atlasApi.acupoints(abbr);
			selectedPoint = acupoints[0] ?? null;
			clinicalTab = 'needling';
			window.location.hash = 'needling';
		} catch { addToast('Failed to load points', 'error'); }
	}

	function selectPoint(point: Record<string, unknown>) {
		selectedPoint = point;
		clinicalTab = 'needling';
		window.location.hash = 'needling';
	}

	function setClinicalTab(tab: 'overview' | 'needling' | 'scpn' | 'audio') {
		clinicalTab = tab;
		window.location.hash = tab;
	}

	function asText(record: Record<string, unknown> | null, key: string, fallback = ''): string {
		const value = record?.[key];
		return value == null ? fallback : String(value);
	}

	function asList(record: Record<string, unknown> | null, key: string): string[] {
		const value = record?.[key];
		if (Array.isArray(value)) return value.map((entry) => String(entry));
		return [];
	}

	let selectedNeedling = $derived.by(() => (selectedPoint?.needling ?? {}) as Record<string, unknown>);
	let selectedContraindications = $derived.by(() => (selectedPoint?.contraindications ?? {}) as Record<string, unknown>);
	let selectedAudio = $derived.by(() => (selectedPoint?.audio_frequencies ?? selectedPoint?.audio ?? {}) as Record<string, unknown>);
	let selectedCarrier = $derived.by(() => Number(selectedAudio.carrier_hz ?? selectedPoint?.carrier_hz ?? 528));
	let selectedBeat = $derived.by(() => Number(selectedAudio.beat_hz ?? selectedPoint?.beat_hz ?? 8));
	let selectedAudioDuration = $derived.by(() => Number(selectedAudio.duration_s ?? selectedPoint?.duration_s ?? 12));

	async function playPointFrequency() {
		const point = selectedPoint;
		if (!point) return;
		loadingAudio = true;
		try {
			const carrier = Number(point.carrier_hz ?? selectedAudio.carrier_hz ?? 528);
			const beat = Number(point.beat_hz ?? selectedAudio.beat_hz ?? 8);
			const duration = Number(point.duration_s ?? selectedAudio.duration_s ?? 12);
			const blob = await audioApi.binaural({ carrier_hz: carrier, beat_hz: beat, duration_s: duration });
			await audioController.playWav(blob);
			addToast(`Playing ${carrier} Hz / ${beat} Hz point frequency`, 'success');
		} catch {
			addToast('Unable to play point frequency', 'error');
		} finally {
			loadingAudio = false;
		}
	}
</script>

<svelte:head><title>Body Atlas — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Body Atlas</h2>
	<p class="subtitle">Chakra system, meridians, and acupuncture points with SCPN layer mapping</p>
	<div class="top-actions">
		<a href="/app/chakra-system"><Button variant="primary" size="sm">Open chakra system</Button></a>
		<a href="/app/cymatics"><Button variant="secondary" size="sm">Open cymatics</Button></a>
		<a href="/app/audio"><Button variant="secondary" size="sm">Open Audio Lab</Button></a>
		<a href="/app/brain-health"><Button variant="secondary" size="sm">Brain Health</Button></a>
		<a href="/app/scpn"><Button variant="secondary" size="sm">SCPN</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
		<a href="/app/clinical"><Button variant="ghost" size="sm">Open Clinical</Button></a>
		<a href="/app/alerts"><Button variant="ghost" size="sm">Open Alerts</Button></a>
		<a href="/app/monitor"><Button variant="ghost" size="sm">Open Monitor</Button></a>
		<a href="/app/breathpacer"><Button variant="ghost" size="sm">Open Breath Pacer</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Chakras</h3>
				<div class="chakra-list">
					{#each chakras as ch}
						<Card hover>
							<button class="chakra-card" onclick={() => selectChakra(ch.id as string)}>
								<div class="chakra-header">
									<span class="chakra-dot" style:background={ch.colour as string}></span>
									<strong>{ch.name}</strong>
									<span class="sanskrit">{ch.sanskrit}</span>
								</div>
								<p class="meta">{ch.location} · {ch.frequency_hz} Hz · {ch.element}</p>
								<div class="layer-tags">
									{#each (ch.scpn_layers as number[] ?? []) as layer}
										<Badge>L{layer}</Badge>
									{/each}
								</div>
							</button>
						</Card>
					{/each}
				</div>

				{#if selectedChakra}
					<Card>
						<div class="detail-panel">
							<h4>{selectedChakra.name} ({selectedChakra.sanskrit})</h4>
							<dl>
								<dt>Location</dt><dd>{selectedChakra.location}</dd>
								<dt>Frequency</dt><dd>{selectedChakra.frequency_hz} Hz</dd>
								<dt>Element</dt><dd>{selectedChakra.element}</dd>
								<dt>SCPN Layers</dt><dd>{(selectedChakra.scpn_layers as number[])?.join(', ')}</dd>
							</dl>
						</div>
					</Card>
				{/if}
			</section>

			<section>
				<h3>Meridians</h3>
				<div class="meridian-list">
					{#each meridians as m}
						<Card hover>
							<button class="meridian-card" onclick={() => loadMeridianPoints(m.abbreviation as string)}>
								<div class="meridian-header">
									<strong>{m.name}</strong>
									<Badge variant={m.yin_yang === 'yin' ? 'info' : 'warning'}>{m.yin_yang}</Badge>
								</div>
								<p class="meta">{m.abbreviation} · {m.n_points} points · {m.element} · peak {m.peak_hour_start}:00–{m.peak_hour_end}:00</p>
							</button>
						</Card>
					{/each}
				</div>

				{#if acupoints.length > 0}
					<h3 class="mt">Acupuncture Points</h3>
					<div class="acu-list">
						{#each acupoints as pt}
							<button class="acu-row" onclick={() => selectPoint(pt)}>
								<Badge>{pt.point_id}</Badge>
								<span class="acu-name">{pt.name}</span>
								<span class="acu-loc">{pt.location}</span>
								<span class="acu-ind">{pt.indication}</span>
							</button>
						{/each}
					</div>
				{/if}

				<Card>
					<div class="detail-panel">
						<div class="meridian-header">
							<div>
								<h4>Needling</h4>
								<p class="meta">Treatment depth, angle, contraindications, and audio correlation.</p>
							</div>
							<div class="tab-bar">
								<button class="tab-btn" class:active={clinicalTab === 'overview'} onclick={() => setClinicalTab('overview')}>Overview</button>
								<button class="tab-btn" class:active={clinicalTab === 'needling'} onclick={() => setClinicalTab('needling')}>Treatment</button>
								<button class="tab-btn" class:active={clinicalTab === 'scpn'} onclick={() => setClinicalTab('scpn')}>SCPN</button>
								<button class="tab-btn" class:active={clinicalTab === 'audio'} onclick={() => setClinicalTab('audio')}>Audio</button>
							</div>
						</div>
						{#if selectedPoint}
							<div class="point-head">
								<div class="point-id">{asText(selectedPoint, 'point_id', '—')}</div>
								<div>
									<strong>{asText(selectedPoint, 'name', 'Selected point')}</strong>
									<p class="meta">{asText(selectedPoint, 'location', 'No location available')}</p>
								</div>
							</div>

							{#if clinicalTab === 'overview'}
								<div class="detail-grid">
									<div class="detail-item"><span class="detail-label">Meridian</span><span class="detail-value">{asText(selectedPoint, 'meridian_id', '—')}</span></div>
									<div class="detail-item"><span class="detail-label">Region</span><span class="detail-value">{asText(selectedPoint, 'body_region', '—')}</span></div>
									<div class="detail-item"><span class="detail-label">Side</span><span class="detail-value">{asText(selectedPoint, 'side', 'bilateral')}</span></div>
									<div class="detail-item"><span class="detail-label">Location</span><span class="detail-value">{asText(selectedPoint, 'location_text', asText(selectedPoint, 'location', '—'))}</span></div>
								</div>
							{:else if clinicalTab === 'needling'}
								<div class="needling-grid">
									<div class="detail-item"><span class="detail-label">Depth (cun)</span><span class="detail-value">{asText(selectedNeedling, 'depth_cun', '0.3-0.5')}</span></div>
									<div class="detail-item"><span class="detail-label">Angle</span><span class="detail-value">{asText(selectedNeedling, 'angle', 'Perpendicular')}</span></div>
									<div class="detail-item"><span class="detail-label">Pregnancy safe</span><span class="detail-value">{String(selectedContraindications.pregnancy_safe ?? true)}</span></div>
									<div class="detail-item"><span class="detail-label">Notes</span><span class="detail-value">{asText(selectedNeedling, 'notes', 'No special notes')}</span></div>
								</div>
								<div class="contra-grid">
									<div class="summary-block">
										<strong>Absolute contraindications</strong>
										<p>{asList(selectedContraindications, 'absolute').length > 0 ? asList(selectedContraindications, 'absolute').join(', ') : 'None recorded'}</p>
									</div>
									<div class="summary-block">
										<strong>Relative contraindications</strong>
										<p>{asList(selectedContraindications, 'relative').length > 0 ? asList(selectedContraindications, 'relative').join(', ') : 'None recorded'}</p>
									</div>
								</div>
							{:else if clinicalTab === 'scpn'}
								<div class="detail-grid">
									<div class="detail-item"><span class="detail-label">Primary layers</span><span class="detail-value">{asList(selectedPoint, 'scpn_layers').length > 0 ? asList(selectedPoint, 'scpn_layers').join(', ') : 'N/A'}</span></div>
									<div class="detail-item"><span class="detail-label">Meridian resonance</span><span class="detail-value">{asText(selectedPoint, 'meridian_id', 'N/A')}</span></div>
									<div class="detail-item"><span class="detail-label">Mode</span><span class="detail-value">{asText(selectedPoint, 'mode', 'treatment')}</span></div>
									<div class="detail-item"><span class="detail-label">Integration</span><span class="detail-value">Atlas + SCPN</span></div>
								</div>
							{:else}
								<div class="detail-grid">
									<div class="detail-item"><span class="detail-label">Frequency set</span><span class="detail-value">{asList(selectedAudio, 'frequencies').length > 0 ? asList(selectedAudio, 'frequencies').join(', ') : 'Inferred from atlas data'}</span></div>
									<div class="detail-item"><span class="detail-label">Chakra correlation</span><span class="detail-value">{asText(selectedAudio, 'chakra', asText(selectedPoint, 'chakra', 'N/A'))}</span></div>
									<div class="detail-item"><span class="detail-label">Audio mode</span><span class="detail-value">{asText(selectedAudio, 'mode', 'binaural')}</span></div>
									<div class="detail-item"><span class="detail-label">Playback</span><span class="detail-value">Hand off to AV Studio / Player</span></div>
								</div>
								<div class="audio-panel">
									<div class="detail-grid">
										<div class="detail-item"><span class="detail-label">Carrier</span><span class="detail-value">{selectedCarrier.toFixed(0)} Hz</span></div>
										<div class="detail-item"><span class="detail-label">Beat</span><span class="detail-value">{selectedBeat.toFixed(1)} Hz</span></div>
										<div class="detail-item"><span class="detail-label">Duration</span><span class="detail-value">{selectedAudioDuration.toFixed(0)} s</span></div>
										<div class="detail-item"><span class="detail-label">Chakra</span><span class="detail-value">{asText(selectedAudio, 'chakra_name', asText(selectedPoint, 'chakra', 'Heart'))}</span></div>
									</div>
									<Button variant="primary" size="sm" onclick={playPointFrequency} loading={loadingAudio}>Play Frequency</Button>
								</div>
							{/if}
						{:else}
							<div class="empty-state">
								<p>Select an acupuncture point to inspect treatment depth, contraindications, and audio correlation.</p>
							</div>
						{/if}
					</div>
				</Card>
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.mt { margin-top: 1.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.chakra-list, .meridian-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.chakra-card, .meridian-card {
		padding: 0.75rem; width: 100%; text-align: left; background: none;
		border: none; cursor: pointer; font: inherit; color: var(--text-primary);
		display: flex; flex-direction: column; gap: 0.25rem;
	}
	.chakra-header { display: flex; align-items: center; gap: 0.5rem; }
	.chakra-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
	.sanskrit { font-size: 0.75rem; color: var(--text-muted); font-style: italic; }
	.meridian-header { display: flex; justify-content: space-between; align-items: center; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.layer-tags { display: flex; gap: 0.25rem; flex-wrap: wrap; }
	.detail-panel { padding: 1rem; }
	.detail-panel h4 { margin: 0 0 0.75rem; font-size: 1rem; }
	dl { display: grid; grid-template-columns: 100px 1fr; gap: 0.375rem; }
	dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; }
	.acu-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.acu-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.8125rem;
		width: 100%;
		padding: 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		cursor: pointer;
		color: var(--text-primary);
		text-align: left;
	}
	.acu-row:hover { border-color: var(--accent-cyan); }
	.acu-name { font-weight: 600; }
	.acu-loc { color: var(--text-secondary); }
	.acu-ind { color: var(--text-muted); font-size: 0.75rem; margin-left: auto; }
	.tab-bar { display: flex; flex-wrap: wrap; gap: 0.35rem; }
	.tab-btn {
		padding: 0.35rem 0.7rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
		font-size: 0.75rem;
	}
	.tab-btn.active { border-color: var(--accent-cyan); color: var(--text-primary); }
	.point-head { display: flex; align-items: center; gap: 0.75rem; margin: 0.75rem 0 1rem; }
	.point-id {
		width: 3rem;
		height: 3rem;
		border-radius: 0.75rem;
		background: rgba(0, 212, 255, 0.12);
		display: flex;
		align-items: center;
		justify-content: center;
		font-weight: 700;
		color: var(--accent-cyan);
	}
	.needling-grid, .contra-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.5rem; }
	.summary-block {
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.summary-block p { margin: 0; color: var(--text-secondary); }
	.empty-state { padding: 1rem; color: var(--text-muted); }
	.audio-panel {
		margin-top: 0.75rem;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
