<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Babylon Temporal Dashboard
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { cgpApi } from '$lib/api/endpoints';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Panel = 'context' | 'modulation';
	type RecordMap = Record<string, unknown>;

	let context = $state<RecordMap | null>(null);
	let ccwModulation = $state<RecordMap | null>(null);
	let alignments = $state<RecordMap | null>(null);
	let modulation = $state<RecordMap | null>(null);
	let loading = $state(true);
	let error = $state('');
	let activePanel = $state<Panel>('context');

	onMount(loadDashboard);

	function asRecord(value: unknown): RecordMap {
		return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordMap : {};
	}

	function asList(value: unknown): RecordMap[] {
		return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') as RecordMap[] : [];
	}

	function stringList(value: unknown): string[] {
		return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
	}

	function num(value: unknown): number | null {
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	function clamp01(value: number): number {
		return Math.max(0, Math.min(1, value));
	}

	function pct(value: unknown): number {
		const n = num(value);
		return n == null ? 0 : Math.round(clamp01(n) * 100);
	}

	function fixed(value: unknown, digits = 2): string {
		const n = num(value);
		return n == null ? '—' : n.toFixed(digits);
	}

	function title(value: unknown): string {
		return String(value ?? '—')
			.replace(/_/g, ' ')
			.replace(/\b\w/g, (char) => char.toUpperCase());
	}

	let contextPayload = $derived.by(() => asRecord(context?.context ?? context));
	let ccwPayload = $derived.by(() => asRecord(ccwModulation?.modulation ?? ccwModulation));
	let modulationPayload = $derived.by(() => asRecord(modulation?.modulation ?? modulation));
	let alignmentPayload = $derived.by(() => asRecord(alignments?.alignments ?? contextPayload.alignments));
	let alignmentEntries = $derived.by(() =>
		Object.entries(alignmentPayload).filter(([, value]) => num(value) != null)
	);
	let influences = $derived.by(() => asList(contextPayload.influences));
	let warnings = $derived.by(() => stringList(contextPayload.warnings).concat(stringList(alignments?.warnings)));
	let safetyFlags = $derived.by(() => asRecord(ccwPayload.safety_flags));

	async function loadDashboard() {
		loading = true;
		error = '';
		const [contextResult, ccwResult, alignmentResult, modulationResult] = await Promise.allSettled([
			cgpApi.cosmicContext(),
			cgpApi.ccwModulation(),
			cgpApi.alignments(),
			cgpApi.modulation()
		]);

		if (contextResult.status === 'fulfilled') context = contextResult.value;
		if (ccwResult.status === 'fulfilled') ccwModulation = ccwResult.value;
		if (alignmentResult.status === 'fulfilled') alignments = alignmentResult.value;
		if (modulationResult.status === 'fulfilled') modulation = modulationResult.value;

		if (contextResult.status === 'rejected' && ccwResult.status === 'rejected') {
			error = 'Temporal field unavailable';
		}
		loading = false;
	}
</script>

<section class="babylon-dashboard" aria-label="Babylon temporal dashboard">
	<div class="section-header">
		<div>
			<h3>Babylon Temporal</h3>
			<p class="section-subtitle">Realtime CosmicInfluence modulation state</p>
		</div>
		<div class="section-actions">
			<div class="tabs" role="tablist" aria-label="Babylon temporal panels">
				<button
					class="tab"
					class:active={activePanel === 'context'}
					role="tab"
					aria-selected={activePanel === 'context'}
					onclick={() => (activePanel = 'context')}
				>
					Context
				</button>
				<button
					class="tab"
					class:active={activePanel === 'modulation'}
					role="tab"
					aria-selected={activePanel === 'modulation'}
					onclick={() => (activePanel = 'modulation')}
				>
					Modulation
				</button>
			</div>
			<Button variant="secondary" size="sm" onclick={loadDashboard} loading={loading}>Refresh</Button>
		</div>
	</div>

	{#if loading}
		<Card><div class="loading"><Spinner /></div></Card>
	{:else if error}
		<Card><div class="empty">{error}</div></Card>
	{:else}
		{#if activePanel === 'context'}
			<div class="metrics-grid">
				<Card>
					<div class="metric-card">
						<span class="metric-label">Intensity</span>
						<strong>{pct(contextPayload.overall_intensity)}%</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Frequency Shift</span>
						<strong>{fixed(contextPayload.net_frequency_shift, 3)} Hz</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Amplitude</span>
						<strong>{fixed(contextPayload.net_amplitude_scale, 2)}×</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Coherence</span>
						<strong>{fixed(contextPayload.net_coherence_modifier, 3)}</strong>
					</div>
				</Card>
			</div>

			<div class="alignment-grid">
				{#each alignmentEntries as [name, value]}
					<Card>
						<div class="alignment-card">
							<div class="alignment-head">
								<span>{title(name)}</span>
								<strong>{pct(value)}%</strong>
							</div>
							<div class="alignment-bar" aria-hidden="true">
								<div class="alignment-fill" style:width="{pct(value)}%"></div>
							</div>
						</div>
					</Card>
				{/each}
			</div>

			{#if warnings.length > 0}
				<div class="warning-row">
					{#each warnings as warning}
						<Badge variant="warning">{warning}</Badge>
					{/each}
				</div>
			{/if}

			{#if influences.length > 0}
				<div class="influence-grid">
					{#each influences as influence}
						<Card>
							<div class="influence-card">
								<div class="influence-head">
									<strong>{title(influence.type)}</strong>
									<Badge variant={influence.direction === 'positive' ? 'success' : influence.direction === 'negative' ? 'danger' : 'info'}>
										{title(influence.direction)}
									</Badge>
								</div>
								<div class="influence-meta">
									<span>{pct(influence.intensity)}%</span>
									<span>{fixed(influence.frequency_shift, 3)} Hz</span>
									<span>{fixed(influence.amplitude_scale, 2)}×</span>
								</div>
								{#if influence.description}
									<p>{String(influence.description)}</p>
								{/if}
							</div>
						</Card>
					{/each}
				</div>
			{/if}
		{:else}
			<div class="metrics-grid">
				<Card>
					<div class="metric-card">
						<span class="metric-label">Carrier</span>
						<strong>{fixed(ccwPayload.carrier_hz ?? ccwPayload.carrier_frequency_hz, 2)} Hz</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Binaural</span>
						<strong>{fixed(ccwPayload.binaural_hz ?? ccwPayload.binaural_frequency_hz, 2)} Hz</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Schumann Depth</span>
						<strong>{pct(ccwPayload.schumann_depth)}%</strong>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Duration</span>
						<strong>{fixed(ccwPayload.optimal_session_duration_min, 0)} min</strong>
					</div>
				</Card>
			</div>

			<Card>
				<div class="modulation-panel">
					<div class="kv-row">
						<span>Intensity scale</span>
						<strong>{fixed(ccwPayload.intensity_scale, 2)}×</strong>
					</div>
					<div class="kv-row">
						<span>Coherence target</span>
						<strong>{pct(ccwPayload.coherence_target)}%</strong>
					</div>
					<div class="kv-row">
						<span>Phase offset</span>
						<strong>{fixed(ccwPayload.phase_offset_deg, 1)}°</strong>
					</div>
					<div class="kv-row">
						<span>Recommended delay</span>
						<strong>{fixed(ccwPayload.recommended_start_delay_min, 0)} min</strong>
					</div>
					{#if Object.keys(safetyFlags).length > 0}
						<div class="flag-row">
							{#each Object.entries(safetyFlags) as [flag, enabled]}
								<Badge variant={enabled ? 'warning' : 'default'}>{title(flag)}: {enabled ? 'yes' : 'no'}</Badge>
							{/each}
						</div>
					{/if}
				</div>
			</Card>

			{#if Object.keys(modulationPayload).length > 0}
				<div class="raw-grid">
					{#each Object.entries(modulationPayload).slice(0, 8) as [key, value]}
						<span class="raw-chip">{title(key)}: {typeof value === 'number' ? fixed(value, 3) : title(value)}</span>
					{/each}
				</div>
			{/if}
		{/if}
	{/if}
</section>

<style>
	.babylon-dashboard { margin-bottom: 2rem; }
	.section-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
		margin-bottom: 0.75rem;
	}
	.section-subtitle { color: var(--text-secondary); font-size: 0.8125rem; margin: 0.15rem 0 0; }
	.section-actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; justify-content: flex-end; }
	.tabs {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		overflow: hidden;
		background: var(--bg-card);
	}
	.tab {
		min-width: 6rem;
		padding: 0.35rem 0.7rem;
		border: 0;
		border-right: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
		font-size: 0.78rem;
	}
	.tab:last-child { border-right: 0; }
	.tab.active { background: var(--accent-cyan); color: var(--bg-primary); }
	.metrics-grid, .alignment-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.75rem;
		margin-bottom: 0.75rem;
	}
	.metric-card, .alignment-card { padding: 0.9rem; }
	.metric-label {
		display: block;
		color: var(--text-muted);
		font-size: 0.68rem;
		text-transform: uppercase;
		margin-bottom: 0.3rem;
	}
	.metric-card strong { font-size: 1.25rem; font-variant-numeric: tabular-nums; }
	.alignment-head {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		font-size: 0.82rem;
		margin-bottom: 0.5rem;
	}
	.alignment-bar { height: 0.45rem; background: var(--bg-card-hover); border-radius: var(--radius-full); overflow: hidden; }
	.alignment-fill { height: 100%; background: var(--accent-cyan); border-radius: var(--radius-full); }
	.warning-row, .flag-row, .raw-grid { display: flex; flex-wrap: wrap; gap: 0.45rem; margin: 0.75rem 0; }
	.influence-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 0.75rem;
	}
	.influence-card { padding: 0.85rem; display: flex; flex-direction: column; gap: 0.45rem; }
	.influence-head, .influence-meta, .kv-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.influence-meta {
		color: var(--text-secondary);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
	.influence-card p { margin: 0; color: var(--text-secondary); font-size: 0.8rem; }
	.modulation-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.55rem; }
	.kv-row { font-size: 0.85rem; }
	.kv-row span { color: var(--text-muted); }
	.kv-row strong { font-variant-numeric: tabular-nums; }
	.raw-chip {
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--bg-card);
		color: var(--text-secondary);
		font-size: 0.75rem;
	}
	.loading, .empty { padding: 1.5rem; text-align: center; color: var(--text-muted); }
	@media (max-width: 900px) {
		.metrics-grid, .alignment-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 640px) {
		.section-header { flex-direction: column; }
		.section-actions { justify-content: flex-start; width: 100%; }
		.tabs { width: 100%; }
		.tab { flex: 1; min-width: 0; }
		.metrics-grid, .alignment-grid { grid-template-columns: 1fr; }
	}
</style>
