<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Dedicated CCW Workspace Route Layout
-->
<script lang="ts">
	import ProtectedWorkspaceLayout from '$lib/ccw/layouts/ProtectedWorkspaceLayout.svelte';

	let { children } = $props();
</script>

<ProtectedWorkspaceLayout>
	{@render children()}
</ProtectedWorkspaceLayout>
