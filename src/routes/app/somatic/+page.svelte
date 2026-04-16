<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Somatic Routing & Haptic Control
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { somaticApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let nodes = $state<any[]>([]);
	let devices = $state<string[]>([]);
	let loading = $state(true);
	let testFrequency = $state(10.0);
	let testIntensity = $state(0.5);
	const relatedStations = [
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/cgp', label: 'Cosmogram' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/vibrana', label: 'VIBRANA' },
		{ href: '/app/xr', label: 'WebXR' },
		{ href: '/app/clinical', label: 'Clinical' },
		{ href: '/app/alerts', label: 'Alerts' }
	] as const;

	onMount(async () => {
		try {
			const [status, mapping] = await Promise.all([
				somaticApi.status(),
				somaticApi.mapping([10.0, 40.0, 136.1, 528.0])
			]);
			devices = status.supported_devices;
			nodes = mapping.nodes;
		} catch {
			addToast('Failed to initialize somatic system', 'error');
		} finally {
			loading = false;
		}
	});

	async function runTestPattern(pattern: string) {
		try {
			await somaticApi.pattern(pattern, testFrequency, testIntensity);
			addToast(`Haptic test pattern: ${pattern}`, 'success');
		} catch {
			addToast('Test pattern failed', 'error');
		}
	}
</script>

<svelte:head><title>Somatic Routing — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<header>
		<h2>Full-Body Somatic Routing</h2>
		<p class="subtitle">Direct nervous system stimulation via haptic suits and acoustic transducers</p>
		<div class="top-actions">
			<a href="/app/devices"><Button size="sm" variant="secondary">Devices</Button></a>
			<a href="/app/biometrics"><Button size="sm" variant="ghost">Biometrics</Button></a>
			{#each relatedStations as station}
				<a href={station.href}><Button size="sm" variant="ghost">{station.label}</Button></a>
			{/each}
			<a href="/app/monitor"><Button size="sm" variant="ghost">Monitor</Button></a>
			<a href="/app/breathpacer"><Button size="sm" variant="ghost">Breath Pacer</Button></a>
		</div>
	</header>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="layout">
			<div class="side-panel">
				<Card>
					<div class="panel">
						<h3>Supported Hardware</h3>
						<div class="device-list">
							{#each devices as dev}
								<div class="device-item">
									<span class="dot"></span>
									<span>{dev}</span>
								</div>
							{/each}
						</div>
					</div>
				</Card>

				<Card>
					<div class="panel">
						<h3>System Test</h3>
						<div class="field">
							<label for="freq">Frequency (Hz)</label>
							<input id="freq" type="number" bind:value={testFrequency} min="0.1" max="1000" step="0.1" />
						</div>
						<div class="field">
							<label for="int">Intensity</label>
							<input id="int" type="range" bind:value={testIntensity} min="0" max="1" step="0.01" />
						</div>
						<div class="btn-grid">
							<Button size="sm" onclick={() => runTestPattern('sine')}>Sine</Button>
							<Button size="sm" onclick={() => runTestPattern('pulse')}>Pulse</Button>
							<Button size="sm" onclick={() => runTestPattern('wave')}>Wave</Button>
							<Button size="sm" onclick={() => runTestPattern('impulse')}>Impulse</Button>
						</div>
					</div>
				</Card>
			</div>

			<div class="main-panel">
				<Card>
					<div class="panel">
						<h3>Somatic Node Mapping (TCM/Metatron)</h3>
						<div class="node-grid">
							{#each nodes as node}
								<div class="node-box" style:opacity={0.3 + node.intensity * 0.7}>
									<div class="node-index">{node.index}</div>
									<div class="node-label">{node.label.replace(/_/g, ' ')}</div>
									<div class="node-int">{(node.intensity * 100).toFixed(0)}%</div>
								</div>
							{/each}
						</div>
					</div>
				</Card>
			</div>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 1100px; }
	header { margin-bottom: 1.5rem; }
	h2 { font-size: 1.5rem; font-weight: 700; color: var(--accent-cyan); margin: 0; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }

	.layout { display: grid; grid-template-columns: 300px 1fr; gap: 1.5rem; }
	.panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
	h3 { font-size: 0.875rem; font-weight: 600; text-transform: uppercase; color: var(--text-muted); margin: 0; }

	.device-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.device-item { display: flex; align-items: center; gap: 0.75rem; font-size: 0.875rem; color: var(--text-primary); }
	.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent-cyan); box-shadow: 0 0 8px var(--accent-cyan); }

	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	label { font-size: 0.75rem; color: var(--text-secondary); }
	input[type="number"] { background: var(--bg-primary); border: 1px solid var(--border); color: var(--text-primary); padding: 0.375rem; border-radius: var(--radius-sm); font-size: 0.875rem; }
	
	.btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }

	.node-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.75rem; }
	.node-box { background: var(--bg-primary); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 0.75rem; display: flex; flex-direction: column; align-items: center; gap: 0.25rem; transition: opacity 0.3s ease; }
	.node-index { font-size: 0.625rem; font-family: monospace; color: var(--text-muted); }
	.node-label { font-size: 0.75rem; font-weight: 600; text-align: center; height: 2.5rem; display: flex; align-items: center; }
	.node-int { font-size: 0.875rem; font-weight: 700; color: var(--accent-cyan); }

	.center { display: flex; justify-content: center; padding: 4rem; }

	@media (max-width: 800px) { .layout { grid-template-columns: 1fr; } }
</style>
