<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Personalisation (profile, questionnaires, personalize, contraindications)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { personalizationApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import {
		rankRecommendations,
		summariseContraindications
	} from '$lib/ccw/runtime/personalization/personalize';

	const relatedSurfaces = [
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/reporting', label: 'Reporting' },
		{ href: '/app/research', label: 'Research' },
		{ href: '/app/studies', label: 'Studies' },
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
	{ href: '/app/temporal', label: 'Temporal Intelligence' },
	{ href: '/app/predictive', label: 'Predictive Health' },
	{ href: '/app/spaceweather', label: 'Space Weather' },
	{ href: '/app/breathpacer', label: 'Breath Pacer' },
	{ href: '/app/monitor', label: 'Continuous Monitor' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' },
] as const;

	let questionnaires = $state<Record<string, unknown>[]>([]);
	let recommendations = $state<Record<string, unknown>[]>([]);
	let contraindications = $state<Record<string, unknown>[] | null>(null);
	let loading = $state(true);
	let personalising = $state(false);

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			personalizationApi.questionnaires().then(q => {
				const d = q as unknown as Record<string, unknown>;
				questionnaires = (d.questionnaires ?? q) as Record<string, unknown>[];
			}),
			userId ? personalizationApi.recommend(userId).then(r => {
				const d = r as unknown as Record<string, unknown>;
				recommendations = (d.recommendations ?? r) as Record<string, unknown>[];
			}) : Promise.resolve(),
			personalizationApi.contraindications().then(c => { contraindications = c; }),
		]);
		loading = false;
	});

	async function personalize() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to personalize your profile', 'info');
			return;
		}
		personalising = true;
		try {
			await personalizationApi.personalize(userId, { goal: 'optimize' });
			const r = await personalizationApi.recommend(userId);
			const d = r as unknown as Record<string, unknown>;
			recommendations = (d.recommendations ?? r) as Record<string, unknown>[];
			addToast('Personalisation complete', 'success');
		} catch { addToast('Personalisation failed', 'error'); }
		personalising = false;
	}

	async function validate() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to validate your profile', 'info');
			return;
		}
		try {
			await personalizationApi.validate(userId);
			addToast('Profile validated', 'info');
		} catch { addToast('Validation failed', 'error'); }
	}

	let contraindicationSummary = $derived(
		summariseContraindications(contraindications as unknown as Record<string, unknown> | null)
	);
	let rankedRecommendations = $derived(rankRecommendations(recommendations));
	const VERDICT_VARIANT: Record<'safe' | 'caution' | 'blocked', 'success' | 'warning' | 'danger'> = {
		safe: 'success',
		caution: 'warning',
		blocked: 'danger'
	};
</script>

<svelte:head><title>Personalisation — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Personalisation</h2>
			<p class="subtitle">Adaptive profiles, questionnaires, and personalised protocol recommendations</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={personalize} loading={personalising}>Personalise</Button>
			<Button variant="secondary" size="sm" onclick={validate}>Validate</Button>
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<!-- Questionnaires -->
			<section>
				<h3>Questionnaires ({questionnaires.length})</h3>
				{#if questionnaires.length > 0}
					{#each questionnaires as q}
						<Card>
							<div class="q-card">
								<strong>{q.name ?? q.template_id ?? '—'}</strong>
								<p class="meta">{q.description ?? ''}</p>
								<Badge>{q.category ?? q.type ?? 'survey'}</Badge>
							</div>
						</Card>
					{/each}
				{:else}
					<p class="empty">No questionnaires available.</p>
				{/if}
			</section>

			<!-- Recommendations -->
			<section>
				<h3>Recommendations</h3>
				{#if rankedRecommendations.length > 0}
					{#each rankedRecommendations.slice(0, 6) as rec}
						<Card>
							<div class="rec-card">
								<div class="rec-head">
									<strong>{rec.name ?? rec.id}</strong>
									<span class="confidence">{rec.confidencePct.toFixed(0)}%</span>
								</div>
								<p class="meta">{rec.reason ?? ''}</p>
								{#if rec.category}
									<Badge>{rec.category}</Badge>
								{/if}
							</div>
						</Card>
					{/each}
				{:else}
					<p class="empty">Click Personalise to generate recommendations.</p>
				{/if}
			</section>
		</div>

		<!-- Contraindications -->
		{#if contraindications}
			<section>
				<div class="section-head">
					<h3>Safety verdict</h3>
					<Badge variant={VERDICT_VARIANT[contraindicationSummary.verdict]}>{contraindicationSummary.verdict}</Badge>
				</div>
				<Card>
					<div class="contra-panel">
						<div class="contra-summary">
							<span>{contraindicationSummary.flaggedCount} of {contraindicationSummary.total} flagged</span>
							{#if contraindicationSummary.criticalFlags.length > 0}
								<span class="contra-crit">{contraindicationSummary.criticalFlags.length} critical</span>
							{/if}
							{#if contraindicationSummary.cautionFlags.length > 0}
								<span class="contra-warn">{contraindicationSummary.cautionFlags.length} caution</span>
							{/if}
						</div>
						{#each contraindicationSummary.flags as flag}
							<div class="contra-row">
								<span>{flag.key.replace(/_/g, ' ')}</span>
								<Badge variant={flag.flagged ? (flag.severity === 'critical' ? 'danger' : 'warning') : 'success'}>
									{flag.flagged ? flag.severity : 'clear'}
								</Badge>
							</div>
							{#if flag.advice}
								<p class="contra-advice">{flag.advice}</p>
							{/if}
						{/each}
					</div>
				</Card>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.q-card, .rec-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.q-card strong, .rec-card strong { font-size: 0.875rem; text-transform: capitalize; }
	.confidence { font-size: 0.75rem; color: var(--accent-cyan); font-weight: 600; }
	.rec-head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
	.section-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 0.75rem; }
	.section-head h3 { margin: 0; }
	.contra-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.contra-summary { display: flex; gap: 0.75rem; font-size: 0.78rem; color: var(--text-muted); font-family: monospace; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border); }
	.contra-crit { color: #fca5a5; }
	.contra-warn { color: #fcd34d; }
	.contra-advice { font-size: 0.76rem; color: var(--text-secondary); margin: 0.15rem 0 0.35rem 0; font-style: italic; line-height: 1.4; }
	.contra-row { display: flex; justify-content: space-between; align-items: center; text-transform: capitalize; font-size: 0.875rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
