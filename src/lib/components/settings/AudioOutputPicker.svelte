<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Audio Output Picker Component
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { settings } from '$lib/stores/settings.svelte';

	let devices = $state<MediaDeviceInfo[]>([]);

	onMount(async () => {
		try {
			const all = await navigator.mediaDevices.enumerateDevices();
			devices = all.filter(d => d.kind === 'audiooutput');
		} catch { /* permission denied or no devices */ }
	});

	function onChange(e: Event) {
		settings.audioOutputId = (e.target as HTMLSelectElement).value;
	}
</script>

<label class="picker">
	<span class="label">Audio Output</span>
	{#if devices.length === 0}
		<span class="hint">Default output (no enumeration available)</span>
	{:else}
		<select class="select" value={settings.audioOutputId} onchange={onChange}>
			<option value="">System default</option>
			{#each devices as d}
				<option value={d.deviceId}>{d.label || d.deviceId.slice(0, 12)}</option>
			{/each}
		</select>
	{/if}
</label>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--text-secondary);
	}

	.hint {
		font-size: 0.8125rem;
		color: var(--text-muted);
	}

	.select {
		padding: 0.5rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		color: var(--text-primary);
	}

	.select:focus {
		outline: none;
		border-color: var(--accent-cyan);
	}
</style>
