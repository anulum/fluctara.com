<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Realtime Collaboration Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { collabMsgApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;

	let loading = $state(true);
	let refreshing = $state(false);
	let error = $state('');

	let status = $state<Entity | null>(null);
	let channels = $state<Entity[]>([]);
	let activeChannel = $state<Entity | null>(null);
	let messages = $state<Entity[]>([]);
	let searchResults = $state<Entity[]>([]);
	let pinnedMessages = $state<Entity[]>([]);
	let presence = $state<Entity[]>([]);
	let typingUsers = $state<string[]>([]);
	let notificationPreferences = $state<Entity[]>([]);

	let channelName = $state('Realtime Ops');
	let channelDescription = $state('Cross-team coordination channel for parity rollout.');
	let channelType = $state('public');
	let invitees = $state('ops-bot,research-lead');
	let dmPartner = $state('wellness-reviewer');
	let presenceStatus = $state('online');
	let statusText = $state('Reviewing parity rollout');
	let messageDraft = $state('Routing validation complete. Ready for the next batch.');
	let editedDraft = $state('Routing validation complete. Ready for release rehearsal.');
	let reactionEmoji = $state('fire');
	let searchQuery = $state('validation');
	let notificationLevel = $state('mentions');
	const relatedSurfaces = [
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group Session' },
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/partners', label: 'Partners' },
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/onboarding', label: 'Onboarding' }
	] as const;

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Realtime collaboration request failed';
	}

	function currentUserId(): string {
		return auth.user?.id ?? '';
	}

	function channelIdOf(entity: Entity | null | undefined): string {
		return String(entity?.id ?? entity?.channel_id ?? '');
	}

	function messageIdOf(entity: Entity | null | undefined): string {
		return String(entity?.id ?? entity?.message_id ?? '');
	}

	function listFrom(payload: unknown, key: string): Entity[] {
		if (Array.isArray(payload)) return payload as Entity[];
		if (payload && typeof payload === 'object') {
			const record = payload as Entity;
			const value = record[key];
			if (Array.isArray(value)) return value as Entity[];
		}
		return [];
	}

	function latestMessage(): Entity | null {
		return messages.length > 0 ? messages[messages.length - 1] : null;
	}

	async function loadStatus() {
		status = await collabMsgApi.status();
	}

	async function loadChannels() {
		if (!currentUserId()) {
			channels = [];
			return;
		}
		const response = await collabMsgApi.channels(undefined, currentUserId());
		channels = listFrom(response, 'channels');
		if (!activeChannel && channels.length > 0) {
			activeChannel = channels[0];
		}
	}

	async function refreshChannel() {
		if (!activeChannel) {
			messages = [];
			searchResults = [];
			pinnedMessages = [];
			presence = [];
			typingUsers = [];
			return;
		}

		const channelId = channelIdOf(activeChannel);
		const [channelResponse, messageResponse, pinResponse, presenceResponse, typingResponse, prefResponse] = await Promise.all([
			collabMsgApi.channel(channelId),
			collabMsgApi.messages(channelId),
			collabMsgApi.pins(channelId),
			collabMsgApi.channelPresence(channelId),
			collabMsgApi.typing(channelId),
			collabMsgApi.notificationPreferences(currentUserId())
		]);

		activeChannel = channelResponse as Entity;
		messages = listFrom(messageResponse, 'messages');
		pinnedMessages = listFrom(pinResponse, 'messages');
		presence = listFrom(presenceResponse, 'presence');
		typingUsers = Array.isArray((typingResponse as Entity).typing_users)
			? ((typingResponse as Entity).typing_users as string[])
			: [];
		notificationPreferences = listFrom(prefResponse, 'preferences');
	}

	async function refreshAll() {
		refreshing = true;
		error = '';
		try {
			await Promise.all([
				loadStatus(),
				currentUserId()
					? collabMsgApi.setPresence(currentUserId(), presenceStatus, statusText)
					: Promise.resolve(),
				loadChannels()
			]);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			refreshing = false;
			loading = false;
		}
	}

	async function selectChannel(channel: Entity) {
		activeChannel = channel;
		error = '';
		try {
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function createChannel() {
		if (!currentUserId()) {
			error = 'Sign in to create a channel';
			return;
		}
		error = '';
		try {
			const members = invitees
				.split(',')
				.map((value) => value.trim())
				.filter(Boolean);
			activeChannel = await collabMsgApi.createChannel(
				channelName,
				channelType,
				currentUserId(),
				channelDescription,
				members
			);
			addToast('Channel created', 'success');
			await Promise.all([loadStatus(), loadChannels()]);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function openDirectMessage() {
		if (!currentUserId()) {
			error = 'Sign in to open direct messages';
			return;
		}
		error = '';
		try {
			activeChannel = await collabMsgApi.dm(currentUserId(), dmPartner);
			addToast('Direct message ready', 'success');
			await Promise.all([loadStatus(), loadChannels()]);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function updatePresence() {
		if (!currentUserId()) {
			error = 'Sign in to update presence';
			return;
		}
		error = '';
		try {
			await collabMsgApi.setPresence(currentUserId(), presenceStatus, statusText);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function signalTyping() {
		if (!activeChannel) return;
		if (!currentUserId()) return;
		error = '';
		try {
			await collabMsgApi.setTyping(channelIdOf(activeChannel), currentUserId());
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function clearTypingIndicator() {
		if (!activeChannel) return;
		if (!currentUserId()) return;
		error = '';
		try {
			await collabMsgApi.clearTyping(channelIdOf(activeChannel), currentUserId());
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function sendMessage() {
		if (!activeChannel || !messageDraft.trim()) return;
		if (!currentUserId()) {
			error = 'Sign in to send messages';
			return;
		}
		error = '';
		try {
			await collabMsgApi.sendMessage(
				channelIdOf(activeChannel),
				currentUserId(),
				messageDraft.trim()
			);
			await collabMsgApi.clearTyping(channelIdOf(activeChannel), currentUserId());
			addToast('Message sent', 'success');
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function searchMessages() {
		if (!searchQuery.trim()) {
			searchResults = [];
			return;
		}
		error = '';
		try {
			const response = await collabMsgApi.search(searchQuery.trim(), activeChannel ? channelIdOf(activeChannel) : undefined);
			searchResults = listFrom(response, 'messages');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function pinLatest() {
		const latest = latestMessage();
		if (!latest) return;
		error = '';
		try {
			await collabMsgApi.pin(messageIdOf(latest));
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function reactToLatest() {
		const latest = latestMessage();
		if (!latest) return;
		if (!currentUserId()) return;
		error = '';
		try {
			await collabMsgApi.addReaction(messageIdOf(latest), currentUserId(), reactionEmoji);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function editLatest() {
		const latest = latestMessage();
		if (!latest || !editedDraft.trim()) return;
		if (!currentUserId()) return;
		error = '';
		try {
			await collabMsgApi.editMessage(messageIdOf(latest), currentUserId(), editedDraft.trim());
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function saveNotificationLevel() {
		if (!activeChannel) return;
		if (!currentUserId()) return;
		error = '';
		try {
			await collabMsgApi.setNotificationPreference(
				currentUserId(),
				channelIdOf(activeChannel),
				notificationLevel
			);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function archiveActiveChannel() {
		if (!activeChannel) return;
		error = '';
		try {
			await collabMsgApi.archive(channelIdOf(activeChannel));
			addToast('Channel archived', 'info');
			activeChannel = null;
			await Promise.all([loadStatus(), loadChannels()]);
			await refreshChannel();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(refreshAll);
</script>

<svelte:head><title>Realtime Collaboration — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Realtime Collaboration</h2>
				<p class="subtitle">
					Phase 57 messaging compatibility layer: channels, direct messages, presence, typing, pins, search, reactions, and notification preferences over REST.
				</p>
			</div>
			<Button variant="secondary" onclick={refreshAll} loading={refreshing}>
				{#snippet children()}Refresh channels{/snippet}
			</Button>
		</div>
		<div class="header-actions">
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
			<a href="/app/alerts"><Button variant="secondary" size="sm">Alerts</Button></a>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			{#if error}
				<Card><p class="error">{error}</p></Card>
			{/if}

			<div class="hero-grid">
				<Card>
					<p class="eyebrow">Service</p>
					<p class="metric">{String(status?.status ?? 'unknown')}</p>
					<p class="muted">Channels: {String(status?.active_channels ?? 0)}</p>
				</Card>
				<Card>
					<p class="eyebrow">Messages</p>
					<p class="metric">{String(status?.total_messages ?? 0)}</p>
					<p class="muted">Online users: {String(status?.online_users ?? 0)}</p>
				</Card>
				<Card>
					<p class="eyebrow">Active channel</p>
					<p class="metric">{activeChannel ? String(activeChannel.name ?? activeChannel.id) : 'none'}</p>
					<p class="muted">Pins: {pinnedMessages.length}</p>
				</Card>
			</div>

			<div class="layout">
				<section class="sidebar-stack">
					<Card>
						<div class="form-card">
							<h3>Create channel</h3>
							<Input label="Channel name" bind:value={channelName} />
							<Input label="Description" bind:value={channelDescription} />
							<Input label="Initial members" bind:value={invitees} />
							<label class="select-group">
								<span class="label">Channel type</span>
								<select bind:value={channelType}>
									<option value="public">public</option>
									<option value="private">private</option>
									<option value="announcement">announcement</option>
								</select>
							</label>
							<Button variant="primary" onclick={createChannel}>Create channel</Button>
						</div>
					</Card>

					<Card>
						<div class="form-card compact">
							<h3>Direct message</h3>
							<Input label="Partner ID" bind:value={dmPartner} />
							<Button variant="secondary" onclick={openDirectMessage}>Open direct message</Button>
						</div>
					</Card>

					<Card>
						<div class="form-card compact">
							<h3>Presence</h3>
							<label class="select-group">
								<span class="label">Status</span>
								<select bind:value={presenceStatus}>
									<option value="online">online</option>
									<option value="away">away</option>
									<option value="busy">busy</option>
									<option value="offline">offline</option>
								</select>
							</label>
							<Input label="Status text" bind:value={statusText} />
							<Button variant="secondary" onclick={updatePresence}>Update presence</Button>
						</div>
					</Card>

					<section>
						<h3>Channels</h3>
						<div class="stack">
							{#each channels as channel}
								<Card>
									<button class="channel-card" onclick={() => selectChannel(channel)}>
										<div class="card-header">
											<strong>{String(channel.name ?? channel.id)}</strong>
											<Badge variant={channel.channel_type === 'direct' ? 'info' : 'success'}>
												{String(channel.channel_type ?? 'channel')}
											</Badge>
										</div>
										<p class="meta">{String((channel.members as string[] | undefined)?.length ?? 0)} members</p>
									</button>
								</Card>
							{/each}
							{#if channels.length === 0}
								<Card><div class="empty">No channels yet.</div></Card>
							{/if}
						</div>
					</section>
				</section>

				<section class="main-stack">
					<Card>
						<div class="form-card">
							<div class="card-header">
								<div>
									<h3>Conversation</h3>
									<p class="meta">Current channel: {activeChannel ? String(activeChannel.name ?? activeChannel.id) : 'none selected'}</p>
								</div>
								<Button variant="secondary" size="sm" onclick={archiveActiveChannel} disabled={!activeChannel}>
									Archive channel
								</Button>
							</div>
							<label class="textarea-group">
								<span class="label">Message draft</span>
								<textarea bind:value={messageDraft} rows="4"></textarea>
							</label>
							<div class="action-row">
								<Button variant="secondary" onclick={signalTyping} disabled={!activeChannel}>Signal typing</Button>
								<Button variant="secondary" onclick={clearTypingIndicator} disabled={!activeChannel}>Clear typing</Button>
								<Button variant="primary" onclick={sendMessage} disabled={!activeChannel || !messageDraft.trim()}>Send message</Button>
							</div>
						</div>
					</Card>

					<Card>
						<div class="form-card compact">
							<h3>Latest message controls</h3>
							<Input label="Edited content" bind:value={editedDraft} />
							<Input label="Reaction keyword" bind:value={reactionEmoji} />
							<div class="action-row">
								<Button variant="secondary" size="sm" onclick={editLatest} disabled={!latestMessage()}>Edit latest</Button>
								<Button variant="secondary" size="sm" onclick={reactToLatest} disabled={!latestMessage()}>React to latest</Button>
								<Button variant="secondary" size="sm" onclick={pinLatest} disabled={!latestMessage()}>Pin latest</Button>
							</div>
						</div>
					</Card>

					<Card>
						<div class="form-card compact">
							<h3>Search and notifications</h3>
							<Input label="Search query" bind:value={searchQuery} />
							<div class="action-row">
								<Button variant="secondary" onclick={searchMessages} disabled={!searchQuery.trim()}>Search messages</Button>
								<label class="select-group grow">
									<span class="label">Notification level</span>
									<select bind:value={notificationLevel}>
										<option value="all">all</option>
										<option value="mentions">mentions</option>
										<option value="none">none</option>
									</select>
								</label>
								<Button variant="primary" onclick={saveNotificationLevel} disabled={!activeChannel}>Save notification level</Button>
							</div>
							{#if notificationPreferences.length > 0}
								<div class="notification-summary">
									{#each notificationPreferences as pref}
										<div class="summary-row">
											<span>{String(pref.channel_id ?? 'channel')}</span>
											<Badge variant="info">{String(pref.level ?? 'all')}</Badge>
										</div>
									{/each}
								</div>
							{/if}
							<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
								<a href="/app/notifications"><Button variant="ghost" size="sm">Open notification center</Button></a>
								<a href="/app/alerts"><Button variant="ghost" size="sm">Open alerts</Button></a>
							</div>
						</div>
					</Card>

					<div class="three-up">
						<section>
							<h3>Messages</h3>
							<div class="stack">
								{#each messages as message}
									<Card>
										<div class="message-row">
											<div class="card-header">
												<strong>{String(message.sender_id ?? 'unknown')}</strong>
												<span class="meta">{String(message.message_type ?? 'text')}</span>
											</div>
											<p>{String(message.content ?? '')}</p>
											{#if message.reactions && Object.keys(message.reactions as Record<string, unknown>).length > 0}
												<div class="reaction-list">
													{#each Object.entries(message.reactions as Record<string, unknown>) as [emoji, users]}
														<Badge variant="warning">{emoji}: {Array.isArray(users) ? users.length : 0}</Badge>
													{/each}
												</div>
											{/if}
										</div>
									</Card>
								{/each}
								{#if messages.length === 0}
									<Card><div class="empty">No messages in this channel yet.</div></Card>
								{/if}
							</div>
						</section>

						<section>
							<h3>Pinned</h3>
							<div class="stack">
								{#each pinnedMessages as message}
									<Card>
										<div class="pin-card">
											<strong>{String(message.sender_id ?? 'unknown')}</strong>
											<p>{String(message.content ?? '')}</p>
										</div>
									</Card>
								{/each}
								{#if pinnedMessages.length === 0}
									<Card><div class="empty">Nothing pinned yet.</div></Card>
								{/if}
							</div>
						</section>

						<section>
							<h3>Search results</h3>
							<div class="stack">
								{#each searchResults as result}
									<Card>
										<div class="search-result-card">
											<strong>{String(result.sender_id ?? 'unknown')}</strong>
											<p>{String(result.content ?? '')}</p>
										</div>
									</Card>
								{/each}
								{#if searchResults.length === 0}
									<Card><div class="empty">Search results appear here.</div></Card>
								{/if}
							</div>
						</section>
					</div>

					<div class="three-up">
						<section>
							<h3>Presence</h3>
							<div class="stack">
								{#each presence as item}
									<Card>
										<div class="presence-card">
											<div class="card-header">
												<strong>{String(item.user_id ?? 'user')}</strong>
												<Badge variant="success">{String(item.status ?? 'unknown')}</Badge>
											</div>
											<p class="meta">{String(item.status_text ?? '')}</p>
										</div>
									</Card>
								{/each}
								{#if presence.length === 0}
									<Card><div class="empty">Presence appears once the active channel has members.</div></Card>
								{/if}
							</div>
						</section>

						<section>
							<h3>Typing</h3>
							<Card>
								<div class="typing-summary">
									{#if typingUsers.length > 0}
										{#each typingUsers as user}
											<Badge variant="warning">{user}</Badge>
										{/each}
									{:else}
										<p class="empty compact">No active typing indicators.</p>
									{/if}
								</div>
							</Card>
						</section>

						<section>
							<h3>Channel metadata</h3>
							<Card>
								<div class="metadata-card">
									<p class="meta">Channel ID: {activeChannel ? channelIdOf(activeChannel) : 'n/a'}</p>
									<p class="meta">Archived: {activeChannel ? String(activeChannel.archived ?? false) : 'false'}</p>
									<p class="meta">Members: {activeChannel ? String((activeChannel.members as string[] | undefined)?.join(', ') ?? '') : 'n/a'}</p>
								</div>
							</Card>
						</section>
					</div>
				</section>
			</div>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 1180px; }
	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin: 0; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
	.hero-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.9rem;
		margin-bottom: 1rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(280px, 320px) minmax(0, 1fr);
		gap: 1rem;
	}
	.sidebar-stack, .main-stack, .stack {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.three-up {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 0.9rem;
	}
	.form-card, .message-row, .pin-card, .search-result-card, .presence-card, .metadata-card {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem;
	}
	.channel-card {
		width: 100%;
		background: none;
		border: none;
		padding: 1rem;
		text-align: left;
		font: inherit;
		color: inherit;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.card-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}
	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: flex-end;
	}
	.grow { flex: 1; min-width: 180px; }
	.label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--text-secondary);
	}
	.select-group, .textarea-group {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
	select, textarea {
		padding: 0.65rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		font: inherit;
	}
	textarea {
		min-height: 5.5rem;
		resize: vertical;
	}
	select:focus, textarea:focus {
		outline: none;
		border-color: var(--accent-cyan);
		box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.1);
	}
	.eyebrow {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		margin: 0 0 0.35rem;
	}
	.metric { font-size: 1.2rem; font-weight: 700; margin: 0; }
	.meta { color: var(--text-secondary); font-size: 0.84rem; margin: 0; }
	.reaction-list, .typing-summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.notification-summary {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.summary-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}
	.empty {
		padding: 1.5rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.875rem;
	}
	.compact.empty { padding: 0; text-align: left; }
	.error {
		margin: 0;
		padding: 1rem;
		color: var(--accent-red);
	}
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 700px) {
		.page-header, .card-header, .summary-row {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
