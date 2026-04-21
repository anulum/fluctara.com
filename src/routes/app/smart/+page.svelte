<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Smart Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { intelligenceApi, advancedAiApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { intelligenceFamilyLinks } from '$lib/ccw/core/navigation/families';

	let recommendations = $state<Record<string, unknown>[]>([]);
	let patterns = $state<Record<string, unknown> | null>(null);
	let styles = $state<string[]>([]);
	let biorhythm = $state<Record<string, unknown> | null>(null);
	let optimizer = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let goal = $state('relaxation');
	let biometricState = $state('{"heart_rate":72,"hrv":58}');
	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			intelligenceApi.recommend().then((data) => { recommendations = data; }),
			advancedAiApi.coachStyles().then((data) => { styles = data; }),
			userId ? advancedAiApi.learnPatterns(userId).then((data) => { patterns = data; }) : Promise.resolve(),
			userId ? advancedAiApi.biorhythm(userId).then((data) => { biorhythm = data; }) : Promise.resolve()
		]);
		loading = false;
	});

	async function optimize() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to run optimisation', 'info');
			return;
		}

		try {
			const parsed = JSON.parse(biometricState);
			optimizer = await intelligenceApi.optimize(userId, goal);
			await advancedAiApi.recommend({ user_id: userId, goal, biometric_state: parsed });
			addToast('Smart optimisation run', 'success');
		} catch {
			addToast('Smart optimisation failed', 'error');
		}
	}
</script>

<svelte:head>
	<title>Smart — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Smart</p>
			<h1>Smart guidance</h1>
			<p class="lede">This hub ties together intelligence, AI coach, and adaptive optimisation surfaces.</p>
			<div class="quick-links">
				{#each intelligenceFamilyLinks as station}
					<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
				{/each}
				<a href="/app/personalization"><Button variant="ghost" size="sm">Personalisation</Button></a>
				<a href="/app/reporting"><Button variant="ghost" size="sm">Reporting</Button></a>
				<a href="/app/profile"><Button variant="ghost" size="sm">Profile</Button></a>
				<a href="/app/settings"><Button variant="ghost" size="sm">Settings</Button></a>
				<a href="/app/billing"><Button variant="ghost" size="sm">Billing</Button></a>
				<a href="/app/research"><Button variant="ghost" size="sm">Research</Button></a>
				<a href="/app/education"><Button variant="ghost" size="sm">Learn</Button></a>
				<a href="/app/discoveries"><Button variant="ghost" size="sm">Discoveries</Button></a>
				<a href="/app/favorites"><Button variant="ghost" size="sm">Favorites</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/ai"><Button variant="primary">Open AI coach</Button></a>
			<a href="/app/ai-gen"><Button variant="secondary">Open AI generator</Button></a>
			<a href="/app/wellness"><Button variant="secondary">Open wellness</Button></a>
			<a href="/app/protocols"><Button variant="ghost">Protocols</Button></a>
			<a href="/app/protocolgen"><Button variant="ghost">Protocol Generator</Button></a>
			<a href="/app/therapy"><Button variant="ghost">Therapy</Button></a>
			<a href="/app/biometrics"><Button variant="ghost">Biometrics</Button></a>
			<a href="/app/cgm"><Button variant="ghost">CGM</Button></a>
			<a href="/app/personalization"><Button variant="ghost">Personalisation</Button></a>
			<a href="/app/analytics"><Button variant="ghost">Analytics</Button></a>
			<a href="/app/profile"><Button variant="ghost">Profile</Button></a>
			<a href="/app/settings"><Button variant="ghost">Settings</Button></a>
			<a href="/app/billing"><Button variant="ghost">Billing</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Recommendations</p>
					<h2>{recommendations.length}</h2>
					<p>Live intelligence recommendations from the backend.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Patterns</p>
					<h2>{patterns ? 'Loaded' : 'Unavailable'}</h2>
					<p>{patterns ? 'Pattern learning data is available.' : 'No learned patterns returned yet.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Coach styles</p>
					<h2>{styles.length}</h2>
					<p>Available AI coach styles from the runtime.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Biorhythm</p>
					<h2>{biorhythm ? 'Loaded' : 'Unavailable'}</h2>
					<p>{biorhythm ? 'Biorhythm forecast data is available.' : 'No biorhythm payload returned.'}</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Run optimisation</h2>
			<Card>
				<div class="form">
					<Input label="Goal" bind:value={goal} placeholder="relaxation" />
					<Input label="Biometric state JSON" bind:value={biometricState} />
					<Button variant="primary" onclick={optimize}>Run optimizer</Button>
				</div>
			</Card>
		</section>

		{#if optimizer}
			<section class="block">
				<h2>Optimizer result</h2>
				<Card>
					<div class="payload">
						{#each Object.entries(optimizer).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<section class="block">
			<h2>Coach styles</h2>
			<Card>
				<div class="payload">
					{#each styles as style}
						<div class="row">
							<span>Style</span>
							<span>{style}</span>
						</div>
					{/each}
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Raw payloads</h2>
			<div class="grid">
				<Card>
					<div class="payload">
						<p class="eyebrow">Recommendations</p>
						{#each recommendations.slice(0, 4) as rec}
							<div class="row">
								<span>{String(rec.protocol_id ?? rec.title ?? 'item')}</span>
								<span>{String(rec.reason ?? rec.description ?? '')}</span>
							</div>
						{/each}
					</div>
				</Card>
				<Card>
					<div class="payload">
						<p class="eyebrow">Patterns</p>
						{#if patterns}
							{#each Object.entries(patterns).slice(0, 8) as [key, value]}
								<div class="row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
								</div>
							{/each}
						{/if}
					</div>
				</Card>
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1000px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.form, .payload { padding: 1rem; display: grid; gap: 0.75rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { color: var(--text-secondary); text-align: right; overflow-wrap: anywhere; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.row { flex-direction: column; gap: 0.25rem; }
		.row span:last-child { text-align: left; }
	}
</style>
