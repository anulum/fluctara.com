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
	import { onDestroy, onMount } from 'svelte';
	import { somaticApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { haptic } from '$lib/ccw/runtime/haptic/haptic-runtime.svelte';
	import type { HapticPatternKind } from '$lib/ccw/runtime/haptic/types';

	interface SomaticNode {
		index?: number;
		label?: string;
		intensity?: number;
	}

	let nodes = $state<SomaticNode[]>([]);
	let devices = $state<string[]>([]);
	let loading = $state(true);
	let testFrequency = $state(10.0);
	let testIntensity = $state(0.5);
	let testDurationSec = $state(2);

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
			// server offline — local haptic controls still work
		} finally {
			loading = false;
		}
	});

	onDestroy(() => {
		haptic.stop();
	});

	function runTestPattern(kind: HapticPatternKind) {
		haptic.start({
			kind,
			frequencyHz: testFrequency,
			intensity: testIntensity,
			durationSec: testDurationSec
		});
		// Fan out to the server for hardware suits that need remote routing.
		void somaticApi
			.pattern(kind, testFrequency, testIntensity)
			.catch(() => {
				// server offline — local vibration still fires
			});
		addToast(`Haptic pattern: ${kind}`, haptic.supported ? 'success' : 'info');
	}

	function stopHaptic() {
		haptic.stop();
	}

	function formatSequence(seq: ReadonlyArray<number>): string {
		if (seq.length === 0) return '—';
		const rounded = seq.slice(0, 16).map((ms) => Math.round(ms));
		const more = seq.length > 16 ? ` … +${seq.length - 16}` : '';
		return `[${rounded.join(', ')}${more}]`;
	}
</script>

<svelte:head><title>Somatic Routing — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<header>
			<h2>Full-Body Somatic Routing</h2>
			<p class="subtitle">
				Client-side haptic patterns driven by `navigator.vibrate`; server is called in
				parallel for remote hardware routing (suits, acoustic transducers).
			</p>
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
							<div class="panel-head">
								<h3>Local haptic</h3>
								<Badge variant={haptic.supported ? 'success' : 'warning'}>
									{haptic.supported ? 'navigator.vibrate' : 'unavailable'}
								</Badge>
							</div>
							<div class="field">
								<label for="freq">Frequency (Hz)</label>
								<input
									id="freq"
									type="number"
									bind:value={testFrequency}
									min="0.1"
									max="200"
									step="0.1"
								/>
							</div>
							<div class="field">
								<label for="int">Intensity</label>
								<input
									id="int"
									type="range"
									bind:value={testIntensity}
									min="0"
									max="1"
									step="0.01"
								/>
								<span class="value">{(testIntensity * 100).toFixed(0)}%</span>
							</div>
							<div class="field">
								<label for="dur">Duration (s)</label>
								<input
									id="dur"
									type="number"
									bind:value={testDurationSec}
									min="0.1"
									max="30"
									step="0.1"
								/>
							</div>
							<div class="btn-grid">
								<Button size="sm" onclick={() => runTestPattern('sine')}>
									{#snippet children()}Sine{/snippet}
								</Button>
								<Button size="sm" onclick={() => runTestPattern('pulse')}>
									{#snippet children()}Pulse{/snippet}
								</Button>
								<Button size="sm" onclick={() => runTestPattern('wave')}>
									{#snippet children()}Wave{/snippet}
								</Button>
								<Button size="sm" onclick={() => runTestPattern('impulse')}>
									{#snippet children()}Impulse{/snippet}
								</Button>
							</div>
							{#if haptic.active}
								<div class="active-row">
									<span class="state-val">
										{haptic.active.kind} · {haptic.active.frequencyHz.toFixed(1)} Hz ·
										{(haptic.active.intensity * 100).toFixed(0)}%
									</span>
									<span class="state-val">total {Math.round(haptic.totalSequenceMs)} ms</span>
									<Button size="sm" variant="ghost" onclick={stopHaptic}>
										{#snippet children()}Stop{/snippet}
									</Button>
								</div>
								<pre class="seq-preview">{formatSequence(haptic.lastSequence)}</pre>
							{/if}
						</div>
					</Card>

					<Card>
						<div class="panel">
							<h3>Supported hardware</h3>
							{#if devices.length === 0}
								<p class="empty">Server list unavailable — local vibration only.</p>
							{:else}
								<div class="device-list">
									{#each devices as dev}
										<div class="device-item">
											<span class="dot"></span>
											<span>{dev}</span>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					</Card>
				</div>

				<div class="main-panel">
					<Card>
						<div class="panel">
							<h3>Somatic node mapping</h3>
							{#if nodes.length === 0}
								<p class="empty">Server mapping unavailable.</p>
							{:else}
								<div class="node-grid">
									{#each nodes as node}
										<div class="node-box" style:opacity={0.3 + (node.intensity ?? 0) * 0.7}>
											<div class="node-index">{node.index}</div>
											<div class="node-label">
												{(node.label ?? '').replace(/_/g, ' ')}
											</div>
											<div class="node-int">
												{((node.intensity ?? 0) * 100).toFixed(0)}%
											</div>
										</div>
									{/each}
								</div>
							{/if}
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
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; max-width: 72ch; }
	.top-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }

	.layout { display: grid; grid-template-columns: 320px 1fr; gap: 1.5rem; }
	.side-panel { display: flex; flex-direction: column; gap: 1rem; }
	.panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.8rem; }
	.panel-head { display: flex; justify-content: space-between; align-items: center; }
	h3 { font-size: 0.875rem; font-weight: 600; text-transform: uppercase; color: var(--text-muted); margin: 0; }

	.device-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.device-item { display: flex; align-items: center; gap: 0.75rem; font-size: 0.875rem; color: var(--text-primary); }
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent-cyan);
		box-shadow: 0 0 8px var(--accent-cyan);
	}

	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	.field .value { font-size: 0.75rem; color: var(--text-muted); font-family: monospace; }
	label { font-size: 0.75rem; color: var(--text-secondary); }
	input[type='number'], input[type='range'] {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		color: var(--text-primary);
		padding: 0.375rem;
		border-radius: var(--radius-sm);
		font-size: 0.875rem;
	}

	.btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
	.active-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.5rem; }
	.state-val { font-family: monospace; font-size: 0.8rem; color: var(--text-secondary); }
	.seq-preview {
		margin: 0.25rem 0 0;
		padding: 0.5rem 0.75rem;
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: 0.75rem;
		font-family: monospace;
		overflow-x: auto;
	}

	.node-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 0.75rem;
	}
	.node-box {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: 0.75rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		transition: opacity 0.3s ease;
	}
	.node-index { font-size: 0.625rem; font-family: monospace; color: var(--text-muted); }
	.node-label {
		font-size: 0.75rem;
		font-weight: 600;
		text-align: center;
		height: 2.5rem;
		display: flex;
		align-items: center;
	}
	.node-int { font-size: 0.875rem; font-weight: 700; color: var(--accent-cyan); }

	.empty { color: var(--text-muted); font-size: 0.875rem; padding: 0.5rem 0; }
	.center { display: flex; justify-content: center; padding: 4rem; }

	@media (max-width: 800px) { .layout { grid-template-columns: 1fr; } }
</style>
