<script lang="ts">
	import Nav from '$lib/components/layout/Nav.svelte';
	import RegisterForm from '$lib/components/auth/RegisterForm.svelte';
</script>

<svelte:head>
	<title>Create account — Fluctara</title>
</svelte:head>

<Nav />

<div class="auth-page">
	<RegisterForm />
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
