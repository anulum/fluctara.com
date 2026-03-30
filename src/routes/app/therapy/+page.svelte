<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Therapy Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { therapyApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let frameworks = $state<string[]>([]);
	let exercises = $state<Record<string, unknown>[]>([]);
	let assessments = $state<Record<string, unknown>[]>([]);
	let moodHistory = $state<Record<string, unknown>[]>([]);
	let chatSession = $state<string | null>(null);
	let chatMessages = $state<Record<string, unknown>[]>([]);
	let chatInput = $state('');
	let chatLoading = $state(false);
	let loading = $state(true);

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			therapyApi.frameworks().then(f => { frameworks = f; }),
			therapyApi.exercises().then(e => { exercises = e; }),
			therapyApi.assessments().then(a => { assessments = a; }),
			userId ? therapyApi.moodHistory(userId).then(m => { moodHistory = m; }) : Promise.resolve()
		]);
		loading = false;
	});

	async function startChat(framework: string) {
		chatLoading = true;
		try {
			const res = await therapyApi.startSession(framework);
			chatSession = res.session_id as string;
			chatMessages = [];
			addToast(`${framework} session started`, 'success');
		} catch { addToast('Failed to start session', 'error'); }
		chatLoading = false;
	}

	async function sendMessage() {
		if (!chatSession || !chatInput.trim()) return;
		const msg = chatInput.trim();
		chatInput = '';
		chatMessages = [...chatMessages, { role: 'user', content: msg }];
		chatLoading = true;
		try {
			const res = await therapyApi.sendMessage(chatSession, msg);
			chatMessages = [...chatMessages, { role: 'assistant', content: res.response ?? res.message ?? '' }];
		} catch { addToast('Message failed', 'error'); }
		chatLoading = false;
	}

	async function recordMood(score: number) {
		try {
			await therapyApi.moodEntry({
				user_id: auth.user?.id, mood_score: score,
				energy: 5, anxiety: 3, sleep_quality: 7
			});
			addToast('Mood recorded', 'success');
		} catch { addToast('Failed', 'error'); }
	}
</script>

<svelte:head><title>Therapy — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Therapy</h2>
	<p class="subtitle">AI-guided therapeutic sessions, mood tracking, and clinical assessments</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Start Session</h3>
				<div class="frameworks">
					{#each frameworks as fw}
						<Card hover>
							<div class="fw-card">
								<strong>{fw}</strong>
								<Button variant="primary" size="sm" onclick={() => startChat(fw)} loading={chatLoading}>
									Start
								</Button>
							</div>
						</Card>
					{/each}
					{#if frameworks.length === 0}
						{#each ['CBT', 'DBT', 'ACT', 'Psychoeducation'] as fw}
							<Card hover>
								<div class="fw-card">
									<strong>{fw}</strong>
									<Button variant="primary" size="sm" onclick={() => startChat(fw)}>Start</Button>
								</div>
							</Card>
						{/each}
					{/if}
				</div>
			</section>

			<section>
				<h3>Quick Mood</h3>
				<Card>
					<div class="mood-grid">
						{#each [1,2,3,4,5,6,7,8,9,10] as score}
							<button class="mood-btn" onclick={() => recordMood(score)}>{score}</button>
						{/each}
					</div>
				</Card>
			</section>
		</div>

		{#if chatSession}
			<section>
				<h3>Chat</h3>
				<Card>
					<div class="chat">
						<div class="messages">
							{#each chatMessages as msg}
								<div class="msg" class:user={msg.role === 'user'}>
									<Badge variant={msg.role === 'user' ? 'default' : 'success'}>{msg.role}</Badge>
									<p>{msg.content}</p>
								</div>
							{/each}
						</div>
						<form class="chat-input" onsubmit={(e) => { e.preventDefault(); sendMessage(); }}>
							<Input label="" placeholder="Type a message…" bind:value={chatInput} />
							<Button variant="primary" size="sm" loading={chatLoading}>Send</Button>
						</form>
					</div>
				</Card>
			</section>
		{/if}

		{#if assessments.length > 0}
			<section>
				<h3>Clinical Assessments</h3>
				<div class="assessment-grid">
					{#each assessments as a}
						<Card hover>
							<div class="assess-card">
								<strong>{a.name ?? a.measure_id}</strong>
								<p class="assess-desc">{a.description ?? ''}</p>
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
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.frameworks { display: flex; flex-direction: column; gap: 0.5rem; }
	.fw-card { padding: 0.75rem; display: flex; justify-content: space-between; align-items: center; text-transform: uppercase; font-size: 0.875rem; }
	.mood-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.5rem; padding: 1rem; }
	.mood-btn { width: 100%; aspect-ratio: 1; border-radius: var(--radius-md); border: 1px solid var(--border); background: transparent; color: var(--text-secondary); font-weight: 600; cursor: pointer; transition: all var(--transition-fast); }
	.mood-btn:hover { border-color: var(--accent-cyan); color: var(--accent-cyan); }
	.chat { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem; }
	.messages { display: flex; flex-direction: column; gap: 0.5rem; max-height: 400px; overflow-y: auto; }
	.msg { display: flex; gap: 0.5rem; align-items: flex-start; }
	.msg.user { flex-direction: row-reverse; }
	.msg p { margin: 0; font-size: 0.875rem; max-width: 80%; }
	.chat-input { display: flex; gap: 0.5rem; align-items: flex-end; }
	.assessment-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; }
	.assess-card { padding: 0.75rem; }
	.assess-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0 0; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
