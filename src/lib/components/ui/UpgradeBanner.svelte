<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Upgrade Banner Component
-->
<script lang="ts">
	import { tier } from '$lib/stores/tier.svelte';
	import Button from './Button.svelte';

	interface Props {
		required: string;
	}

	let { required }: Props = $props();

	const tierLabels: Record<string, string> = {
		free: 'Free',
		premium: 'Premium',
		pro: 'Pro',
		enterprise: 'Enterprise'
	};

	let requiredLabel = $derived(tierLabels[required] ?? required);
	let currentLabel = $derived(tierLabels[tier.current] ?? tier.current);
</script>

<div class="upgrade-banner">
	<div class="lock-icon">&#x1f512;</div>
	<h3>{requiredLabel} Feature</h3>
	<p>
		This feature requires a <strong>{requiredLabel}</strong> subscription.
		You are currently on the <strong>{currentLabel}</strong> tier.
	</p>
	<a href="/app/billing">
		<Button variant="primary">Upgrade to {requiredLabel}</Button>
	</a>
</div>

<style>
	.upgrade-banner {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		padding: 3rem 2rem;
		text-align: center;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		min-height: 300px;
	}

	.lock-icon {
		font-size: 3rem;
		opacity: 0.6;
	}

	h3 {
		margin: 0;
		font-size: 1.25rem;
		color: var(--text-primary);
	}

	p {
		margin: 0;
		color: var(--text-secondary);
		max-width: 400px;
		line-height: 1.5;
	}
</style>
