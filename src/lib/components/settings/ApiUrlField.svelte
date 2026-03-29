<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — API URL Field Component
-->
<script lang="ts">
	import Input from '$lib/components/ui/Input.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { settings } from '$lib/stores/settings.svelte';
	import { healthApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';

	let url = $state(settings.apiUrl);
	let testing = $state(false);
	let status = $state<'idle' | 'ok' | 'error'>('idle');

	function save() {
		settings.apiUrl = url;
		addToast('API URL updated', 'success');
		status = 'idle';
	}

	async function test() {
		testing = true;
		status = 'idle';
		try {
			await healthApi.check();
			status = 'ok';
		} catch {
			status = 'error';
		}
		testing = false;
	}
</script>

<div class="field">
	<Input label="API URL" bind:value={url} placeholder="http://localhost:8000" />
	<div class="actions">
		<Button variant="secondary" size="sm" onclick={test} loading={testing}>Test</Button>
		<Button size="sm" onclick={save}>Save</Button>
		{#if status === 'ok'}
			<span class="ok">Connected</span>
		{:else if status === 'error'}
			<span class="err">Unreachable</span>
		{/if}
	</div>
</div>

<style>
	.field { display: flex; flex-direction: column; gap: 0.75rem; }

	.actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.ok { font-size: 0.8125rem; color: var(--accent-green); }
	.err { font-size: 0.8125rem; color: var(--accent-red); }
</style>
