<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protected CCW Workspace Layout
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { i18n } from '$lib/stores/i18n.svelte';
	import AppShell from '$lib/components/layout/AppShell.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
	let ready = $state(false);

	onMount(() => {
		auth.init();
		if (!auth.isAuthenticated) {
			goto('/auth?tab=login');
			return;
		}
		tier.fetch();
		i18n.fetch();
		ready = true;
	});
</script>

{#if !ready}
	<div class="loading">
		<Spinner size={32} />
	</div>
{:else}
	<AppShell>
		{@render children()}
	</AppShell>
{/if}

<style>
	.loading {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
	}
</style>
