<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CCW Workspace Context Panel
-->
<script lang="ts">
	import { page } from '$app/stores';
	import { dedicatedEntryLinks, findWorkspaceLink, getWorkspaceMode } from '$lib/ccw/core/navigation/model';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { workspace } from '$lib/ccw/core/workspace-store/workspace.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';

	$effect(() => {
		workspace.sync($page.url.pathname);
	});

	const currentMode = $derived(getWorkspaceMode(workspace.mode));
	const currentLink = $derived(findWorkspaceLink($page.url.pathname));
	const quickLaunch = $derived(dedicatedEntryLinks.filter((link) => link.href !== $page.url.pathname).slice(0, 5));
</script>

<aside class="context-panel" aria-label="Workspace context">
	<section class="panel-block">
		<p class="eyebrow">Current surface</p>
		<h3>{currentLink?.label ?? 'Workspace'}</h3>
		<p class="body-copy">{currentLink?.description ?? currentMode.description}</p>
	</section>

	<section class="panel-block">
		<p class="eyebrow">Runtime state</p>
		<div class="status-grid">
			<div class="status-card">
				<small>Session</small>
				<strong>{sessionRuntime.statusLabel}</strong>
			</div>
			<div class="status-card">
				<small>Protocol</small>
				<strong>{sessionRuntime.protocolLabel}</strong>
			</div>
			<div class="status-card">
				<small>Phase</small>
				<strong>{sessionRuntime.phaseLabel}</strong>
			</div>
			<div class="status-card">
				<small>EVS</small>
				<strong>{sessionRuntime.evsLabel}</strong>
			</div>
			<div class="status-card">
				<small>Mode</small>
				<strong>{currentMode.label}</strong>
			</div>
			<div class="status-card">
				<small>Tier</small>
				<strong>{tier.current}</strong>
			</div>
			<div class="status-card">
				<small>Elapsed</small>
				<strong>{sessionRuntime.elapsedLabel}</strong>
			</div>
			<div class="status-card">
				<small>Operator</small>
				<strong>{auth.user?.display_name ?? 'Guest'}</strong>
			</div>
		</div>
		<p class="runtime-note">{sessionRuntime.verificationLabel} session state across the shared workspace runtime.</p>
	</section>

	<section class="panel-block proof-block" data-test="workspace-proof-panel">
		<p class="eyebrow">Entrainment proof</p>
		<div class="proof-header">
			<strong>{sessionRuntime.proofTitle}</strong>
			<span
				class="proof-chip"
				class:verified={sessionRuntime.proofTone === 'verified'}
				class:live={sessionRuntime.proofTone === 'live'}
			>
				{sessionRuntime.proofGradeLabel}
			</span>
		</div>
		<div class="proof-score-row">
			<span class="proof-score">{sessionRuntime.proofScoreLabel}</span>
			<small>{sessionRuntime.proofVerifiedLabel}</small>
		</div>
		<div class="proof-grid">
			<div class="proof-stat">
				<small>Peak</small>
				<strong>{sessionRuntime.proofPeakLabel}</strong>
			</div>
			<div class="proof-stat">
				<small>Samples</small>
				<strong>{sessionRuntime.proofSamplesLabel}</strong>
			</div>
			<div class="proof-stat">
				<small>Duration</small>
				<strong>{sessionRuntime.proofDurationLabel}</strong>
			</div>
			<div class="proof-stat">
				<small>Route</small>
				<strong>{sessionRuntime.proofHref}</strong>
			</div>
		</div>
		<a href={sessionRuntime.proofHref} class="proof-link">
			{#if sessionRuntime.lastSummary}
				Review the latest recorded session proof
			{:else}
				Open the session runtime and start proof capture
			{/if}
		</a>
	</section>

	<section class="panel-block">
		<p class="eyebrow">Dedicated entrypoints</p>
		<div class="launch-list">
			{#each quickLaunch as link}
				<a href={link.href} class="launch-link">
					<span>{link.label}</span>
					<small>{link.description}</small>
				</a>
			{/each}
		</div>
	</section>
</aside>

<style>
	.context-panel {
		width: var(--workspace-context-w, 18rem);
		padding: 1.25rem 1.1rem 1.2rem;
		border-left: 1px solid var(--border);
		background:
			radial-gradient(circle at top, rgba(124, 58, 237, 0.12), transparent 25%),
			rgba(10, 14, 26, 0.58);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.panel-block {
		padding: 0.95rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: rgba(20, 26, 46, 0.58);
	}

	.panel-block h3 {
		font-size: 1rem;
		margin-top: 0.2rem;
	}

	.body-copy {
		margin-top: 0.5rem;
		color: var(--text-muted);
		font-size: 0.82rem;
		line-height: 1.45;
	}

	.eyebrow {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	.status-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.6rem;
		margin-top: 0.75rem;
	}

	.status-card {
		padding: 0.75rem;
		border-radius: var(--radius-md);
		background: rgba(15, 20, 36, 0.72);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.status-card small,
	.launch-link small {
		color: var(--text-muted);
		font-size: 0.72rem;
	}

	.runtime-note {
		margin-top: 0.75rem;
		color: var(--text-muted);
		font-size: 0.78rem;
		line-height: 1.45;
	}

	.launch-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.launch-link {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid transparent;
		background: rgba(15, 20, 36, 0.68);
		color: var(--text-primary);
	}

	.launch-link:hover {
		text-decoration: none;
		border-color: rgba(124, 58, 237, 0.32);
	}

	.proof-block {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.proof-header,
	.proof-score-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.proof-chip {
		padding: 0.25rem 0.55rem;
		border-radius: 999px;
		background: rgba(148, 163, 184, 0.12);
		color: var(--text-secondary);
		font-size: 0.68rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.proof-chip.verified {
		background: rgba(34, 197, 94, 0.16);
		color: var(--accent-green);
	}

	.proof-chip.live {
		background: rgba(0, 212, 255, 0.14);
		color: var(--accent-cyan);
	}

	.proof-score {
		font-size: 1.8rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.proof-score-row small {
		color: var(--text-muted);
		font-size: 0.76rem;
	}

	.proof-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.6rem;
	}

	.proof-stat {
		padding: 0.7rem;
		border-radius: var(--radius-md);
		background: rgba(15, 20, 36, 0.72);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.proof-link {
		font-size: 0.8rem;
		color: var(--accent-cyan);
	}

	@media (max-width: 1280px) {
		.context-panel {
			display: none;
		}
	}
</style>
