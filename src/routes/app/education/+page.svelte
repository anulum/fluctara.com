<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Education Page (CCW-parity: lessons, completion, progress, quiz)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { api } from '$lib/api/client';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	interface Lesson {
		lesson_id: string;
		title: string;
		category: string;
		difficulty: string;
		body: string;
		duration_min: number;
		prerequisites: string[];
		quiz_questions: Record<string, unknown>[];
	}

	let lessons = $state<Lesson[]>([]);
	let progress = $state<{ completion_pct: number; progress: Array<{ lesson_id: string; completed: boolean }> }>({ completion_pct: 0, progress: [] });
	let nextLesson = $state<Lesson | null>(null);
	let selectedLesson = $state<Lesson | null>(null);
	let loading = $state(true);
	let completing = $state(false);
	let filterCategory = $state('all');

	onMount(async () => {
		const userId = auth.user?.id;
		const requests: Promise<unknown>[] = [
			api.get<Lesson[]>('/api/v1/education/lessons').then((l) => {
				lessons = l;
			})
		];
		if (userId) {
			requests.push(
				api.get<typeof progress>(`/api/v1/education/progress/${userId}`).then((p) => {
					progress = p;
				}),
				api.get<Lesson | { message: string }>(`/api/v1/education/next/${userId}`).then((n) => {
					if ('lesson_id' in n) nextLesson = n as Lesson;
				})
			);
		}
		await Promise.allSettled(requests);
		loading = false;
	});

	let completedIds = $derived(new Set(progress.progress.filter(p => p.completed).map(p => p.lesson_id)));

	let categories = $derived(() => {
		const cats = new Set(lessons.map(l => l.category));
		return ['all', ...cats];
	});

	let filteredLessons = $derived(() => {
		if (filterCategory === 'all') return lessons;
		return lessons.filter(l => l.category === filterCategory);
	});

	async function selectLesson(lesson: Lesson) {
		try {
			const detail = await api.get<Lesson>(`/api/v1/education/lessons/${lesson.lesson_id}`);
			selectedLesson = detail;
		} catch {
			selectedLesson = lesson;
		}
	}

	function closeLesson() {
		selectedLesson = null;
	}

	async function completeLesson(lessonId: string) {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to track lesson progress', 'info');
			return;
		}
		completing = true;
		try {
			await api.post(`/api/v1/education/lessons/${lessonId}/complete?user_id=${encodeURIComponent(userId)}`);
			progress = await api.get(`/api/v1/education/progress/${userId}`);
			const next = await api.get<Lesson | { message: string }>(`/api/v1/education/next/${userId}`);
			if ('lesson_id' in next) nextLesson = next as Lesson;
			else nextLesson = null;
			addToast('Lesson completed!', 'success');
		} catch { addToast('Failed to complete lesson', 'error'); }
		completing = false;
	}
</script>

<svelte:head><title>Learn — Fluctara</title></svelte:head>

