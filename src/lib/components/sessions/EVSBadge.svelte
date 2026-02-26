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
