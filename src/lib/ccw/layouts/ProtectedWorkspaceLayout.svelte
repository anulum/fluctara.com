<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protected Workspace Layout
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { authApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { i18n } from '$lib/stores/i18n.svelte';
	import { a11y } from '$lib/stores/a11y.svelte';
	import { offline } from '$lib/ccw/runtime/offline/offline-runtime.svelte';
	import { ensureWorkspaceSession } from '$lib/ccw/runtime/auth/workspace-session';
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
		void (async () => {
			const valid = await ensureWorkspaceSession({
				auth,
				validateSession: () => authApi.me(),
				redirectToLogin: (path) => goto(path)
			});
			if (!valid) return;

			tier.fetch();
			// Bootstrap i18n first (direction + locale), then a11y (live regions),
			// then offline (IndexedDB + sync scheduler). All idempotent on repeat
			// mount — offline is fire-and-forget so navigation is never blocked.
			i18n.bootstrap();
			a11y.bootstrap();
			offline.bootstrap().catch(() => { /* swallow — offline is degraded gracefully */ });
			ready = true;
		})();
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
