<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Workspace Command Deck
-->
<script lang="ts">
	import { browser } from '$app/environment';
	import { onMount } from 'svelte';
	import { workspaceLinks, workspaceModes } from '$lib/ccw/core/navigation/model';
	import { workspace } from '$lib/ccw/core/workspace-store/workspace.svelte';

	let query = $state('');
	let inputEl = $state<HTMLInputElement | null>(null);

	const filteredLinks = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return workspaceLinks;
		return workspaceLinks.filter((link) =>
			`${link.label} ${link.description} ${link.href}`.toLowerCase().includes(needle)
		);
	});

	$effect(() => {
		if (workspace.paletteOpen && browser) {
			setTimeout(() => inputEl?.focus(), 0);
		}
	});

	onMount(() => {
		if (!browser) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
				event.preventDefault();
				workspace.togglePalette();
			} else if (event.key === 'Escape' && workspace.paletteOpen) {
				workspace.closePalette();
			}
		};

		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	});

	function closeDeck() {
		workspace.closePalette();
		query = '';
	}
</script>

{#if workspace.paletteOpen}
	<button class="deck-backdrop" aria-label="Close command deck" onclick={closeDeck}></button>
	<div class="deck" role="dialog" aria-modal="true" aria-label="Command deck">
		<div class="deck-head">
			<div>
				<p class="eyebrow">Workspace navigation</p>
				<h2>Command Deck</h2>
			</div>
			<button type="button" class="close" onclick={closeDeck} aria-label="Close command deck">✕</button>
		</div>

		<input
			bind:this={inputEl}
			bind:value={query}
			class="search"
			type="text"
			placeholder="Search surfaces, runtimes, or specialist pages"
			aria-label="Search command deck"
		/>

		<div class="mode-row">
			{#each workspaceModes as mode}
				<button
					type="button"
					class="mode-pill"
					onclick={() => {
						workspace.setMode(mode.id);
						query = mode.label;
					}}
				>
					{mode.label}
				</button>
			{/each}
		</div>

		<div class="result-list">
			{#each filteredLinks as link}
				<a href={link.href} class="result" onclick={closeDeck}>
					<span class="icon" aria-hidden="true">{link.icon}</span>
					<span class="copy">
						<strong>{link.label}</strong>
						<small>{link.description}</small>
					</span>
					<code>{link.href}</code>
				</a>
			{/each}
		</div>
	</div>
{/if}

<style>
	.deck-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(5, 8, 15, 0.72);
		border: 0;
		z-index: 89;
	}

	.deck {
		position: fixed;
		top: 5.5rem;
		left: 50%;
		transform: translateX(-50%);
		width: min(52rem, calc(100vw - 2rem));
		max-height: calc(100vh - 7rem);
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.25rem;
		border: 1px solid rgba(124, 58, 237, 0.28);
		border-radius: 1.4rem;
		background:
			radial-gradient(circle at top, rgba(124, 58, 237, 0.14), transparent 32%),
			rgba(10, 14, 26, 0.97);
		box-shadow: var(--shadow-lg);
		z-index: 90;
		overflow: hidden;
	}

	.deck-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.deck-head h2 {
		font-size: 1.1rem;
	}

	.eyebrow {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	.close,
	.mode-pill {
		border: 1px solid var(--border);
		background: rgba(20, 26, 46, 0.72);
		color: var(--text-secondary);
		border-radius: var(--radius-md);
	}

	.close {
		padding: 0.55rem 0.8rem;
	}

	.search {
		width: 100%;
		padding: 0.9rem 1rem;
		border-radius: 1rem;
		border: 1px solid var(--border);
		background: rgba(15, 20, 36, 0.92);
	}

	.mode-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.mode-pill {
		padding: 0.45rem 0.75rem;
	}

	.result-list {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		overflow: auto;
	}

	.result {
		display: grid;
		grid-template-columns: 1.5rem 1fr auto;
		align-items: center;
		gap: 0.8rem;
		padding: 0.8rem 0.9rem;
		border-radius: 1rem;
		border: 1px solid transparent;
		color: var(--text-primary);
		background: rgba(15, 20, 36, 0.68);
	}

	.result:hover {
		text-decoration: none;
		border-color: rgba(0, 212, 255, 0.32);
		background: rgba(0, 212, 255, 0.08);
	}

	.icon {
		color: var(--accent-cyan);
		text-align: center;
	}

	.copy {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
	}

	.copy small,
	code {
		font-size: 0.75rem;
		color: var(--text-muted);
	}

	@media (max-width: 640px) {
		.deck {
			top: 1rem;
			max-height: calc(100vh - 2rem);
		}

		.result {
			grid-template-columns: 1.25rem 1fr;
		}

		code {
			display: none;
		}
	}
</style>
