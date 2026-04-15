<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Summary Component
-->
<script lang="ts">
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';

	interface Props {
		onreset: () => void;
	}

	let { onreset }: Props = $props();
</script>

<div class="summary">
	<h3>Session Complete</h3>
	{#if sessionRuntime.lastSummary}
		<div class="grade-row">
			<Badge variant={sessionRuntime.lastSummary.evs_grade === 'A' || sessionRuntime.lastSummary.evs_grade === 'B' ? 'success' : sessionRuntime.lastSummary.evs_grade === 'C' ? 'warning' : 'danger'}>
				Grade {sessionRuntime.lastSummary.evs_grade}
			</Badge>
			<span class="grade-copy">{sessionRuntime.proofVerifiedLabel}</span>
		</div>
	{/if}
	<div class="stats">
		<div class="stat">
			<span class="label">Duration</span>
			<span class="value">{sessionRuntime.elapsedLabel}</span>
		</div>
		<div class="stat">
			<span class="label">EVS Average</span>
			<span class="value">{sessionRuntime.proofScoreLabel}</span>
		</div>
		<div class="stat">
			<span class="label">Peak EVS</span>
			<span class="value">{sessionRuntime.lastSummary ? sessionRuntime.lastSummary.evs_peak.toFixed(0) : '—'}</span>
		</div>
		<div class="stat">
			<span class="label">Time Verified</span>
			<span class="value">{sessionRuntime.lastSummary ? `${sessionRuntime.lastSummary.time_verified_pct.toFixed(0)}%` : '—'}</span>
			<span class="sub">{sessionRuntime.proofSamplesLabel}</span>
		</div>
	</div>
	{#if sessionRuntime.recordingCount > 0}
		<div class="recording-badge">
			<Badge variant="success">Recording saved</Badge>
		</div>
	{/if}
	<div class="actions">
		<a href="/app/sessions"><Button variant="secondary">View Sessions</Button></a>
		<Button onclick={onreset}>New Session</Button>
	</div>
</div>

<style>
	.summary {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 2rem;
		text-align: center;
	}

	h3 { font-size: 1.25rem; font-weight: 600; margin-bottom: 1.5rem; }

	.grade-row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		margin-bottom: 1rem;
	}

	.grade-copy {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.stats {
		display: flex;
		justify-content: center;
		gap: 2.5rem;
		margin-bottom: 2rem;
	}

	.stat { display: flex; flex-direction: column; gap: 0.25rem; }
	.label { font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; }
	.value { font-size: 1.375rem; font-weight: 600; color: var(--accent-cyan); }

	.sub { font-size: 0.625rem; color: var(--text-muted); text-transform: uppercase; }
	.recording-badge { margin-bottom: 0.5rem; }
	.actions { display: flex; justify-content: center; gap: 0.75rem; }
</style>
