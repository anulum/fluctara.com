<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — AI Coach Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { advancedAiApi, coachApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import { biofeedback } from '$lib/stores/biofeedback.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let styles = $state<string[]>([]);
	let patterns = $state<Record<string, unknown> | null>(null);
	let chatMessages = $state<Array<{ role: string; content: string }>>([]);
	let chatInput = $state('');
	let selectedStyle = $state('supportive');
	let chatLoading = $state(false);
	let loading = $state(true);

	let coachSessionId = $state<string | null>(null);
	const relatedStations = [
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/ai-gen', label: 'AI Generator' },
		{ href: '/app/natural-language', label: 'Natural Language' },
		{ href: '/app/presets', label: 'Presets' },
		{ href: '/app/voice-commands', label: 'Voice Commands' },
		{ href: '/app/marketplace-browse', label: 'Marketplace' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		{ href: '/app/studies', label: 'Studies' },
		{ href: '/app/therapy', label: 'Therapy' },
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/reporting', label: 'Reporting' },
		{ href: '/app/research', label: 'Research' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/settings', label: 'Settings' }
	];

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			advancedAiApi.coachStyles().then(s => { styles = s; }),
			userId ? advancedAiApi.learnPatterns(userId).then(p => { patterns = p; }) : Promise.resolve()
		]);
		loading = false;
	});

	async function sendChat() {
		if (!chatInput.trim()) return;
		const msg = chatInput.trim();
		chatInput = '';
		chatMessages = [...chatMessages, { role: 'user', content: msg }];
		chatLoading = true;
		try {
			const res = await advancedAiApi.coachChat(msg, selectedStyle);
			chatMessages = [...chatMessages, { role: 'coach', content: (res.response ?? res.message ?? '') as string }];
		} catch { addToast('Chat failed', 'error'); }
		chatLoading = false;
	}

	async function generateProtocol() {
		try {
			await advancedAiApi.generateProtocol({
				user_id: auth.user?.id,
				goal: 'personalised',
				context: patterns ?? {}
			});
			addToast('Protocol generated', 'success');
		} catch { addToast('Generation failed', 'error'); }
	}

	async function startCoachSession() {
		try {
			const res = await coachApi.start({ user_id: auth.user?.id });
			coachSessionId = (res.session_id ?? res.id ?? null) as string | null;
			addToast('Coach session started', 'success');
		} catch { addToast('Failed to start coach session', 'error'); }
	}
</script>

<svelte:head><title>AI Coach — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>AI Coach</h2>
	<p class="subtitle">Personalised coaching, pattern learning, and protocol generation</p>
	<div class="header-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Chat</h3>
				<Card>
					<div class="chat">
						<div class="style-select">
							<label for="style">Style:</label>
							<select id="style" bind:value={selectedStyle}>
								{#each styles.length > 0 ? styles : ['supportive', 'analytical', 'motivational'] as s}
									<option value={s}>{s}</option>
								{/each}
							</select>
						</div>
						<div class="messages">
							{#each chatMessages as msg}
								<div class="msg" class:user={msg.role === 'user'}>
									<strong>{msg.role}:</strong>
									<p>{msg.content}</p>
								</div>
							{/each}
							{#if chatMessages.length === 0}
								<p class="empty">Ask the AI coach about your entrainment practice.</p>
							{/if}
						</div>
						<form class="chat-input" onsubmit={(e) => { e.preventDefault(); sendChat(); }}>
							<Input label="" placeholder="Ask the coach…" bind:value={chatInput} />
							<Button variant="primary" size="sm" loading={chatLoading}>Send</Button>
						</form>
					</div>
				</Card>
			</section>

			<section>
				<h3>Learned Patterns</h3>
				<Card>
					<div class="patterns">
						{#if patterns}
							{#each Object.entries(patterns).filter(([k]) => k !== 'user_id').slice(0, 8) as [key, val]}
								<div class="pattern-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span class="val">{typeof val === 'number' ? val.toFixed(2) : JSON.stringify(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No patterns learned yet. Complete more sessions.</p>
						{/if}
					</div>
				</Card>

				<h3 class="mt">Protocol Generation</h3>
				<Card>
					<div class="gen-card">
						<p>Generate a personalised entrainment protocol based on your usage patterns and goals.</p>
						<Button variant="primary" size="sm" onclick={generateProtocol}>Generate Protocol</Button>
					</div>
				</Card>

				<h3 class="mt">Coaching Session</h3>
				<Card>
					<div class="gen-card">
						<p>Start a one-on-one coaching session for personalised guidance.</p>
						<Button variant="primary" size="sm" onclick={startCoachSession}>Start Session</Button>
						{#if coachSessionId}
							<p class="muted">Session active: {coachSessionId}</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.mt { margin-top: 1.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.header-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.chat { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.style-select { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.style-select select { padding: 0.25rem 0.5rem; border-radius: var(--radius-md); border: 1px solid var(--border); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; }
	.messages { max-height: 350px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; }
	.msg { font-size: 0.875rem; }
	.msg strong { text-transform: capitalize; font-size: 0.75rem; color: var(--text-muted); }
	.msg p { margin: 0.125rem 0 0; }
	.msg.user { text-align: right; }
	.chat-input { display: flex; gap: 0.5rem; align-items: flex-end; }
	.patterns { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.pattern-row { display: flex; justify-content: space-between; text-transform: capitalize; font-size: 0.875rem; }
	.val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; }
	.gen-card { padding: 1rem; }
	.gen-card p { font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 0.75rem; }
	.empty { color: var(--text-muted); font-size: 0.8125rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.insights-list { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.insight-row { display: flex; flex-direction: column; gap: 0.125rem; }
	.insight-title { font-size: 0.875rem; font-weight: 600; }
	.insight-text { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.plan-form { display: flex; gap: 0.5rem; align-items: flex-end; }
	.plan-result { margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.plan-row { display: flex; justify-content: space-between; font-size: 0.875rem; text-transform: capitalize; }
	.plan-key { color: var(--text-secondary); }
	.plan-val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; max-width: 60%; text-align: right; overflow: hidden; text-overflow: ellipsis; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
