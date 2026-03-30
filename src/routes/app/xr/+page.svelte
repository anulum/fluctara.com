<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — WebXR Page
-->
<script lang="ts">
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
</script>

<svelte:head><title>WebXR — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>WebXR</h2>
	<p class="subtitle">Immersive VR entrainment environments with spatial audio</p>

	<div class="env-grid">
		{#each ['Forest Clearing', 'Ocean Shore', 'Mountain Peak', 'Cosmic Void', 'Temple Interior', 'Crystal Cave'] as env}
			<Card hover>
				<div class="env-card">
					<div class="env-preview"></div>
					<strong>{env}</strong>
					<p class="meta">Spatial audio + biometric feedback</p>
					<Badge>VR Ready</Badge>
				</div>
			</Card>
		{/each}
	</div>

	<Card>
		<div class="xr-info">
			<h3>Requirements</h3>
			<ul>
				<li>WebXR-compatible browser (Chrome, Edge)</li>
				<li>VR headset (Quest, Vive, Index) or passthrough AR</li>
				<li>Connected EEG device for real-time biofeedback</li>
			</ul>
			<p class="note">WebXR sessions integrate with the entrainment engine for spatially-aware audio rendering.</p>
		</div>
	</Card>
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.env-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; margin-bottom: 2rem; }
	.env-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.env-preview { height: 80px; background: linear-gradient(135deg, var(--bg-secondary), var(--bg-card)); border-radius: var(--radius-md); }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.xr-info { padding: 1.25rem; }
	.xr-info ul { padding-left: 1.25rem; font-size: 0.875rem; color: var(--text-secondary); }
	.xr-info li { margin-bottom: 0.375rem; }
	.note { font-size: 0.8125rem; color: var(--text-muted); margin-top: 0.75rem; }
</style>
