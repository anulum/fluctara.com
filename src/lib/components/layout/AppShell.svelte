<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — App Shell Component
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import WorkspaceCommandDeck from '$lib/ccw/components/WorkspaceCommandDeck.svelte';
	import WorkspaceContextPanel from '$lib/ccw/components/WorkspaceContextPanel.svelte';
	import WorkspaceRail from '$lib/ccw/components/WorkspaceRail.svelte';
	import WorkspaceTopbar from '$lib/ccw/components/WorkspaceTopbar.svelte';
	import Toast from '$lib/components/ui/Toast.svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<a href="#main-content" class="skip-link">Skip to content</a>

<div class="shell" data-test="ccw-shell">
	<WorkspaceRail />
	<div class="main-area">
		<WorkspaceTopbar />
		<div class="workspace-body">
			<main id="main-content" class="content">
				{@render children()}
			</main>
			<WorkspaceContextPanel />
		</div>
	</div>
</div>
<WorkspaceCommandDeck />
<Toast />

<style>
	.shell {
		display: flex;
		min-height: 100vh;
		background:
			radial-gradient(circle at top right, rgba(124, 58, 237, 0.12), transparent 28%),
			var(--bg-primary);
	}

	.main-area {
		margin-left: var(--workspace-rail-w, 18.5rem);
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.workspace-body {
		flex: 1;
		display: flex;
		min-height: 0;
	}

	.content {
		flex: 1;
		padding: 1.4rem;
		overflow-y: auto;
	}

	@media (max-width: 1280px) {
		.content {
			padding: 1.2rem;
		}
	}

	@media (max-width: 1024px) {
		.main-area {
			margin-left: 0;
		}
	}

	@media (max-width: 480px) {
		.content {
			padding: 1rem;
		}
	}
</style>
