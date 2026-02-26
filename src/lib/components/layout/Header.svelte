<script lang="ts">
	import { auth } from '$lib/stores/auth.svelte';
	import { goto } from '$app/navigation';

	function logout() {
		auth.logout();
		goto('/login');
	}
</script>

<header class="header">
	<div class="spacer"></div>
	<div class="user-area">
		{#if auth.user}
			<span class="name">{auth.user.display_name}</span>
		{/if}
		<button class="logout" onclick={logout}>Log out</button>
	</div>
</header>

<style>
	.header {
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 1.5rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg-primary);
	}

	.spacer { flex: 1; }

	.user-area {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.name {
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.logout {
		background: none;
		border: 1px solid var(--border);
		color: var(--text-secondary);
		padding: 0.3rem 0.75rem;
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		transition: all var(--transition-fast);
	}

	.logout:hover {
		border-color: var(--accent-red);
		color: var(--accent-red);
	}
</style>
