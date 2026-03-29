<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Quick Start Component
-->
<script lang="ts">
	import Button from '$lib/components/ui/Button.svelte';
</script>

<div class="quick">
	<h3>Quick Start</h3>
	<p>Begin an entrainment session with a recommended protocol.</p>
	<a href="/app/player">
		<Button variant="primary">Open Player</Button>
	</a>
</div>

<style>
	.quick {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	h3 {
		font-size: 0.9375rem;
		font-weight: 600;
	}

	p {
		font-size: 0.875rem;
		color: var(--text-secondary);
	}
</style>