<div class="page">
	<h2>Learn</h2>
	<p class="subtitle">Entrainment science, brainwave bands, SCPN physics, and safety</p>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		<a href="/app/studies"><Button variant="secondary" size="sm">Studies</Button></a>
		<a href="/app/research"><Button variant="ghost" size="sm">Research</Button></a>
		<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
		<a href="/app/ai"><Button variant="ghost" size="sm">AI Coach</Button></a>
		<a href="/app/gamification"><Button variant="ghost" size="sm">Gamification</Button></a>
		<a href="/app/docs"><Button variant="ghost" size="sm">Docs</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Progress bar -->
		<div class="progress-section">
			<div class="progress-header">
				<span class="progress-label">Progress: {progress.completion_pct.toFixed(0)}%</span>
				<span class="progress-count">{completedIds.size}/{lessons.length} lessons</span>
			</div>
			<div class="progress-bar"><div class="progress-fill" style:width="{progress.completion_pct}%"></div></div>
		</div>

		<!-- Next lesson recommendation -->
		{#if nextLesson}
			<Card>
				<div class="next-lesson">
					<div>
						<Badge variant="info">Recommended Next</Badge>
						<strong>{nextLesson.title}</strong>
						<p class="meta">{nextLesson.category} · {nextLesson.difficulty} · {nextLesson.duration_min} min</p>
					</div>
					<Button variant="primary" size="sm" onclick={() => selectLesson(nextLesson!)}>Start</Button>
				</div>
			</Card>
		{/if}

		<!-- Category filter -->
		<div class="category-filter">
			{#each categories() as cat}
				<button class="cat-btn" class:active={filterCategory === cat} onclick={() => filterCategory = cat}>
					{cat === 'all' ? 'All' : cat.replace(/_/g, ' ')}
				</button>
			{/each}
		</div>

		<!-- Lesson detail modal -->
		{#if selectedLesson}
			<Card>
				<div class="lesson-detail">
					<div class="lesson-header">
						<h3>{selectedLesson.title}</h3>
						<button class="close-btn" onclick={closeLesson}>×</button>
					</div>
					<div class="lesson-meta">
						<Badge>{selectedLesson.category}</Badge>
						<Badge variant={selectedLesson.difficulty === 'beginner' ? 'success' : selectedLesson.difficulty === 'advanced' ? 'warning' : 'info'}>{selectedLesson.difficulty}</Badge>
						<span>{selectedLesson.duration_min} min</span>
					</div>
					<div class="lesson-body">{selectedLesson.body}</div>
					{#if selectedLesson.prerequisites.length > 0}
						<p class="prereqs">Prerequisites: {selectedLesson.prerequisites.join(', ')}</p>
					{/if}
					{#if !completedIds.has(selectedLesson.lesson_id)}
						<Button variant="primary" onclick={() => completeLesson(selectedLesson!.lesson_id)} loading={completing}>Mark Complete</Button>
					{:else}
						<Badge variant="success">Completed</Badge>
					{/if}
				</div>
			</Card>
		{/if}

		<!-- Lesson grid -->
		<div class="lesson-grid">
			{#each filteredLessons() as lesson}
				<Card hover>
					<button class="lesson-card" onclick={() => selectLesson(lesson)}>
						<div class="lesson-card-header">
							<strong>{lesson.title}</strong>
							{#if completedIds.has(lesson.lesson_id)}
								<Badge variant="success">Done</Badge>
							{/if}
						</div>
						<p class="meta">{lesson.category} · {lesson.difficulty} · {lesson.duration_min} min</p>
					</button>
				</Card>
			{/each}
			{#if filteredLessons().length === 0}
				<Card><div class="empty">No lessons in this category.</div></Card>
			{/if}
		</div>
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin: 0; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }

	.progress-section { margin-bottom: 1.5rem; }
	.progress-header { display: flex; justify-content: space-between; margin-bottom: 0.25rem; }
	.progress-label { font-size: 0.875rem; font-weight: 600; }
	.progress-count { font-size: 0.75rem; color: var(--text-muted); }
	.progress-bar { height: 8px; background: var(--bg-card); border-radius: 4px; overflow: hidden; border: 1px solid var(--border); }
	.progress-fill { height: 100%; background: linear-gradient(90deg, var(--accent-cyan), var(--accent-green)); border-radius: 4px; transition: width 0.5s; }

	.next-lesson { padding: 1rem; display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
	.next-lesson strong { display: block; margin-top: 0.25rem; }

	.category-filter { display: flex; gap: 0; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; margin-bottom: 1rem; }
	.cat-btn {
		padding: 0.375rem 0.75rem; font-size: 0.75rem; text-transform: capitalize;
		background: var(--bg-primary); border: none; color: var(--text-secondary);
		cursor: pointer; transition: all var(--transition-fast);
	}
	.cat-btn:not(:last-child) { border-right: 1px solid var(--border); }
	.cat-btn.active { background: var(--accent-cyan); color: var(--bg-primary); }

	.lesson-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.lesson-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.lesson-meta { display: flex; gap: 0.5rem; align-items: center; margin-bottom: 1rem; font-size: 0.8125rem; }
	.lesson-body { font-size: 0.875rem; line-height: 1.7; color: var(--text-secondary); margin-bottom: 1rem; }
	.prereqs { font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.75rem; }

	.lesson-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem; }
	.lesson-card {
		padding: 1rem; width: 100%; text-align: left; background: none;
		border: none; cursor: pointer; font: inherit; color: var(--text-primary);
	}
	.lesson-card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; text-transform: capitalize; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
