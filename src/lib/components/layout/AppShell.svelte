<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sidebar from './Sidebar.svelte';
	import Header from './Header.svelte';
	import Toast from '$lib/components/ui/Toast.svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<a href="#main-content" class="skip-link">Skip to content</a>

<div class="shell">
	<Sidebar />
	<div class="main-area">
		<Header />
		<main id="main-content" class="content">
			{@render children()}
		</main>
	</div>
</div>
<Toast />

<style>
	.shell {
		display: flex;
		min-height: 100vh;
	}

	.main-area {
		margin-left: var(--sidebar-w, 220px);
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.content {
		flex: 1;
		padding: 1.5rem;
		overflow-y: auto;
	}

	@media (max-width: 768px) {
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
