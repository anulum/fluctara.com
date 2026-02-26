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

<div class="shell">
	<Sidebar />
	<div class="main-area">
		<Header />
		<main class="content">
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
		margin-left: 220px;
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.content {
		flex: 1;
		padding: 1.5rem;
		overflow-y: auto;
	}
</style>
