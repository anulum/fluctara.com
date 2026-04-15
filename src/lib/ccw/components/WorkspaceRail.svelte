<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CCW Workspace Rail
-->
<script lang="ts">
	import { page } from '$app/stores';
	import {
		dedicatedEntryLinks,
		featuredWorkspaceLinks,
		getWorkspaceMode,
		workspaceModes
	} from '$lib/ccw/core/navigation/model';
	import { workspace } from '$lib/ccw/core/workspace-store/workspace.svelte';

	$effect(() => {
		workspace.sync($page.url.pathname);
	});

	const activeMode = $derived(getWorkspaceMode(workspace.mode));

	function closeRail() {
		workspace.closeMobileNav();
	}
</script>

{#if workspace.mobileNavOpen}
	<button class="backdrop" aria-label="Close navigation" onclick={closeRail}></button>
{/if}

<aside class="rail" class:open={workspace.mobileNavOpen} data-test="workspace-rail">
	<a href="/app" class="brand" onclick={closeRail}>
		<span class="brand-mark">CCW</span>
		<span class="brand-copy">
			<strong>Workspace</strong>
			<small>Operator-first runtime</small>
		</span>
	</a>

	<div class="mode-switcher" aria-label="Workspace modes">
		{#each workspaceModes as mode}
			<button
				type="button"
				class="mode-chip"
				class:active={workspace.mode === mode.id}
				style:--mode-accent={mode.accent}
				onclick={() => workspace.setMode(mode.id)}
			>
				<span>{mode.label}</span>
				<small>{mode.strap}</small>
			</button>
		{/each}
	</div>

	<section class="cluster">
		<header class="cluster-head">
			<p class="eyebrow">{activeMode.strap}</p>
			<h3>{activeMode.label}</h3>
			<p>{activeMode.description}</p>
		</header>

		<nav class="link-list" aria-label="{activeMode.label} links">
			{#each activeMode.links as link}
				<a
					href={link.href}
					class="link-item"
					class:active={$page.url.pathname === link.href || (link.href !== '/app' && $page.url.pathname.startsWith(link.href))}
					onclick={closeRail}
				>
					<span class="icon" aria-hidden="true">{link.icon}</span>
					<span class="copy">
						<strong>{link.label}</strong>
						<small>{link.description}</small>
					</span>
				</a>
			{/each}
		</nav>
	</section>

	<section class="cluster featured">
		<header class="cluster-head">
			<p class="eyebrow">Cross-mode launches</p>
			<h3>Fast Access</h3>
		</header>
		<div class="featured-list">
			{#each featuredWorkspaceLinks as link}
				<a href={link.href} class="mini-link" onclick={closeRail}>{link.label}</a>
			{/each}
		</div>
	</section>

	<section class="cluster dedicated">
		<header class="cluster-head">
			<p class="eyebrow">Dedicated CCW pages</p>
			<h3>Specialist Surfaces</h3>
		</header>
		<div class="dedicated-list">
			{#each dedicatedEntryLinks as link}
				<a href={link.href} class="mini-link" onclick={closeRail}>{link.label}</a>
			{/each}
		</div>
	</section>
</aside>

<style>
	.rail {
		width: var(--workspace-rail-w, 18.5rem);
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		padding: 1.25rem 1rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		background:
			radial-gradient(circle at top, rgba(0, 212, 255, 0.12), transparent 28%),
			linear-gradient(180deg, rgba(20, 26, 46, 0.98), rgba(10, 14, 26, 0.98));
		border-right: 1px solid var(--border);
		z-index: 70;
		overflow-y: auto;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.25rem;
		color: var(--text-primary);
	}

	.brand:hover {
		text-decoration: none;
	}

	.brand-mark {
		width: 2.75rem;
		height: 2.75rem;
		display: grid;
		place-items: center;
		border-radius: 1rem;
		background: linear-gradient(135deg, var(--accent-cyan), rgba(124, 58, 237, 0.85));
		color: #06101b;
		font-weight: 800;
		letter-spacing: 0.08em;
	}

	.brand-copy {
		display: flex;
		flex-direction: column;
	}

	.brand-copy strong {
		font-size: 1rem;
	}

	.brand-copy small {
		color: var(--text-muted);
		font-size: 0.75rem;
	}

	.mode-switcher {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.mode-chip {
		padding: 0.7rem 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: rgba(15, 20, 36, 0.72);
		color: var(--text-secondary);
		text-align: left;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.mode-chip small {
		font-size: 0.72rem;
		color: var(--text-muted);
	}

	.mode-chip.active {
		border-color: var(--mode-accent, var(--accent-cyan));
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mode-accent, var(--accent-cyan)) 55%, transparent);
		color: var(--text-primary);
	}

	.cluster {
		padding: 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: rgba(15, 20, 36, 0.6);
	}

	.cluster-head {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		margin-bottom: 0.85rem;
	}

	.cluster-head h3 {
		font-size: 1rem;
	}

	.cluster-head p:not(.eyebrow) {
		color: var(--text-muted);
		font-size: 0.8rem;
		line-height: 1.45;
	}

	.eyebrow {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	.link-list {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.link-item {
		display: flex;
		gap: 0.7rem;
		padding: 0.8rem;
		border-radius: var(--radius-md);
		border: 1px solid transparent;
		color: var(--text-primary);
		background: rgba(20, 26, 46, 0.35);
	}

	.link-item:hover,
	.link-item.active {
		text-decoration: none;
		border-color: rgba(0, 212, 255, 0.32);
		background: rgba(0, 212, 255, 0.08);
	}

	.icon {
		width: 1.5rem;
		flex-shrink: 0;
		color: var(--accent-cyan);
		text-align: center;
	}

	.copy {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.copy strong {
		font-size: 0.88rem;
	}

	.copy small {
		font-size: 0.75rem;
		color: var(--text-muted);
		line-height: 1.35;
	}

	.dedicated-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.featured-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.mini-link {
		padding: 0.45rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-full);
		color: var(--text-secondary);
		font-size: 0.76rem;
	}

	.mini-link:hover {
		text-decoration: none;
		color: var(--text-primary);
		border-color: rgba(124, 58, 237, 0.45);
	}

	.backdrop {
		display: none;
	}

	@media (max-width: 1024px) {
		.rail {
			transform: translateX(-105%);
			transition: transform var(--transition-base);
		}

		.rail.open {
			transform: translateX(0);
			box-shadow: var(--shadow-lg);
		}

		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			background: rgba(5, 8, 15, 0.55);
			border: 0;
			z-index: 65;
		}
	}
</style>
