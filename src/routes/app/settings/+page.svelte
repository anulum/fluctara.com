<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Settings Page
-->
<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import ApiUrlField from '$lib/components/settings/ApiUrlField.svelte';
	import AudioOutputPicker from '$lib/components/settings/AudioOutputPicker.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { settings } from '$lib/stores/settings.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { i18n } from '$lib/stores/i18n.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { addToast } from '$lib/stores/toast.svelte';

	function resetSettings() {
		settings.reset();
		addToast('Settings reset to defaults', 'info');
	}

	function changeLocale(e: Event) {
		const code = (e.target as HTMLSelectElement).value;
		i18n.setLocale(code);
		addToast(`Language: ${i18n.locales.find(l => l.code === code)?.name ?? code}`, 'info');
	}
</script>

<svelte:head>
	<title>Settings — Fluctara</title>
</svelte:head>

<div class="page">
	<h2>Settings</h2>

	<div class="sections">
		<Card>
			<h3>Account</h3>
			{#if auth.user}
				<dl>
					<dt>Email</dt><dd>{auth.user.email}</dd>
					<dt>Name</dt><dd>{auth.user.display_name}</dd>
				</dl>
			{/if}
		</Card>

		<Card>
			<h3>Language</h3>
			<div class="lang-select">
				<select onchange={changeLocale} value={i18n.locale}>
					{#each i18n.locales as loc}
						<option value={loc.code}>{loc.name}</option>
					{/each}
				</select>
			</div>
		</Card>

		<Card>
			<h3>Tier</h3>
			<dl>
				<dt>Current</dt><dd>{tier.current.charAt(0).toUpperCase() + tier.current.slice(1)}</dd>
			</dl>
			<a href="/app/billing" class="upgrade-link">Manage subscription</a>
		</Card>

		<Card>
			<h3>Connection</h3>
			<ApiUrlField />
		</Card>

		<Card>
			<h3>Audio</h3>
			<AudioOutputPicker />
		</Card>

		<Card>
			<h3>Advanced</h3>
			<Button variant="secondary" size="sm" onclick={resetSettings}>Reset all settings</Button>
		</Card>
	</div>
</div>

<style>
	.page { max-width: 600px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 1.5rem; }

	.sections {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	h3 {
		font-size: 0.9375rem;
		font-weight: 600;
		margin-bottom: 1rem;
	}

	dl {
		display: grid;
		grid-template-columns: 80px 1fr;
		gap: 0.5rem;
	}

	dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; }

	.lang-select select {
		padding: 0.375rem 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-primary);
		color: var(--text-primary);
		font-size: 0.875rem;
		width: 100%;
		max-width: 280px;
	}

	.upgrade-link {
		display: inline-block;
		margin-top: 0.5rem;
		font-size: 0.8125rem;
		color: var(--accent-cyan);
	}
</style>
