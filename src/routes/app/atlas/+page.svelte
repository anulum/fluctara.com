<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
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
	import { playSharedAudioBlob } from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		atlasFamilyLinks,
		familyLinkVariant
	} from '$lib/ccw/core/navigation/families';

	let chakras = $state<Record<string, unknown>[]>([]);
	let meridians = $state<Record<string, unknown>[]>([]);
	let acupoints = $state<Record<string, unknown>[]>([]);
	let selectedChakra = $state<Record<string, unknown> | null>(null);
	let selectedPoint = $state<Record<string, unknown> | null>(null);
	let clinicalTab = $state<'overview' | 'needling' | 'scpn' | 'audio'>('overview');
	let selectedLayer = $state(5);
	let scpnMapping = $state<Record<string, unknown> | null>(null);
	let activeMeridian = $state<Record<string, unknown> | null>(null);
	let showChakras = $state(true);
	let showMeridians = $state(true);
	let showAura = $state(true);
	let loadingAudio = $state(false);
	let loading = $state(true);
	const relatedStations = atlasFamilyLinks;

	const atlasLayers = Array.from({ length: 16 }, (_, index) => {
		const id = index + 1;
		return {
			id,
			label: `L${id}`,
			domain: id <= 7 ? 'within' : 'beyond'
		};
	});

	const chakraPositions: Record<string, { x: number; y: number }> = {
		root: { x: 50, y: 84 },
		muladhara: { x: 50, y: 84 },
		sacral: { x: 50, y: 72 },
		svadhisthana: { x: 50, y: 72 },
		solar: { x: 50, y: 59 },
		manipura: { x: 50, y: 59 },
		heart: { x: 50, y: 44 },
		anahata: { x: 50, y: 44 },
		throat: { x: 50, y: 31 },
		vishuddha: { x: 50, y: 31 },
		'third-eye': { x: 50, y: 19 },
		third_eye: { x: 50, y: 19 },
		ajna: { x: 50, y: 19 },
		crown: { x: 50, y: 8 },
		sahasrara: { x: 50, y: 8 }
	};

	onMount(async () => {
		await Promise.allSettled([
			atlasApi.chakras().then(c => { chakras = c; }),
			atlasApi.meridians().then(m => { meridians = m; }),
			atlasApi.acupoints().then(a => { acupoints = a; }),
			atlasApi.activeMeridian(new Date().getHours()).then(m => { activeMeridian = m; }),
			loadScpnMapping(selectedLayer)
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
			const layers = asNumberList(selectedChakra, 'scpn_layers');
			if (layers[0]) await selectScpnLayer(layers[0]);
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

	function asNumberList(record: Record<string, unknown> | null, key: string): number[] {
		const value = record?.[key];
		if (!Array.isArray(value)) return [];
		return value.map(Number).filter((entry) => Number.isFinite(entry));
	}

	function chakraId(record: Record<string, unknown>): string {
		return String(record.id ?? record.chakra_id ?? record.name ?? '')
			.toLowerCase()
			.replace(/\s+/g, '-');
	}

	function chakraColour(record: Record<string, unknown>): string {
		return String(record.colour ?? record.color ?? '#00d4ff');
	}

	function chakraX(record: Record<string, unknown>): number {
		return chakraPositions[chakraId(record)]?.x ?? 50;
	}

	function chakraY(record: Record<string, unknown>): number {
		return chakraPositions[chakraId(record)]?.y ?? 50;
	}

	function isSelectedChakra(record: Record<string, unknown>): boolean {
		return chakraId(record) === chakraId(selectedChakra ?? {});
	}

	function pointLayers(point: Record<string, unknown>): number[] {
		const layers = asNumberList(point, 'scpn_layers');
		return layers.length > 0 ? layers : asNumberList(point, 'layers');
	}

	async function loadScpnMapping(layer: number) {
		try {
			scpnMapping = await atlasApi.scpnMapping(layer);
		} catch {
			scpnMapping = null;
		}
	}

	async function selectScpnLayer(layer: number) {
		selectedLayer = layer;
		clinicalTab = 'scpn';
		await loadScpnMapping(layer);
	}

	let selectedNeedling = $derived.by(() => (selectedPoint?.needling ?? {}) as Record<string, unknown>);
	let selectedContraindications = $derived.by(() => (selectedPoint?.contraindications ?? {}) as Record<string, unknown>);
	let selectedAudio = $derived.by(() => (selectedPoint?.audio_frequencies ?? selectedPoint?.audio ?? {}) as Record<string, unknown>);
	let selectedCarrier = $derived.by(() => Number(selectedAudio.carrier_hz ?? selectedPoint?.carrier_hz ?? 528));
	let selectedBeat = $derived.by(() => Number(selectedAudio.beat_hz ?? selectedPoint?.beat_hz ?? 8));
	let selectedAudioDuration = $derived.by(() => Number(selectedAudio.duration_s ?? selectedPoint?.duration_s ?? 12));
	let filteredAcupoints = $derived.by(() => {
		const matching = acupoints.filter((point) => pointLayers(point).includes(selectedLayer));
		return matching.length > 0 ? matching : acupoints;
	});

	async function playPointFrequency() {
		const point = selectedPoint;
		if (!point) return;
		loadingAudio = true;
		try {
			const carrier = Number(point.carrier_hz ?? selectedAudio.carrier_hz ?? 528);
			const beat = Number(point.beat_hz ?? selectedAudio.beat_hz ?? 8);
			const duration = Number(point.duration_s ?? selectedAudio.duration_s ?? 12);
			const blob = await audioApi.binaural({ carrier_hz: carrier, beat_hz: beat, duration_s: duration });
			await playSharedAudioBlob(blob, `atlas point: ${String(point.point_id ?? point.name ?? 'point')}`);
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
		{#each relatedStations as station}
			<a href={station.href}>
				<Button variant={familyLinkVariant(station.href, '/app/atlas', 'primary')} size="sm">{station.label}</Button>
			</a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="atlas-workspace" data-test="body-atlas-workspace">
			<div class="body-map" aria-label="Interactive body atlas map">
				{#if showAura}
					<div class="aura-ring aura-ring-1"></div>
					<div class="aura-ring aura-ring-2"></div>
					<div class="aura-ring aura-ring-3"></div>
				{/if}
				<div class="body-silhouette">
					<div class="head"></div>
					<div class="torso"></div>
					<div class="arms"></div>
					<div class="legs"></div>
					{#if showMeridians}
						<div class="central-channel"></div>
						<div class="meridian-line meridian-line-left"></div>
						<div class="meridian-line meridian-line-right"></div>
					{/if}
					{#if showChakras}
						{#each chakras as ch}
							<button
								class="chakra-node"
								class:active={isSelectedChakra(ch)}
								style:left={`${chakraX(ch)}%`}
								style:top={`${chakraY(ch)}%`}
								style:background={chakraColour(ch)}
								title={String(ch.name ?? ch.id ?? 'chakra')}
								aria-label={`Select ${String(ch.name ?? ch.id ?? 'chakra')}`}
								onclick={() => selectChakra(String(ch.id ?? ch.chakra_id ?? ''))}
							>
								<span></span>
							</button>
						{/each}
					{/if}
				</div>
			</div>

			<div class="atlas-controls">
				<div class="summary-grid">
					<div class="summary-card">
						<span class="summary-label">Chakras</span>
						<strong>{chakras.length}</strong>
					</div>
					<div class="summary-card">
						<span class="summary-label">Meridians</span>
						<strong>{meridians.length}</strong>
					</div>
					<div class="summary-card">
						<span class="summary-label">Acupoints</span>
						<strong>{acupoints.length}</strong>
					</div>
					<div class="summary-card">
						<span class="summary-label">Active meridian</span>
						<strong>{asText(activeMeridian, 'name', asText(activeMeridian, 'abbreviation', '—'))}</strong>
					</div>
				</div>

				<div class="toggle-row" aria-label="Atlas overlays">
					<button class:active={showChakras} aria-pressed={showChakras} onclick={() => { showChakras = !showChakras; }}>Chakras</button>
					<button class:active={showMeridians} aria-pressed={showMeridians} onclick={() => { showMeridians = !showMeridians; }}>Meridians</button>
					<button class:active={showAura} aria-pressed={showAura} onclick={() => { showAura = !showAura; }}>Aura</button>
				</div>

				<div class="layer-panel">
					<div class="layer-panel-head">
						<div>
							<h3>SCPN Layer Map</h3>
							<p class="meta">Filter acupoints and chakra correlations by layer.</p>
						</div>
						<Badge>{atlasLayers[selectedLayer - 1]?.domain}</Badge>
					</div>
					<div class="layer-grid">
						{#each atlasLayers as layer}
							<button
								class:active={selectedLayer === layer.id}
								aria-pressed={selectedLayer === layer.id}
								onclick={() => selectScpnLayer(layer.id)}
							>
								{layer.label}
							</button>
						{/each}
					</div>
					<div class="mapping-card">
						<strong>{asText(scpnMapping, 'name', `Layer ${selectedLayer}`)}</strong>
						<p>{asText(scpnMapping, 'description', 'No layer mapping description returned by the atlas API.')}</p>
					</div>
				</div>
			</div>
		</section>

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
						{#each filteredAcupoints as pt}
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
	.atlas-workspace {
		display: grid;
		grid-template-columns: minmax(280px, 0.8fr) minmax(280px, 1.2fr);
		gap: 1rem;
		align-items: stretch;
		margin-bottom: 1.25rem;
	}
	.body-map {
		position: relative;
		min-height: 520px;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background:
			radial-gradient(circle at 50% 38%, rgba(0, 212, 255, 0.1), transparent 34%),
			linear-gradient(180deg, rgba(255, 255, 255, 0.035), rgba(255, 255, 255, 0.01));
		overflow: hidden;
	}
	.aura-ring {
		position: absolute;
		inset: 11%;
		border: 1px solid rgba(0, 212, 255, 0.18);
		border-radius: 50%;
		pointer-events: none;
	}
	.aura-ring-2 { inset: 17%; border-color: rgba(139, 92, 246, 0.18); }
	.aura-ring-3 { inset: 23%; border-color: rgba(72, 187, 120, 0.16); }
	.body-silhouette {
		position: absolute;
		inset: 2rem 1rem;
	}
	.head, .torso, .arms, .legs {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		background: rgba(148, 163, 184, 0.16);
		border: 1px solid rgba(148, 163, 184, 0.22);
	}
	.head { top: 6%; width: 4.5rem; height: 4.5rem; border-radius: 50%; }
	.torso { top: 21%; width: 9rem; height: 15rem; border-radius: 4.5rem 4.5rem 3rem 3rem; }
	.arms { top: 29%; width: 17rem; height: 1.5rem; border-radius: 999px; }
	.legs {
		top: 60%;
		width: 7.5rem;
		height: 13rem;
		border-radius: 2rem 2rem 4rem 4rem;
		clip-path: polygon(0 0, 45% 0, 45% 100%, 25% 100%, 22% 36%, 0 36%, 0 0, 55% 0, 100% 0, 100% 36%, 78% 36%, 75% 100%, 55% 100%, 55% 0);
	}
	.central-channel {
		position: absolute;
		left: 50%;
		top: 10%;
		width: 2px;
		height: 76%;
		transform: translateX(-50%);
		background: linear-gradient(180deg, rgba(0, 212, 255, 0.15), rgba(139, 92, 246, 0.85), rgba(0, 212, 255, 0.15));
	}
	.meridian-line {
		position: absolute;
		top: 11%;
		width: 42%;
		height: 75%;
		border: 2px solid transparent;
		border-radius: 50%;
		opacity: 0.55;
	}
	.meridian-line-left { left: 18%; border-left-color: rgba(226, 232, 240, 0.75); }
	.meridian-line-right { right: 18%; border-right-color: rgba(246, 173, 85, 0.75); }
	.chakra-node {
		position: absolute;
		width: 1.35rem;
		height: 1.35rem;
		border: 2px solid rgba(255, 255, 255, 0.72);
		border-radius: 50%;
		transform: translate(-50%, -50%);
		cursor: pointer;
		box-shadow: 0 0 0 0.35rem rgba(255, 255, 255, 0.06), 0 0 1.1rem currentColor;
		color: inherit;
	}
	.chakra-node span {
		position: absolute;
		inset: -0.55rem;
		border: 1px solid currentColor;
		border-radius: 50%;
		opacity: 0.28;
	}
	.chakra-node:hover, .chakra-node.active {
		outline: 2px solid var(--accent-cyan);
		outline-offset: 3px;
	}
	.atlas-controls { display: flex; flex-direction: column; gap: 0.75rem; }
	.summary-grid, .detail-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
		gap: 0.5rem;
	}
	.summary-card, .mapping-card {
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
	}
	.summary-label, .detail-label {
		display: block;
		font-size: 0.72rem;
		color: var(--text-muted);
		text-transform: uppercase;
	}
	.toggle-row, .layer-grid { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.toggle-row button, .layer-grid button {
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
		font: inherit;
		font-size: 0.78rem;
		padding: 0.4rem 0.65rem;
	}
	.toggle-row button.active, .layer-grid button.active {
		border-color: var(--accent-cyan);
		background: rgba(0, 212, 255, 0.12);
		color: var(--text-primary);
	}
	.layer-panel {
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: rgba(255, 255, 255, 0.018);
	}
	.layer-panel-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.75rem;
	}
	.mapping-card { margin-top: 0.75rem; }
	.mapping-card p { margin: 0.25rem 0 0; color: var(--text-secondary); }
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
	@media (max-width: 768px) {
		.atlas-workspace, .grid-2 { grid-template-columns: 1fr; }
		.body-map { min-height: 430px; }
		.arms { width: 13rem; }
	}
</style>
