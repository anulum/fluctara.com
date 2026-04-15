<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CCW Auth Entrypoint
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import LoginForm from '$lib/components/auth/LoginForm.svelte';
	import RegisterForm from '$lib/components/auth/RegisterForm.svelte';
	import { auth } from '$lib/stores/auth.svelte';

	type AuthMode = 'login' | 'register';

	interface Props {
		mode?: AuthMode;
	}

	let { mode = 'login' }: Props = $props();

	const modeMeta = {
		login: {
			kicker: 'Operator return',
			title: 'Access the CCW workspace',
			copy: 'Resume active sessions, device monitoring, and specialist surfaces from a single operator-grade entrypoint.'
		},
		register: {
			kicker: 'Operator onboarding',
			title: 'Create your CCW access profile',
			copy: 'Open a new operator account and step directly into the workspace, onboarding, and dedicated specialist routes.'
		}
	} as const;

	const features = [
		{
			title: 'Operator workspace',
			copy: 'Direct access to the rebuilt CCW shell instead of the old dashboard-first entry path.'
		},
		{
			title: 'Specialist surfaces',
			copy: 'Atlas, biofeedback, biometric dashboard, Lazarus, and multiperson surfaces remain first-class destinations.'
		},
		{
			title: 'Runtime continuity',
			copy: 'The new parity path keeps auth, tier, and workspace boot under one coherent access surface.'
		}
	] as const;

	onMount(() => {
		auth.init();
		if (auth.isAuthenticated) {
			goto('/app');
		}
	});

	function openTab(nextMode: AuthMode) {
		if (mode === nextMode) return;
		goto(`/auth?tab=${nextMode}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
</script>

<div class="auth-entrypoint" data-test="auth-entrypoint">
	<section class="brand-panel" aria-labelledby="auth-brand-title">
		<div class="brand-card">
			<div class="brand-mark">CCW</div>
			<p class="eyebrow">{modeMeta[mode].kicker}</p>
			<h1 id="auth-brand-title">{modeMeta[mode].title}</h1>
			<p class="lede">{modeMeta[mode].copy}</p>
		</div>

		<div class="feature-list" aria-label="CCW access capabilities">
			{#each features as feature}
				<article class="feature-card">
					<strong>{feature.title}</strong>
					<p>{feature.copy}</p>
				</article>
			{/each}
		</div>
	</section>

	<section class="auth-panel" aria-label="Authentication panel">
		<div class="auth-shell">
			<div class="auth-tabs" role="tablist" aria-label="Authentication mode">
				<button
					type="button"
					role="tab"
					class="auth-tab"
					class:active={mode === 'login'}
					aria-selected={mode === 'login'}
					data-test="auth-tab-login"
					onclick={() => openTab('login')}
				>
					Log in
				</button>
				<button
					type="button"
					role="tab"
					class="auth-tab"
					class:active={mode === 'register'}
					aria-selected={mode === 'register'}
					data-test="auth-tab-register"
					onclick={() => openTab('register')}
				>
					Create account
				</button>
			</div>

			<div class="form-panel">
				{#if mode === 'login'}
					<LoginForm alternateHref="/auth?tab=register" />
				{:else}
					<RegisterForm alternateHref="/auth?tab=login" />
				{/if}
			</div>
		</div>
	</section>
</div>

<style>
	.auth-entrypoint {
		min-height: 100vh;
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(22rem, 32rem);
		background:
			radial-gradient(circle at top left, rgba(0, 212, 255, 0.12), transparent 24%),
			radial-gradient(circle at bottom right, rgba(124, 58, 237, 0.1), transparent 22%),
			linear-gradient(180deg, #08111f, #050812);
	}

	.brand-panel {
		padding: 4rem clamp(1.5rem, 3vw, 3.75rem);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 2rem;
		border-right: 1px solid rgba(255, 255, 255, 0.07);
	}

	.brand-card {
		max-width: 40rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.brand-mark {
		width: 4.25rem;
		height: 4.25rem;
		display: grid;
		place-items: center;
		border-radius: 1.35rem;
		background: linear-gradient(135deg, var(--accent-cyan), rgba(124, 58, 237, 0.95));
		color: #05101b;
		font-weight: 800;
		letter-spacing: 0.12em;
		box-shadow: 0 0 32px rgba(0, 212, 255, 0.18);
	}

	.eyebrow {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	h1 {
		font-size: clamp(2.4rem, 5vw, 4.25rem);
		line-height: 0.98;
		letter-spacing: -0.03em;
		max-width: 10ch;
	}

	.lede,
	.feature-card p {
		color: var(--text-secondary);
		line-height: 1.6;
	}

	.feature-list {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem;
	}

	.feature-card {
		padding: 1rem;
		border-radius: 1.25rem;
		background: rgba(10, 16, 28, 0.7);
		border: 1px solid rgba(255, 255, 255, 0.08);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.feature-card strong {
		font-size: 0.95rem;
	}

	.auth-panel {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2rem 1.5rem;
	}

	.auth-shell {
		width: 100%;
		max-width: 26rem;
		padding: 1.25rem;
		border-radius: 1.6rem;
		border: 1px solid rgba(255, 255, 255, 0.08);
		background: rgba(8, 12, 20, 0.88);
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28);
	}

	.auth-tabs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem;
		padding: 0.35rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.04);
		margin-bottom: 1.15rem;
	}

	.auth-tab {
		padding: 0.8rem 1rem;
		border-radius: 999px;
		border: none;
		background: transparent;
		color: var(--text-secondary);
		font-weight: 600;
	}

	.auth-tab.active {
		background: linear-gradient(135deg, rgba(0, 212, 255, 0.18), rgba(124, 58, 237, 0.16));
		color: var(--text-primary);
		box-shadow: inset 0 0 0 1px rgba(0, 212, 255, 0.18);
	}

	.form-panel {
		padding: 0.5rem;
	}

	@media (max-width: 1080px) {
		.auth-entrypoint {
			grid-template-columns: 1fr;
		}

		.brand-panel {
			border-right: none;
			border-bottom: 1px solid rgba(255, 255, 255, 0.07);
		}
	}

	@media (max-width: 720px) {
		.brand-panel {
			padding: 2rem 1.25rem 1.5rem;
		}

		.feature-list {
			grid-template-columns: 1fr;
		}

		.auth-panel {
			padding: 1.25rem 1rem 2rem;
		}
	}
</style>
