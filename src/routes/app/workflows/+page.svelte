<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Workflows
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { workflowsApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';

	type Entity = Record<string, unknown>;

	let loading = $state(true);
	let refreshing = $state(false);
	let starting = $state(false);
	let pausing = $state(false);
	let resuming = $state(false);
	let ending = $state(false);
	let workflows = $state<Entity[]>([]);
	let categories = $state<Entity[]>([]);
	let guidanceLevels = $state<Entity[]>([]);
	let selectedCategory = $state('');
	let search = $state('');
	let tags = $state('');
	let includeDetails = $state(false);
	let selectedWorkflowId = $state('');
	let selectedWorkflow = $state<Entity | null>(null);
	let activeSession = $state<Entity | null>(null);
	let recommendation = $state<Entity | null>(null);
	let recommendationTime = $state('morning');
	let recommendationMinutes = $state(20);
	let recommendationState = $state('ready');
	let guidanceLevel = $state('guided');
	let customisations = $state('{"volume":0.55,"carrier":432,"spatial":true}');
	let feedback = $state('steady');
	let sessionId = $state('');

	function asArray(record: Entity | null, key: string): Entity[] {
		const value = record?.[key];
		return Array.isArray(value) ? (value as Entity[]) : [];
	}

	function asText(record: Entity | null, key: string, fallback = ''): string {
		const value = record?.[key];
		return value == null ? fallback : String(value);
	}

	function workflowIdOf(workflow: Entity): string {
		return String(workflow.template_id ?? workflow.id ?? workflow.slug ?? workflow.name ?? '');
	}

	function workflowNameOf(workflow: Entity): string {
		return String(workflow.name ?? workflow.title ?? workflow.template_id ?? workflowIdOf(workflow));
	}

	function workflowCategoryOf(workflow: Entity): string {
		return String(workflow.category ?? 'uncategorised');
	}

	function workflowSummaryOf(workflow: Entity): string {
		return String(workflow.summary ?? workflow.description ?? workflow.short_description ?? '');
	}

	function workflowDurationOf(workflow: Entity): string {
		return String(workflow.estimated_minutes ?? workflow.duration_minutes ?? workflow.duration ?? '--');
	}

	function workflowPhasesOf(workflow: Entity): string {
		const steps = Array.isArray(workflow.steps) ? workflow.steps : [];
		const phases = Array.isArray(workflow.phases) ? workflow.phases : [];
		return String(workflow.phase_count ?? steps.length ?? phases.length ?? '--');
	}

	function detailEntries(record: Entity | null): Array<{ key: string; value: string }> {
		if (!record) return [];
		return Object.entries(record)
			.filter(([, value]) =>
				['string', 'number', 'boolean'].includes(typeof value) || Array.isArray(value)
			)
			.map(([key, value]) => ({ key, value: Array.isArray(value) ? value.map((entry) => String(entry)).join(', ') : String(value) }));
	}

	async function loadMeta() {
		try {
			const [categoryResult, guidanceResult] = await Promise.all([
				workflowsApi.categories(),
				workflowsApi.guidanceLevels()
			]);
			categories = asArray(categoryResult, 'categories');
			guidanceLevels = asArray(guidanceResult, 'levels');
		} catch {
			categories = [];
			guidanceLevels = [];
		}
	}

	async function loadWorkflows() {
		refreshing = true;
		try {
			const response = await workflowsApi.list(selectedCategory || undefined, tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined, includeDetails);
			workflows = asArray(response, 'workflows');
			if (!selectedWorkflowId && workflows.length > 0) {
				selectedWorkflowId = workflowIdOf(workflows[0]);
			}
		} catch {
			workflows = [];
		} finally {
			refreshing = false;
		}
	}

	async function loadWorkflowDetails(templateId: string) {
		if (!templateId) return;
		try {
			selectedWorkflow = await workflowsApi.details(templateId);
		} catch {
			selectedWorkflow = workflows.find((workflow) => workflowIdOf(workflow) === templateId) ?? null;
		}
	}

	async function refreshAll() {
		await Promise.allSettled([
			loadMeta(),
			loadWorkflows()
		]);
		loading = false;
	}

	async function startSelectedWorkflow() {
		if (!auth.user?.id) {
			addToast('Sign in to start a workflow', 'error');
			return;
		}
		const templateId = selectedWorkflowId || workflowIdOf(workflows[0] ?? {});
		if (!templateId) {
			addToast('Choose a workflow', 'error');
			return;
		}
		starting = true;
		try {
			let custom = {};
			try {
				custom = JSON.parse(customisations) as Record<string, unknown>;
			} catch {
				custom = {};
			}
			activeSession = await workflowsApi.startSession(templateId, auth.user.id, guidanceLevel, custom);
			sessionId = String(activeSession?.session_id ?? activeSession?.id ?? '');
			await loadWorkflowState();
			addToast('Workflow session started', 'success');
		} catch {
			addToast('Unable to start workflow session', 'error');
		} finally {
			starting = false;
		}
	}

	async function startRecommended() {
		if (!auth.user?.id) {
			addToast('Sign in to use recommendations', 'error');
			return;
		}
		try {
			recommendation = await workflowsApi.recommend(recommendationTime, recommendationMinutes, recommendationState);
			const candidate = (recommendation?.recommendation ?? recommendation?.workflow ?? null) as Entity | null;
			const templateId = String(candidate?.template_id ?? candidate?.id ?? '');
			if (templateId) {
				selectedWorkflowId = templateId;
				await loadWorkflowDetails(templateId);
			}
		} catch {
			recommendation = null;
			addToast('Recommendation unavailable', 'info');
		}
	}

	function selectSuggestedWorkflow() {
		if (!recommendation || !recommendation.recommendation) return;
		const candidate = recommendation.recommendation as Entity;
		const templateId = String(candidate.template_id ?? candidate.id ?? '');
		if (templateId) {
			selectedWorkflowId = templateId;
			selectedWorkflow = candidate;
		}
	}

	async function loadWorkflowState() {
		const id = sessionId || String(activeSession?.session_id ?? activeSession?.id ?? '');
		if (!id) return;
		try {
			activeSession = await workflowsApi.sessionState(id);
			sessionId = id;
		} catch {
			activeSession = null;
		}
	}

	async function advanceWorkflow() {
		if (!sessionId) return;
		try {
			activeSession = await workflowsApi.advanceSession(sessionId, feedback);
			addToast('Workflow advanced', 'success');
		} catch {
			addToast('Unable to advance workflow', 'error');
		}
	}

	async function pauseWorkflow() {
		if (!sessionId) return;
		pausing = true;
		try {
			activeSession = await workflowsApi.pauseSession(sessionId);
			addToast('Workflow paused', 'info');
		} catch {
			addToast('Unable to pause workflow', 'error');
		} finally {
			pausing = false;
		}
	}

	async function resumeWorkflow() {
		if (!sessionId) return;
		resuming = true;
		try {
			activeSession = await workflowsApi.resumeSession(sessionId);
			addToast('Workflow resumed', 'success');
		} catch {
			addToast('Unable to resume workflow', 'error');
		} finally {
			resuming = false;
		}
	}

	async function endWorkflow() {
		if (!sessionId) return;
		ending = true;
		try {
			activeSession = await workflowsApi.endSession(sessionId);
			sessionId = '';
			addToast('Workflow session ended', 'info');
		} catch {
			addToast('Unable to end workflow', 'error');
		} finally {
			ending = false;
		}
	}

	function selectWorkflow(workflow: Entity) {
		selectedWorkflowId = workflowIdOf(workflow);
		selectedWorkflow = workflow;
	}

	onMount(async () => {
		await refreshAll();
		if (selectedWorkflowId) {
			await loadWorkflowDetails(selectedWorkflowId);
		}
	});
</script>

<svelte:head>
	<title>Workflows — Fluctara</title>
</svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="hero">
		<div>
			<p class="eyebrow">Standalone workflow browser parity</p>
			<h1>Workflows</h1>
			<p class="lede">Guided multi-phase session templates, recommendations, and workflow session control.</p>
			<div class="hero-links">
				<a href="/app/closedloop-dashboard"><Button variant="secondary">Closed-loop</Button></a>
				<a href="/app/player"><Button variant="secondary">Player</Button></a>
				<a href="/app/brain-health"><Button variant="secondary">Brain Health</Button></a>
				<a href="/app/protocols"><Button variant="secondary">Protocols</Button></a>
				<a href="/app/sessions"><Button variant="secondary">Sessions</Button></a>
				<a href="/app/smart"><Button variant="secondary">Smart</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={activeSession ? 'success' : 'default'}>{activeSession ? 'Active' : 'Idle'}</Badge>
			<Button variant="ghost" onclick={loadWorkflows} loading={refreshing}>Refresh</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="block">
			<div class="panel-head">
				<h2>Active Session</h2>
				<div class="inline-actions">
					<Button variant="primary" onclick={advanceWorkflow} disabled={!sessionId}>Next Phase</Button>
					<Button variant="secondary" onclick={pauseWorkflow} loading={pausing} disabled={!sessionId}>Pause</Button>
					<Button variant="secondary" onclick={resumeWorkflow} loading={resuming} disabled={!sessionId}>Resume</Button>
					<Button variant="danger" onclick={endWorkflow} loading={ending} disabled={!sessionId}>End</Button>
				</div>
			</div>
			<Card>
				<div class="panel">
					<div class="split">
						<label>
							<span>Session ID</span>
							<input bind:value={sessionId} placeholder="workflow session id" />
						</label>
						<label>
							<span>Guidance level</span>
							<select bind:value={guidanceLevel}>
								{#each guidanceLevels as level}
									<option value={asText(level, 'id', 'guided')}>{asText(level, 'name', asText(level, 'id', 'guided'))}</option>
								{/each}
							</select>
						</label>
					</div>
					<label>
						<span>Feedback</span>
						<Input value={feedback} oninput={(e) => (feedback = (e.target as HTMLInputElement).value)} />
					</label>
					<label>
						<span>Customisations JSON</span>
						<textarea bind:value={customisations} rows="4"></textarea>
					</label>
					<div class="inline-actions">
						<Button variant="primary" onclick={startSelectedWorkflow} loading={starting}>Start Selected Workflow</Button>
						<Button variant="secondary" onclick={loadWorkflowState} disabled={!sessionId}>Load State</Button>
					</div>
					{#if activeSession}
						<div class="detail-grid">
							{#each detailEntries(activeSession).slice(0, 10) as item}
								<div class="detail-item">
									<span class="detail-label">{item.key.replace(/_/g, ' ')}</span>
									<span class="detail-value">{item.value}</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="panel-head">
				<h2>Browse Workflows</h2>
				<div class="inline-actions">
					<Button variant="secondary" size="sm" onclick={() => (selectedCategory = '')}>All</Button>
					{#each categories as category}
						<button class="chip" class:active={selectedCategory === asText(category, 'id', '')} onclick={() => (selectedCategory = asText(category, 'id', ''))}>
							{asText(category, 'name', asText(category, 'id', ''))}
						</button>
					{/each}
				</div>
			</div>
			<Card>
				<div class="filters">
					<label>
						<span>Search tags</span>
						<Input value={tags} oninput={(e) => (tags = (e.target as HTMLInputElement).value)} placeholder="sleep, energy, recovery" />
					</label>
					<label class="toggle-row">
						<input type="checkbox" bind:checked={includeDetails} />
						<span>Include details</span>
					</label>
					<div class="actions">
						<Button variant="primary" onclick={loadWorkflows}>Apply filters</Button>
					</div>
				</div>
			</Card>
			<div class="workflow-grid">
				{#if workflows.length > 0}
					{#each workflows as workflow}
						<Card hover={true}>
							<div class="workflow-card">
								<div class="workflow-head">
									<div>
										<strong>{workflowNameOf(workflow)}</strong>
										<p>{workflowSummaryOf(workflow)}</p>
									</div>
									<Badge>{workflowCategoryOf(workflow)}</Badge>
								</div>
								<div class="workflow-meta">
									<span>{workflowDurationOf(workflow)} min</span>
									<span>{workflowPhasesOf(workflow)} phases</span>
								</div>
								<div class="workflow-actions">
									<Button variant={selectedWorkflowId === workflowIdOf(workflow) ? 'primary' : 'secondary'} size="sm" onclick={() => selectWorkflow(workflow)}>
										View
									</Button>
									<Button variant="ghost" size="sm" onclick={() => { selectWorkflow(workflow); startSelectedWorkflow(); }}>
										Start
									</Button>
								</div>
							</div>
						</Card>
					{/each}
				{:else}
					<Card><div class="empty">No workflows available.</div></Card>
				{/if}
			</div>
		</section>

		<section class="columns">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Selected Workflow</h2>
						<Button variant="ghost" size="sm" onclick={selectedWorkflowId ? (() => loadWorkflowDetails(selectedWorkflowId)) : undefined} disabled={!selectedWorkflowId}>Reload</Button>
					</div>
					{#if selectedWorkflow}
						<div class="detail-grid">
							{#each detailEntries(selectedWorkflow).slice(0, 12) as item}
								<div class="detail-item">
									<span class="detail-label">{item.key.replace(/_/g, ' ')}</span>
									<span class="detail-value">{item.value}</span>
								</div>
							{/each}
						</div>
					{:else}
						<div class="empty">Select a workflow to inspect its details.</div>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<h2>Recommendation</h2>
						<Button variant="ghost" size="sm" onclick={startRecommended}>Refresh</Button>
					</div>
					<div class="split">
						<label>
							<span>Time of day</span>
							<select bind:value={recommendationTime}>
								<option value="morning">Morning</option>
								<option value="afternoon">Afternoon</option>
								<option value="evening">Evening</option>
								<option value="night">Night</option>
							</select>
						</label>
						<label>
							<span>Available minutes</span>
							<input type="number" bind:value={recommendationMinutes} min="5" max="120" />
						</label>
					</div>
					<label>
						<span>User state</span>
						<Input value={recommendationState} oninput={(e) => (recommendationState = (e.target as HTMLInputElement).value)} />
					</label>
					<div class="inline-actions">
						<Button variant="primary" onclick={startRecommended}>Get recommendation</Button>
						{#if recommendation && recommendation.recommendation}
							<Button variant="secondary" onclick={selectSuggestedWorkflow}>Select suggested</Button>
						{/if}
					</div>
					{#if recommendation}
						<div class="summary">
							<strong>{String(recommendation.message ?? 'Recommended workflow')}</strong>
							<p>{String(recommendation.reason ?? recommendation.explanation ?? '')}</p>
							{#if recommendation.recommendation}
								<small>{workflowNameOf(recommendation.recommendation as Entity)} · {workflowCategoryOf(recommendation.recommendation as Entity)}</small>
							{/if}
						</div>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 1120px; display: flex; flex-direction: column; gap: 1rem; }
	h1 { font-size: clamp(2rem, 4vw, 2.5rem); margin: 0.15rem 0 0.35rem; }
	h2 { font-size: 1.1rem; margin: 0; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	.lede, .summary p, p, small { color: var(--text-muted); line-height: 1.5; }
	.hero {
		padding: 1.4rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.hero-links, .hero-actions, .inline-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
	.hero-actions { justify-content: flex-end; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.panel-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.85rem; }
	.columns { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.workflow-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem; }
	.workflow-card { padding: 0.95rem; display: flex; flex-direction: column; gap: 0.65rem; }
	.workflow-head { display: flex; justify-content: space-between; gap: 0.75rem; align-items: flex-start; }
	.workflow-meta { display: flex; gap: 0.75rem; flex-wrap: wrap; font-size: 0.8rem; color: var(--text-secondary); }
	.workflow-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.filters { display: flex; flex-direction: column; gap: 0.75rem; }
	label { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.875rem; color: var(--text-secondary); }
	select, input, textarea {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		color: var(--text-primary);
		border-radius: var(--radius-md);
		padding: 0.65rem 0.8rem;
	}
	textarea { resize: vertical; }
	.split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
	.toggle-row { flex-direction: row; align-items: center; gap: 0.5rem; }
	.chip {
		padding: 0.35rem 0.7rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		cursor: pointer;
	}
	.chip.active { border-color: var(--accent-cyan); color: var(--text-primary); }
	.detail-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.5rem;
	}
	.detail-item {
		padding: 0.7rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.detail-label { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); }
	.detail-value { font-size: 0.88rem; color: var(--text-primary); word-break: break-word; }
	.summary {
		padding: 0.85rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.empty { padding: 1.5rem; color: var(--text-muted); text-align: center; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 900px) {
		.hero, .columns { grid-template-columns: 1fr; flex-direction: column; }
	}
</style>
