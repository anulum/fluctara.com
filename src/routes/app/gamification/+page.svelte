<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Gamification Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { gamificationApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let progress = $state<Record<string, unknown> | null>(null);
	let achievements = $state<Record<string, unknown>[]>([]);
	let leaderboard = $state<Record<string, unknown>[]>([]);
	let skillTrees = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }
		await Promise.allSettled([
			gamificationApi.progress(userId).then(p => { progress = p; }),
			gamificationApi.achievements(userId).then(a => { achievements = a; }),
			gamificationApi.globalLeaderboard(10).then(l => { leaderboard = l; }),
			gamificationApi.skillTrees().then(s => { skillTrees = s; })
		]);
		loading = false;
	});
</script>

<svelte:head><title>Progress — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Progress &amp; Achievements</h2>
	<p class="subtitle">XP, levels, achievements, leaderboard, and skill trees</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if progress}
			<div class="stats">
				<Card>
					<div class="stat">
						<span class="stat-label">Level</span>
						<span class="stat-value">{progress.level ?? 1}</span>
					</div>
				</Card>
				<Card>
					<div class="stat">
						<span class="stat-label">XP</span>
						<span class="stat-value">{progress.xp ?? 0}</span>
					</div>
				</Card>
				<Card>
					<div class="stat">
						<span class="stat-label">Streak</span>
						<span class="stat-value">{progress.streak ?? 0} days</span>
					</div>
				</Card>
				<Card>
					<div class="stat">
						<span class="stat-label">Coins</span>
						<span class="stat-value">{progress.coins ?? 0}</span>
					</div>
				</Card>
			</div>
		{/if}

		<div class="grid-2">
			<section>
				<h3>Achievements ({achievements.length})</h3>
				<div class="achievement-list">
					{#each achievements as ach}
						<Card>
							<div class="ach-row">
								<div>
									<strong>{ach.title ?? ach.achievement_id}</strong>
									<p class="meta">{ach.description ?? ''}</p>
								</div>
								<Badge variant={ach.earned ? 'success' : 'default'}>
									{ach.earned ? 'Earned' : 'Locked'}
								</Badge>
							</div>
						</Card>
					{/each}
					{#if achievements.length === 0}
						<Card><div class="empty">Complete sessions to earn achievements.</div></Card>
					{/if}
				</div>
			</section>

			<section>
				<h3>Leaderboard</h3>
				<Card>
					<div class="leaderboard">
						{#each leaderboard as entry, i}
							<div class="lb-row">
								<span class="rank">#{i + 1}</span>
								<span class="lb-name">{entry.display_name ?? entry.user_id}</span>
								<span class="lb-xp">{entry.xp ?? 0} XP</span>
							</div>
						{/each}
						{#if leaderboard.length === 0}
							<p class="empty">No leaderboard data yet.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		{#if skillTrees.length > 0}
			<section>
				<h3>Skill Trees</h3>
				<div class="tree-grid">
					{#each skillTrees as tree}
						<Card hover>
							<div class="tree-card">
								<strong>{tree.name ?? tree.tree_id}</strong>
								<p class="meta">{tree.description ?? ''}</p>
								<Badge>{tree.node_count ?? '?'} nodes</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-bottom: 2rem; }
	.stat { padding: 1rem; text-align: center; }
	.stat-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.stat-value { font-size: 1.5rem; font-weight: 700; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.achievement-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.ach-row { padding: 0.75rem; display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
	.ach-row strong { font-size: 0.875rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.125rem 0 0; }
	.leaderboard { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.lb-row { display: flex; align-items: center; gap: 0.75rem; font-size: 0.875rem; }
	.rank { font-weight: 700; width: 2rem; color: var(--accent-amber); }
	.lb-name { flex: 1; }
	.lb-xp { font-family: monospace; font-weight: 600; }
	.tree-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.tree-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .stats { grid-template-columns: repeat(2, 1fr); } }
</style>
