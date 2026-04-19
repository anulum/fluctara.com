<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Standalone Module Map
-->
<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { workspaceModes } from '$lib/ccw/core/navigation/model';
	import { standaloneShortcuts } from '$lib/ccw/core/navigation/standalone-map';
	import { searchItems } from '$lib/ccw/runtime/library-filter/filter';
	import type { LibraryItem } from '$lib/ccw/runtime/library-filter/types';

	let searchQuery = $state('');

	const docsLinks = [
		{ href: '/app/settings', label: 'Settings', note: 'Global configuration and sync' },
		{ href: '/app/profile-transfer', label: 'Profile Transfer', note: 'Selective export, validation, and import recovery' },
		{ href: '/app/mobile-pwa', label: 'Mobile App', note: 'Installable shell and device registration' },
		{ href: '/app/privacy', label: 'Privacy', note: 'Consent, audit, export, and anonymisation' },
		{ href: '/app/voice-commands', label: 'Voice Commands', note: 'Command submission, wake detection, and intents' },
		{ href: '/app/natural-language', label: 'Natural Language', note: 'NLP control, knowledge lookup, and effectiveness' },
		{ href: '/app/cloud', label: 'Cloud Suite', note: 'Cloud sync, studies, consent, and compliance' },
		{ href: '/app/onboarding', label: 'Onboarding', note: 'Initial setup and safety screening' },
		{ href: '/app/tenant', label: 'Tenant Console', note: 'White-label tenant management' },
		{ href: '/app/atlas', label: 'Body Atlas', note: 'Chakras, meridians, and acupoints' },
		{ href: '/app/clinical', label: 'Clinical', note: 'Compliance, outcomes, and FHIR export' },
		{ href: '/app/somatic', label: 'Somatic', note: 'Haptic control and body routing' },
		{ href: '/app/alerts', label: 'Alerts', note: 'Warnings and runtime signals' },
		{ href: '/app/breathpacer', label: 'Breath Pacer', note: 'Resonance tuning and coherence' },
		{ href: '/app/monitor', label: 'Continuous Monitor', note: 'Baseline-aware biometrics monitoring' },
		{ href: '/app/favorites', label: 'Favorites', note: 'Persistent launcher bookmarks' },
		{ href: '/app/protocols', label: 'Protocols', note: 'Protocol library and launch pad' },
		{ href: '/app/player', label: 'Player', note: 'Runtime session controls' },
		{ href: '/app/research', label: 'Research', note: 'Studies and templates' },
		{ href: '/app/devices', label: 'Devices', note: 'Hardware and signal routing' },
		{ href: '/app/biometrics', label: 'Biometrics', note: 'Live metrics and alerts' },
		{ href: '/app/developer', label: 'Developer', note: 'API catalogue and tier limits' },
		{ href: '/app/gamification', label: 'Gamification', note: 'XP, achievements, and skill trees' },
		{ href: '/app/xr', label: 'WebXR', note: 'Immersive environments and rooms' },
		{ href: '/app/vibrana', label: 'VIBRANA', note: 'Sacred geometry resonance' },
		{ href: '/app/ssgf', label: 'SSGF', note: 'Coupled oscillator simulation' }
	];

	type UnifiedEntry = LibraryItem & { href: string; group: 'mode' | 'shortcut' | 'docs' };

	const unifiedEntries: UnifiedEntry[] = [
		...workspaceModes.map((m): UnifiedEntry => ({
			id: `mode:${m.label}`,
			href: m.links[0]?.href ?? '/app',
			name: m.label,
			description: m.description,
			category: 'workspace mode',
			group: 'mode' as const
		})),
		...standaloneShortcuts.map((s): UnifiedEntry => ({
			id: `shortcut:${s.label}`,
			href: s.href,
			name: s.label,
			description: s.description,
			category: s.group,
			group: 'shortcut' as const
		})),
		...docsLinks.map((l): UnifiedEntry => ({
			id: `docs:${l.label}`,
			href: l.href,
			name: l.label,
			description: l.note,
			category: 'docs launcher',
			group: 'docs' as const
		}))
	];

	let searchResults = $derived.by(() => {
		const q = searchQuery.trim();
		if (q.length === 0) return [];
		return searchItems(unifiedEntries, q)
			.slice(0, 20)
			.map((s) => s.item as UnifiedEntry);
	});
</script>

