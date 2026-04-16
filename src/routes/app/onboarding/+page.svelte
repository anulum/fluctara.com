<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Onboarding Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/stores/auth.svelte';
	import { onboarding } from '$lib/stores/onboarding.svelte';
	import { onboardingApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	const relatedSurfaces = [
		{ href: '/app/personalization', label: 'Personalisation' },
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/tenant', label: 'Tenant Console' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group Session' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
	] as const;

	let availableGoals = $state<Record<string, unknown>>({});
	let availableContra = $state<string[]>([]);
	let levels = $state<string[]>([]);
	let loading = $state(true);

	onMount(async () => {
		try {
			const [g, c, l] = await Promise.all([
				onboardingApi.goals(),
				onboardingApi.contraindications(),
				onboardingApi.experienceLevels()
			]);
			availableGoals = g;
			availableContra = c;
			levels = l;
		} catch {
			/* use defaults if API unreachable */
			availableGoals = { relax: {}, focus: {}, sleep: {}, meditate: {}, create: {} };
			availableContra = ['epilepsy', 'tinnitus', 'cardiac_device', 'pregnancy'];
			levels = ['beginner', 'intermediate', 'advanced'];
		}
		loading = false;
	});

	function toggleGoal(goal: string) {
		const goals = onboarding.state.goals.includes(goal)
			? onboarding.state.goals.filter((g) => g !== goal)
			: [...onboarding.state.goals, goal];
		onboarding.setGoals(goals);
	}

	function toggleContra(item: string) {
		const items = onboarding.state.contraindications.includes(item)
			? onboarding.state.contraindications.filter((c) => c !== item)
			: [...onboarding.state.contraindications, item];
		onboarding.setContraindications(items);
	}

	async function handleSubmit() {
		if (!auth.user) return;
		await onboarding.submit(auth.user.id);
	}

	function finish() {
		goto('/app/calibration');
	}

	const stepLabels = ['Goals', 'Profile', 'Safety', 'Ready'];
</script>

<svelte:head>
	<title>Get Started — Fluctara</title>
</svelte:head>

<div class="onboarding">
	<h2>Get Started with Fluctara</h2>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
	</div>

	<!-- Progress -->
	<div class="progress" role="progressbar" aria-valuenow={onboarding.step} aria-valuemin={0} aria-valuemax={3}>
		{#each stepLabels as label, i}
			<button
				class="step-dot"
				class:active={i === onboarding.step}
				class:done={i < onboarding.step}
				onclick={() => onboarding.goToStep(i)}
				aria-label="Step {i + 1}: {label}"
			>
				{#if i < onboarding.step}
					<span class="check" aria-hidden="true">&#10003;</span>
				{:else}
					{i + 1}
				{/if}
			</button>
			{#if i < stepLabels.length - 1}
				<div class="step-line" class:done={i < onboarding.step}></div>
			{/if}
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>

	<!-- Step 0: Goals -->
	{:else if onboarding.step === 0}
		<Card>
			<div class="step-content">
				<h3>What are your goals?</h3>
				<p class="hint">Select one or more areas you want to improve.</p>
				<div class="chip-grid" role="group" aria-label="Goal selection">
					{#each Object.keys(availableGoals) as goal}
						<button
							class="chip"
							class:selected={onboarding.state.goals.includes(goal)}
							onclick={() => toggleGoal(goal)}
							aria-pressed={onboarding.state.goals.includes(goal)}
						>
							{goal}
						</button>
					{/each}
				</div>
				<div class="actions">
					<Button
						variant="primary"
						disabled={onboarding.state.goals.length === 0}
						onclick={() => onboarding.nextStep()}
					>
						Continue
					</Button>
				</div>
			</div>
		</Card>

	<!-- Step 1: Experience -->
	{:else if onboarding.step === 1}
		<Card>
			<div class="step-content">
				<h3>Your experience level</h3>
				<p class="hint">How familiar are you with audio entrainment or brainwave training?</p>
				<div class="option-list" role="radiogroup" aria-label="Experience level">
					{#each levels as level}
						<button
							class="option"
							class:selected={onboarding.state.experience === level}
							onclick={() => onboarding.setExperience(level)}
							role="radio"
							aria-checked={onboarding.state.experience === level}
						>
							<span class="option-radio"></span>
							<span class="option-label">{level}</span>
						</button>
					{/each}
				</div>

				<label class="field-label">
					Age (optional)
					<input
						type="number"
						class="age-input"
						min="13"
						max="120"
						placeholder="—"
						value={onboarding.state.age ?? ''}
						oninput={(e) => {
							const v = (e.target as HTMLInputElement).value;
							onboarding.setAge(v ? parseInt(v) : null);
						}}
					/>
				</label>

				<label class="checkbox-row">
					<input
						type="checkbox"
						checked={onboarding.state.usesHeadphones}
						onchange={(e) => onboarding.setHeadphones((e.target as HTMLInputElement).checked)}
					/>
					I will use headphones during sessions
				</label>

				<div class="actions two">
					<Button variant="secondary" onclick={() => onboarding.prevStep()}>Back</Button>
					<Button variant="primary" onclick={() => onboarding.nextStep()}>Continue</Button>
				</div>
			</div>
		</Card>

	<!-- Step 2: Safety -->
	{:else if onboarding.step === 2}
		<Card>
			<div class="step-content">
				<h3>Safety screening</h3>
				<p class="hint">Do any of the following apply to you? Select all that apply, or skip if none.</p>
				<div class="chip-grid" role="group" aria-label="Contraindication selection">
					{#each availableContra as item}
						<button
							class="chip caution"
							class:selected={onboarding.state.contraindications.includes(item)}
							onclick={() => toggleContra(item)}
							aria-pressed={onboarding.state.contraindications.includes(item)}
						>
							{item.replace(/_/g, ' ')}
						</button>
					{/each}
				</div>

				<label class="checkbox-row">
					<input
						type="checkbox"
						checked={onboarding.state.acceptsTerms}
						onchange={(e) => onboarding.setTerms((e.target as HTMLInputElement).checked)}
					/>
					I understand that Fluctara is not a medical device and does not diagnose or treat conditions
				</label>

				<div class="actions two">
					<Button variant="secondary" onclick={() => onboarding.prevStep()}>Back</Button>
					<Button
						variant="primary"
						disabled={!onboarding.state.acceptsTerms || onboarding.submitting}
						loading={onboarding.submitting}
						onclick={handleSubmit}
					>
						{onboarding.submitting ? 'Processing…' : 'Complete Setup'}
					</Button>
				</div>

				{#if onboarding.error}
					<p class="error-msg">{onboarding.error}</p>
				{/if}
			</div>
		</Card>

	<!-- Step 3: Result -->
	{:else if onboarding.step === 3}
		<Card>
			<div class="step-content result">
				<div class="result-icon" aria-hidden="true">&#10003;</div>
				<h3>You're all set!</h3>
				<p class="hint">
					Based on your goals, we've configured your initial protocol recommendations.
					Next, let's calibrate your baseline so we can measure your entrainment response.
				</p>
				<div class="actions">
					<Button variant="primary" onclick={finish}>Start Calibration</Button>
					<Button variant="secondary" onclick={() => goto('/app')}>Skip for now</Button>
				</div>
			</div>
		</Card>
	{/if}
</div>

<style>
	.onboarding {
		max-width: 560px;
		margin: 0 auto;
	}

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		text-align: center;
		margin-bottom: 1.5rem;
	}

	.header-actions {
		display: flex;
		justify-content: center;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin-bottom: 1.25rem;
	}

	.progress {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0;
		margin-bottom: 2rem;
	}

	.step-dot {
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		border: 2px solid var(--border);
		background: var(--bg-card);
		color: var(--text-muted);
		font-size: 0.75rem;
		font-weight: 600;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: all var(--transition-fast);
	}

	.step-dot.active {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
	}

	.step-dot.done {
		border-color: var(--accent-green);
		background: var(--accent-green);
		color: var(--bg-primary);
	}

	.step-line {
		width: 3rem;
		height: 2px;
		background: var(--border);
		transition: background var(--transition-fast);
	}

	.step-line.done {
		background: var(--accent-green);
	}

	.step-content {
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	h3 {
		font-size: 1.125rem;
		font-weight: 600;
	}

	.hint {
		color: var(--text-secondary);
		font-size: 0.875rem;
	}

	.chip-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.chip {
		padding: 0.5rem 1rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: var(--bg-input);
		color: var(--text-secondary);
		font-size: 0.8125rem;
		cursor: pointer;
		text-transform: capitalize;
		transition: all var(--transition-fast);
	}

	.chip:hover {
		border-color: var(--accent-cyan);
		color: var(--text-primary);
	}

	.chip.selected {
		border-color: var(--accent-cyan);
		background: color-mix(in srgb, var(--accent-cyan) 15%, transparent);
		color: var(--accent-cyan);
	}

	.chip.caution.selected {
		border-color: var(--accent-amber);
		background: color-mix(in srgb, var(--accent-amber) 15%, transparent);
		color: var(--accent-amber);
	}

	.option-list {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.option {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-input);
		color: var(--text-secondary);
		cursor: pointer;
		text-transform: capitalize;
		transition: all var(--transition-fast);
	}

	.option:hover {
		border-color: var(--accent-cyan);
	}

	.option.selected {
		border-color: var(--accent-cyan);
		color: var(--text-primary);
	}

	.option-radio {
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		border: 2px solid var(--border);
		transition: all var(--transition-fast);
	}

	.option.selected .option-radio {
		border-color: var(--accent-cyan);
		background: var(--accent-cyan);
		box-shadow: inset 0 0 0 3px var(--bg-input);
	}

	.field-label {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		font-size: 0.8125rem;
		color: var(--text-secondary);
	}

	.age-input {
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-input);
		color: var(--text-primary);
		font-size: 0.875rem;
		width: 6rem;
	}

	.checkbox-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.8125rem;
		color: var(--text-secondary);
		cursor: pointer;
	}

	.checkbox-row input[type='checkbox'] {
		accent-color: var(--accent-cyan);
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 0.5rem;
	}

	.actions.two {
		justify-content: space-between;
	}

	.result {
		text-align: center;
		align-items: center;
	}

	.result-icon {
		width: 3.5rem;
		height: 3.5rem;
		border-radius: 50%;
		background: var(--accent-green);
		color: var(--bg-primary);
		font-size: 1.5rem;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.error-msg {
		color: var(--accent-red);
		font-size: 0.8125rem;
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 3rem;
	}

	.check { font-size: 0.75rem; }

	@media (max-width: 480px) {
		.onboarding { padding: 0 0.5rem; }
		.step-line { width: 1.5rem; }
	}
</style>
