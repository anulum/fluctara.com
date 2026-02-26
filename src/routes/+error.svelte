<script lang="ts">
	import { page } from '$app/stores';
</script>

<svelte:head>
	<title>{$page.status} — Fluctara</title>
</svelte:head>

<div class="error-page">
	<h1>{$page.status}</h1>
	<p>{$page.error?.message ?? 'Page not found'}</p>
	<a href="/">Back to home</a>
</div>

<style>
	.error-page {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.75rem;
	}

	h1 {
		font-size: 4rem;
		font-weight: 300;
		color: var(--accent-cyan);
	}

	p {
		color: var(--text-secondary);
		font-size: 1.125rem;
	}
</style>