<svelte:head>
	<title>Docs — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone parity map</p>
			<h1>Module and surface guide</h1>
			<p class="lede">
				This page wires the remaining standalone module names into the Fluctara workspace so the
				old top-level tabs resolve to real routes rather than dead labels.
			</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/smart"><Button variant="primary">Smart</Button></a>
				<a href="/app/protocols"><Button variant="secondary">Protocols</Button></a>
				<a href="/app/protocolgen"><Button variant="ghost">Protocol Generator</Button></a>
				<a href="/app/therapy"><Button variant="ghost">Therapy</Button></a>
				<a href="/app/biometrics"><Button variant="ghost">Biometrics</Button></a>
				<a href="/app/hardware"><Button variant="ghost">Hardware</Button></a>
				<a href="/app/developer"><Button variant="ghost">Developer</Button></a>
				<a href="/app/gamification"><Button variant="ghost">Gamification</Button></a>
				<a href="/app/mobile-pwa"><Button variant="ghost">Mobile App</Button></a>
				<a href="/app/privacy"><Button variant="ghost">Privacy</Button></a>
				<a href="/app/profile-transfer"><Button variant="ghost">Profile Transfer</Button></a>
				<a href="/app/voice-commands"><Button variant="ghost">Voice Commands</Button></a>
				<a href="/app/natural-language"><Button variant="ghost">Natural Language</Button></a>
				<a href="/app/atlas"><Button variant="ghost">Body Atlas</Button></a>
				<a href="/app/clinical"><Button variant="ghost">Clinical</Button></a>
				<a href="/app/somatic"><Button variant="ghost">Somatic</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app"><Button variant="primary">Open workspace</Button></a>
			<a href="/app/settings"><Button variant="secondary">Open settings</Button></a>
		</div>
	</section>

	<section class="block">
		<input
			class="docs-search"
			type="search"
			placeholder="Search workspace modes, shortcuts, and docs launchers…"
			bind:value={searchQuery}
		/>
		{#if searchQuery.trim().length > 0}
			<div class="section-head">
				<h2>Search results ({searchResults.length})</h2>
			</div>
			{#if searchResults.length === 0}
				<Card><div class="empty">No matches for "{searchQuery}".</div></Card>
			{:else}
				<div class="docs-grid">
					{#each searchResults as entry}
						<a href={entry.href} class="docs-card">
							<div class="result-head">
								<strong>{entry.name}</strong>
								<Badge>{entry.group}</Badge>
							</div>
							{#if entry.description}<span>{entry.description}</span>{/if}
						</a>
					{/each}
				</div>
			{/if}
		{/if}
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Workspace modes</p>
				<h2>Current shell hierarchy</h2>
			</div>
			<p class="section-copy">These are the actual Fluctara shells the standalone labels now map into.</p>
		</div>
		<div class="mode-grid">
			{#each workspaceModes as mode}
				<Card hover={true}>
					<div class="mode-card">
						<div class="mode-head">
							<strong>{mode.label}</strong>
							<Badge>{mode.links.length} links</Badge>
						</div>
						<p>{mode.description}</p>
					</div>
				</Card>
			{/each}
		</div>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Standalone shortcuts</p>
				<h2>Tabs wired into Fluctara routes</h2>
			</div>
			<p class="section-copy">These are the highest-value standalone labels that now point at real app surfaces.</p>
		</div>
		<div class="shortcut-grid">
			{#each standaloneShortcuts as shortcut}
				<a href={shortcut.href} class="shortcut-card">
					<div class="shortcut-top">
						<span class="icon" aria-hidden="true">{shortcut.icon}</span>
						<Badge>{shortcut.group}</Badge>
					</div>
					<strong>{shortcut.label}</strong>
					<small>{shortcut.labelHint}</small>
					<p>{shortcut.description}</p>
				</a>
			{/each}
		</div>
	</section>

	<section class="block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Docs launchers</p>
				<h2>Direct entry points</h2>
			</div>
		</div>
		<div class="docs-grid">
			{#each docsLinks as link}
				<a href={link.href} class="docs-card">
					<strong>{link.label}</strong>
					<span>{link.note}</span>
				</a>
			{/each}
			<a href="/app/av-studio" class="docs-card">
				<strong>AV Studio</strong>
				<span>Multichannel audio and immersive journeys</span>
			</a>
			<a href="/app/profile-transfer" class="docs-card">
				<strong>Profile Transfer</strong>
				<span>Selective export, validation, and import recovery</span>
			</a>
			<a href="/app/hardware" class="docs-card">
				<strong>Hardware</strong>
				<span>Device connections and runtime alerts</span>
			</a>
		</div>
	</section>
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1100px; }
	.hero {
		padding: 1.5rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		border-radius: 1.35rem;
		background: radial-gradient(circle at top right, rgba(0, 212, 255, 0.12), transparent 28%), linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.8rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.1rem; }
	.lede, .section-copy, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: flex-end; gap: 0.6rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.section-head { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-end; }
	.mode-grid, .shortcut-grid, .docs-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 0.75rem;
	}
	.mode-card, .shortcut-card, .docs-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.mode-head, .shortcut-top { display: flex; justify-content: space-between; gap: 0.5rem; align-items: center; }
	.shortcut-card { border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-card); color: var(--text-primary); text-decoration: none; }
	.shortcut-card:hover, .docs-card:hover { border-color: var(--accent-cyan); text-decoration: none; }
	.icon { font-size: 1.2rem; color: var(--accent-cyan); }
	.shortcut-card small { color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.06em; }
	.docs-card {
		padding: 0.9rem 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--bg-card);
		color: var(--text-primary);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.docs-search {
		width: 100%;
		padding: 0.5rem 0.85rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--bg-card);
		color: var(--text-primary);
		font-size: 0.9rem;
	}
	.docs-search:focus { outline: 2px solid var(--accent-cyan); outline-offset: 1px; }
	.result-head { display: flex; justify-content: space-between; gap: 0.5rem; align-items: center; }
	.empty { padding: 1.25rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	@media (max-width: 768px) {
		.hero, .section-head { flex-direction: column; align-items: flex-start; }
	}
</style>
