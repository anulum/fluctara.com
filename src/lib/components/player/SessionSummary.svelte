<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Summary Component
-->
<script lang="ts">
	import { session } from '$lib/stores/session.svelte';
	import Button from '$lib/components/ui/Button.svelte';

	interface Props {
		onreset: () => void;
	}

	let { onreset }: Props = $props();

	function formatTime(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}
</script>

<div class="summary">
	<h3>Session Complete</h3>
	<div class="stats">
		<div class="stat">
			<span class="label">Duration</span>
			<span class="value">{formatTime(session.elapsed)}</span>
		</div>
		<div class="stat">
			<span class="label">EVS Score</span>
			<span class="value">{session.evsScore.toFixed(0)}</span>
		</div>
		<div class="stat">
			<span class="label">Verified</span>
			<span class="value">{session.evsVerified ? 'Yes' : 'No'}</span>
		</div>
	</div>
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

	.stats {
		display: flex;
		justify-content: center;
		gap: 2.5rem;
		margin-bottom: 2rem;
	}

	.stat { display: flex; flex-direction: column; gap: 0.25rem; }
	.label { font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; }
	.value { font-size: 1.375rem; font-weight: 600; color: var(--accent-cyan); }

	.actions { display: flex; justify-content: center; gap: 0.75rem; }
</style>
