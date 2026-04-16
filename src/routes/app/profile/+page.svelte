<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Profile Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { personalizationApi, profileApi, privacyApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let profileSections = $state<Record<string, unknown>[]>([]);
let adaptiveProfile = $state<Record<string, unknown> | null>(null);
let privacyConsent = $state<Record<string, unknown> | null>(null);
let loading = $state(true);
const relatedSurfaces = [
	{ href: '/app/settings', label: 'Settings' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/personalization', label: 'Personalisation' },
	{ href: '/app/smart', label: 'Smart' },
	{ href: '/app/ai', label: 'AI Coach' },
	{ href: '/app/wellness', label: 'Wellness AI' },
	{ href: '/app/analytics', label: 'Analytics' },
	{ href: '/app/billing', label: 'Billing' },
	{ href: '/app/profile-transfer', label: 'Profile Transfer' },
	{ href: '/app/privacy', label: 'Privacy' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
] as const;

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) {
			loading = false;
			return;
		}

		await Promise.allSettled([
			profileApi.sections().then((sections) => { profileSections = sections; }),
			personalizationApi.profile(userId).then((profile) => { adaptiveProfile = profile; }),
			privacyApi.consent(userId).then((consent) => { privacyConsent = consent; })
		]);
		loading = false;
	});
</script>

<svelte:head>
	<title>Profile — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone profile tab</p>
			<h1>Profile and personalization</h1>
			<p class="lede">The original profile surface now resolves into live profile, personalization, and privacy data.</p>
			<div class="quick-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant={surface.label === 'Analytics' ? 'secondary' : 'ghost'}>{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/settings"><Button variant="primary">Open settings</Button></a>
			<a href="/app/personalization"><Button variant="secondary">Open personalization</Button></a>
			<a href="/app/analytics"><Button variant="secondary">Open analytics</Button></a>
			<a href="/app/profile-transfer"><Button variant="secondary">Open profile transfer</Button></a>
			<a href="/app/privacy"><Button variant="secondary">Open privacy</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Account</p>
					<h2>{auth.user?.display_name ?? auth.user?.email ?? 'Signed in user'}</h2>
					<dl>
						<dt>User ID</dt><dd>{auth.user?.id ?? '—'}</dd>
						<dt>Email</dt><dd>{auth.user?.email ?? '—'}</dd>
					</dl>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Profile sections</p>
					<h2>{profileSections.length}</h2>
					<p>Backend profile sections returned by the CCW profile API.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Adaptive profile</p>
					<h2>{adaptiveProfile ? 'Loaded' : 'Unavailable'}</h2>
					<p>{adaptiveProfile ? 'Personalization profile data is available.' : 'No adaptive profile payload was returned.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Privacy</p>
					<h2>{privacyConsent ? 'Loaded' : 'Unavailable'}</h2>
					<p>{privacyConsent ? 'Consent state is available for the current user.' : 'No consent payload returned.'}</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Profile payload</h2>
			<Card>
				<div class="payload">
					{#if adaptiveProfile}
						{#each Object.entries(adaptiveProfile).slice(0, 12) as [key, val]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
							</div>
						{/each}
					{:else}
						<p class="muted">No profile payload available.</p>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Consent payload</h2>
			<Card>
				<div class="payload">
					{#if privacyConsent}
						{#each Object.entries(privacyConsent).slice(0, 12) as [key, val]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
							</div>
						{/each}
					{:else}
						<p class="muted">No consent data available.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 980px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	dl { margin: 0.5rem 0 0; display: grid; grid-template-columns: auto 1fr; gap: 0.3rem 0.75rem; font-size: 0.86rem; }
	dt { color: var(--text-muted); }
	dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.payload { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { color: var(--text-secondary); text-align: right; overflow-wrap: anywhere; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.quick-links { justify-content: flex-start; }
		.row { flex-direction: column; gap: 0.25rem; }
		.row span:last-child { text-align: left; }
	}
</style>
