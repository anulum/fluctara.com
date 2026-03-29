<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EVS Badge Component
-->
<script lang="ts">
	import Badge from '$lib/components/ui/Badge.svelte';

	interface Props {
		grade: string | null;
		score?: number | null;
	}

	let { grade, score }: Props = $props();

	function variant(g: string | null) {
		if (!g) return 'default' as const;
		if (g === 'A') return 'success' as const;
		if (g === 'B') return 'info' as const;
		if (g === 'C') return 'warning' as const;
		return 'danger' as const;
	}
</script>

<Badge variant={variant(grade)}>
	{grade ?? '—'}{score != null ? ` ${score.toFixed(0)}` : ''}
</Badge>
