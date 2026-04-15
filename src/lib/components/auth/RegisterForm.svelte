<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Register Form Component
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { authApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { ApiClientError } from '$lib/api/client';

	interface Props {
		alternateHref?: string;
		alternateLabel?: string;
		alternatePrompt?: string;
		title?: string;
		successPath?: string;
	}

	let {
		alternateHref = '/auth?tab=login',
		alternateLabel = 'Log in',
		alternatePrompt = 'Already have an account?',
		title = 'Create account',
		successPath = '/app'
	}: Props = $props();

	let email = $state('');
	let displayName = $state('');
	let password = $state('');
	let loading = $state(false);
	let error = $state('');

	async function submit(e: Event) {
		e.preventDefault();
		error = '';
		loading = true;
		try {
			const data = await authApi.register(email, password, displayName);
			auth.setSession(data);
			addToast('Account created', 'success');
			goto(successPath);
		} catch (err) {
			error = err instanceof ApiClientError ? err.detail : 'Connection failed';
		} finally {
			loading = false;
		}
	}
</script>

<form onsubmit={submit}>
	<h2>{title}</h2>

	{#if error}
		<div class="form-error">{error}</div>
	{/if}

	<Input label="Display name" bind:value={displayName} placeholder="Your name" required />
	<Input label="Email" type="email" bind:value={email} placeholder="you@example.com" required />
	<Input label="Password" type="password" bind:value={password} placeholder="Min 8 characters" minlength={8} required />

	<Button type="submit" {loading}>Create account</Button>

	<p class="alt">
		{alternatePrompt} <a href={alternateHref}>{alternateLabel}</a>
	</p>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		width: 100%;
		max-width: 380px;
	}

	h2 {
		font-size: 1.5rem;
		font-weight: 600;
		text-align: center;
	}

	.form-error {
		padding: 0.625rem 0.875rem;
		background: rgba(239, 68, 68, 0.1);
		border: 1px solid var(--accent-red);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		color: var(--accent-red);
	}

	.alt {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		text-align: center;
	}
</style>
