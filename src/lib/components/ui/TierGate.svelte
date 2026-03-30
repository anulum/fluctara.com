<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Tier Gate Component
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import UpgradeBanner from './UpgradeBanner.svelte';

	interface Props {
		required: string;
		feature?: string;
		children: Snippet;
	}

	let { required, feature, children }: Props = $props();

	let allowed = $derived(
		feature ? tier.checkFeature(feature) : tier.canAccess(required)
	);
</script>

{#if allowed}
	{@render children()}
{:else}
	<UpgradeBanner {required} />
{/if}
