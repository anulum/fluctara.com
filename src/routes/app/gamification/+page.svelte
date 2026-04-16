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
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let progress = $state<Record<string, unknown> | null>(null);
	let achievements = $state<Record<string, unknown>[]>([]);
	let allAchievements = $state<Record<string, unknown>[]>([]);
	let leaderboard = $state<Record<string, unknown>[]>([]);
	let skillTrees = $state<Record<string, unknown>[]>([]);
	let challenges = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	let checking = $state(false);
	let leaderboardType = $state<'global' | 'friends'>('global');
	const relatedStations = [
		{ href: '/app/developer', label: 'Developer' },
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/sessions', label: 'Sessions' }
	];

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }
		await Promise.allSettled([
			gamificationApi.progress(userId).then(p => { progress = p; }),
			gamificationApi.achievements(userId).then(a => { achievements = a; }),
			gamificationApi.allAchievements().then(a => { allAchievements = a; }),
			gamificationApi.globalLeaderboard(10).then(l => { leaderboard = l; }),
			gamificationApi.skillTrees().then(s => { skillTrees = s; }),
		]);
		loading = false;
	});

	async function checkAchievements() {
		const userId = auth.user?.id;
		if (!userId) return;
		checking = true;
		try {
			const newAch = await gamificationApi.checkAchievements(userId);
			if (Array.isArray(newAch) && newAch.length > 0) {
				addToast(`${newAch.length} new achievement(s) unlocked!`, 'success');
				achievements = await gamificationApi.achievements(userId);
			} else {
				addToast('No new achievements', 'info');
			}
		} catch { addToast('Check failed', 'error'); }
		checking = false;
	}

	async function switchLeaderboard(type: 'global' | 'friends') {
		leaderboardType = type;
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			if (type === 'global') {
				leaderboard = await gamificationApi.globalLeaderboard(10);
			} else {
				leaderboard = await gamificationApi.friendsLeaderboard(userId);
			}
		} catch { /* keep existing */ }
	}

	async function unlockSkill(nodeId: string) {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			await gamificationApi.unlockSkill(nodeId, userId);
			addToast('Skill unlocked!', 'success');
			progress = await gamificationApi.progress(userId);
		} catch { addToast('Not enough XP or prerequisites missing', 'error'); }
	}

	let xpToNext = $derived(() => {
		if (!progress) return 0;
		return Number(progress.xp_to_next ?? progress.xp_required ?? 100);
	});
	let currentXp = $derived(() => Number(progress?.xp ?? 0));
	let xpPct = $derived(() => {
		const next = xpToNext();
		return next > 0 ? Math.min(100, (currentXp() / next) * 100) : 0;
	});
</script>

<svelte:head><title>Progress — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="gam-header">
		<div>
			<h2>Progress &amp; Achievements</h2>
			<p class="subtitle">XP, levels, achievements, leaderboard, and skill trees</p>
			<div class="quick-links">
				<a href="/app/community"><Button variant="secondary" size="sm">Community</Button></a>
				{#each relatedStations as station}
					<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
				{/each}
				<a href="/app/clinical"><Button variant="ghost" size="sm">Clinical</Button></a>
				<a href="/app/atlas"><Button variant="ghost" size="sm">Body Atlas</Button></a>
				<a href="/app/xr"><Button variant="ghost" size="sm">WebXR</Button></a>
			</div>
		</div>
		<Button variant="primary" size="sm" onclick={checkAchievements} loading={checking}>Check Achievements</Button>
	</div>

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
			<div class="xp-bar-wrap">
				<div class="xp-bar"><div class="xp-fill" style:width="{xpPct()}%"></div></div>
				<span class="xp-label">{currentXp()} / {xpToNext()} XP to next level</span>
			</div>
		{/if}

		<div class="grid-2">
			<section>
				<h3>Achievements ({achievements.length} / {allAchievements.length})</h3>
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
				<div class="lb-header">
					<h3>Leaderboard</h3>
					<div class="lb-tabs">
						<button class="lb-tab" class:active={leaderboardType === 'global'} onclick={() => switchLeaderboard('global')}>Global</button>
						<button class="lb-tab" class:active={leaderboardType === 'friends'} onclick={() => switchLeaderboard('friends')}>Friends</button>
					</div>
				</div>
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
								<div class="tree-footer">
									<Badge>{tree.node_count ?? '?'} nodes</Badge>
									<Button variant="secondary" size="sm" onclick={() => unlockSkill((tree.tree_id ?? tree.id ?? '') as string)}>Unlock Next</Button>
								</div>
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
	.quick-links { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.75rem; }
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
	.gam-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.xp-bar-wrap { margin-bottom: 1.5rem; }
	.xp-bar { height: 8px; background: var(--bg-card); border-radius: 4px; overflow: hidden; border: 1px solid var(--border); }
	.xp-fill { height: 100%; background: linear-gradient(90deg, var(--accent-cyan), var(--accent-purple)); border-radius: 4px; transition: width 0.5s; }
	.xp-label { font-size: 0.75rem; color: var(--text-muted); margin-top: 0.25rem; display: block; }
	.lb-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.lb-header h3 { margin-bottom: 0; }
	.lb-tabs { display: flex; gap: 0; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; }
	.lb-tab { padding: 0.25rem 0.5rem; font-size: 0.75rem; background: var(--bg-primary); border: none; color: var(--text-secondary); cursor: pointer; }
	.lb-tab:not(:last-child) { border-right: 1px solid var(--border); }
	.lb-tab.active { background: var(--accent-cyan); color: var(--bg-primary); }
	.tree-card { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.tree-footer { display: flex; justify-content: space-between; align-items: center; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .stats { grid-template-columns: repeat(2, 1fr); } }
</style>
