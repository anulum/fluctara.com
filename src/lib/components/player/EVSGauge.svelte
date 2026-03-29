<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EVS Gauge Component
-->
<script lang="ts">
	import { session } from '$lib/stores/session.svelte';

	let score = $derived(session.evsScore);
	let verified = $derived(session.evsVerified);

	let rotation = $derived(Math.min(score, 100) * 1.8 - 90);
	let color = $derived(score >= 50 ? 'var(--accent-green)' : score >= 30 ? 'var(--accent-amber)' : 'var(--accent-red)');
</script>

<div class="gauge">
	<svg viewBox="0 0 120 70" class="arc">
		<path d="M 10 65 A 50 50 0 0 1 110 65" fill="none" stroke="var(--border)" stroke-width="8" stroke-linecap="round" />
		<path
			d="M 10 65 A 50 50 0 0 1 110 65"
			fill="none"
			stroke={color}
			stroke-width="8"
			stroke-linecap="round"
			stroke-dasharray="{score * 1.57} 157"
		/>
	</svg>
	<div class="score">
		<span class="value">{score.toFixed(0)}</span>
		<span class="label">{verified ? 'Verified' : 'EVS'}</span>
	</div>
</div>

<style>
	.gauge {
		position: relative;
		width: 160px;
		text-align: center;
	}

	.arc { width: 100%; }

	.score {
		position: absolute;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.value {
		font-size: 1.75rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text-primary);
	}

	.label {
		font-size: 0.6875rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
</style>
