<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Readiness Card
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api/client';
	import Card from '$lib/components/ui/Card.svelte';

	let score: number | null = $state(null);
	let recommendation = $state('');
	let loading = $state(true);

	function scoreColour(s: number): string {
		if (s >= 80) return 'var(--accent-green)';
		if (s >= 60) return 'var(--accent-cyan)';
		if (s >= 40) return 'var(--accent-amber)';
		return 'var(--accent-red)';
	}

	onMount(async () => {
		try {
			const res = await api.post<{ readiness_score: number; recommendation: string }>(
				'/api/v1/discovery/readiness',
				{
					hour_of_day: new Date().getHours(),
					days_since_last_session: 2.0,
					total_session_count: 10
				}
			);
			score = res.readiness_score;
			recommendation = res.recommendation;
		} catch {
			score = null;
		}
		loading = false;
	});
</script>

{#if !loading && score !== null}
	<Card padding="0.75rem 1rem">
		<div class="readiness" role="status" aria-label="Session readiness">
			<div class="score-ring" style="--colour: {scoreColour(score)}">
				<span class="score-value">{score.toFixed(0)}</span>
			</div>
			<div class="info">
				<span class="label">Session Readiness</span>
				<span class="rec">{recommendation}</span>
			</div>
		</div>
	</Card>
{/if}

<style>
	.readiness {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.score-ring {
		width: 44px;
		height: 44px;
		border-radius: var(--radius-full);
		border: 3px solid var(--colour);
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.score-value {
		font-size: 0.9375rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--colour);
	}

	.info {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.label {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
	}

	.rec {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}
</style>
