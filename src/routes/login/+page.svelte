<script lang="ts">
	import Nav from '$lib/components/layout/Nav.svelte';
	import LoginForm from '$lib/components/auth/LoginForm.svelte';
</script>

<svelte:head>
	<title>Log in — Fluctara</title>
</svelte:head>

<Nav />

<div class="auth-page">
	<LoginForm />
</div>

<style>
	.auth-page {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 5rem 1rem 2rem;
	}
</style>
