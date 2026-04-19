<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Research Collaboration Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { researchApi, researchCollabApi } from '$lib/api/endpoints';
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

	let studies = $state<Entity[]>([]);
	let dsas = $state<Entity[]>([]);
	let accessRequests = $state<Entity[]>([]);
	let comments = $state<Entity[]>([]);
	let commentThread = $state<Entity[]>([]);
	let sites = $state<Entity[]>([]);
	let versions = $state<Entity[]>([]);
	let activity = $state<Entity[]>([]);

	let activeStudyId = $state('');
	let activeDsaId = $state('');
	let activeCommentId = $state('');

	let workspaceTitle = $state('Phase 57 Coordination Study');
	let dsaTitle = $state('Cross-site EEG and HRV Sharing');
	let dsaParties = $state('Zurich Lab,Basel Clinic,FLUCTARA Core');
	let dsaPurpose = $state('Shared biomarker review and reproducibility analysis');
	let accessRequester = $state('auditor@test.local');
	let accessJustification = $state('Need read-only access to review collaboration readiness.');
	let commentBody = $state('Dataset handoff is ready for cross-site review.');
	let siteName = $state('Zurich Coordination Node');
	let siteInstitution = $state('Anulum Research Institute');
	let sitePi = $state(auth.user?.display_name ?? 'Research Lead');
	let targetEnrollment = $state('24');
	let versionTag = $state('v1.0.0');
	const relatedStations = [
		{ href: '/app/research', label: 'Research' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group' },
		{ href: '/app/partners', label: 'Partners' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/enterprise', label: 'Enterprise' }
	];

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Research collaboration request failed';
	}

	function currentUserId(): string {
		return auth.user?.id ?? '';
	}

	function currentUserName(): string {
		return auth.user?.display_name ?? 'Research Lead';
	}

	function studyIdOf(entity: Entity | null | undefined): string {
		return String(entity?.study_id ?? entity?.id ?? '');
	}

	function dsaIdOf(entity: Entity | null | undefined): string {
		return String(entity?.dsa_id ?? entity?.id ?? '');
	}

	function requestIdOf(entity: Entity | null | undefined): string {
		return String(entity?.request_id ?? entity?.id ?? '');
	}

	function siteIdOf(entity: Entity | null | undefined): string {
		return String(entity?.site_id ?? entity?.id ?? '');
	}

	function commentIdOf(entity: Entity | null | undefined): string {
		return String(entity?.comment_id ?? entity?.id ?? '');
	}

	function datasetIdFor(studyId: string): string {
		return `dataset-${studyId}`;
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

	async function loadStudies() {
		const response = await researchApi.studies();
		studies = listFrom(response, 'studies');
		if (!activeStudyId && studies.length > 0) {
			activeStudyId = studyIdOf(studies[0]);
		}
	}

	async function loadWorkspace(studyId = activeStudyId, focusDsaId = activeDsaId) {
		const [dsaResponse, siteResponse, accessResponse, activityResponse] = await Promise.all([
			researchCollabApi.dsas(studyId || undefined),
			researchCollabApi.sites(studyId || undefined),
			researchCollabApi.accessRequests(focusDsaId || undefined),
			researchCollabApi.activity(studyId || undefined, 25)
		]);
		dsas = listFrom(dsaResponse, 'dsas');
		sites = listFrom(siteResponse, 'sites');
		accessRequests = listFrom(accessResponse, 'requests');
		activity = listFrom(activityResponse, 'activity');

		if (!activeDsaId && dsas.length > 0) {
			activeDsaId = dsaIdOf(dsas[0]);
		}

		if (studyId) {
			const [commentResponse, versionResponse] = await Promise.all([
				researchCollabApi.comments(studyId),
				researchCollabApi.versions(datasetIdFor(studyId))
			]);
			comments = listFrom(commentResponse, 'comments');
			versions = listFrom(versionResponse, 'versions');
			if (!activeCommentId && comments.length > 0) {
				activeCommentId = commentIdOf(comments[0]);
			}
			if (activeCommentId) {
				const threadResponse = await researchCollabApi.thread(studyId, activeCommentId);
				commentThread = listFrom(threadResponse, 'thread');
			} else {
				commentThread = [];
			}
		} else {
			comments = [];
			commentThread = [];
			versions = [];
		}
	}

	async function refreshAll() {
		refreshing = true;
		error = '';
		try {
			await loadStudies();
			await loadWorkspace();
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			refreshing = false;
			loading = false;
		}
	}

	async function provisionWorkspace() {
		if (!currentUserId()) {
			error = 'Sign in to provision a workspace';
			return;
		}
		error = '';
		try {
			const created = await researchApi.createStudy({
				title: workspaceTitle,
				pi_id: currentUserId(),
				institution_id: 'inst-compat',
				target_enrollment: Number(targetEnrollment)
			});
			activeStudyId = studyIdOf(created);
			studies = [created as Entity, ...studies];
			addToast('Research workspace provisioned', 'success');
			await loadWorkspace(activeStudyId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function createDsa() {
		if (!activeStudyId) return;
		if (!currentUserId()) {
			error = 'Sign in to create a DSA';
			return;
		}
		error = '';
		try {
			const parties = dsaParties.split(',').map((value) => value.trim()).filter(Boolean);
			const created = await researchCollabApi.createDsa(
				activeStudyId,
				dsaTitle,
				parties.length > 0 ? parties : [currentUserName()],
				['eeg', 'hrv', 'session_summary'],
				dsaPurpose
			);
			activeDsaId = dsaIdOf(created);
			addToast('DSA created', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function activateDsa(dsaId: string) {
		error = '';
		try {
			await researchCollabApi.activateDsa(dsaId);
			activeDsaId = dsaId;
			addToast('DSA activated', 'success');
			await loadWorkspace(activeStudyId, dsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function requestAccess(dsaId: string) {
		if (!currentUserId()) {
			error = 'Sign in to request access';
			return;
		}
		error = '';
		try {
			await researchCollabApi.requestAccess(dsaId, accessRequester, accessJustification);
			activeDsaId = dsaId;
			addToast('Access request submitted', 'success');
			await loadWorkspace(activeStudyId, dsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function approveRequest(requestId: string) {
		if (!currentUserId()) {
			error = 'Sign in to review requests';
			return;
		}
		error = '';
		try {
			await researchCollabApi.reviewAccess(requestId, true, currentUserName(), 'Approved from collaboration cockpit');
			addToast('Access approved', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function addStudyComment() {
		if (!activeStudyId || !commentBody.trim()) return;
		if (!currentUserId()) {
			error = 'Sign in to add comments';
			return;
		}
		error = '';
		try {
			const created = await researchCollabApi.addComment(activeStudyId, currentUserName(), commentBody.trim());
			activeCommentId = commentIdOf(created);
			commentBody = '';
			addToast('Comment added', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function openThread(commentId: string) {
		if (!activeStudyId) return;
		error = '';
		try {
			activeCommentId = commentId;
			const response = await researchCollabApi.thread(activeStudyId, commentId);
			commentThread = listFrom(response, 'thread');
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function createSite() {
		if (!activeStudyId) return;
		error = '';
		try {
			await researchCollabApi.addSite(
				activeStudyId,
				siteName,
				siteInstitution,
				sitePi,
				Number(targetEnrollment)
			);
			addToast('Site added', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function activateSite(siteId: string) {
		error = '';
		try {
			await researchCollabApi.updateSiteStatus(siteId, 'active');
			await researchCollabApi.updateEnrollment(siteId, Number(targetEnrollment));
			addToast('Site activated', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function publishDatasetVersion() {
		if (!activeStudyId) return;
		error = '';
		try {
			await researchCollabApi.publishVersion(
				datasetIdFor(activeStudyId),
				versionTag,
				12,
				4096,
				'compat-preview-hash',
				currentUserName()
			);
			addToast('Dataset version published', 'success');
			await loadWorkspace(activeStudyId, activeDsaId);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(refreshAll);
</script>

<svelte:head><title>Research Collaboration — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Research Collaboration</h2>
				<p class="subtitle">
					Phase 53 collaboration workflow over the compat REST surface: workspace provisioning, DSAs, access review, study comments, site coordination, and dataset versioning.
				</p>
				<div class="quick-links">
					<a href="/app/sessions"><Button variant="secondary">Open Sessions</Button></a>
					{#each relatedStations as station}
						<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
					{/each}
				</div>
			</div>
			<Button variant="secondary" onclick={refreshAll} loading={refreshing}>
				{#snippet children()}Refresh workspace{/snippet}
			</Button>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			{#if error}
				<Card><p class="error">{error}</p></Card>
			{/if}

			<div class="hero-grid">
				<Card>
					<p class="eyebrow">Workspace</p>
					<p class="metric">{activeStudyId || 'not provisioned'}</p>
					<p class="muted">Studies available: {studies.length}</p>
				</Card>
				<Card>
					<p class="eyebrow">DSAs</p>
					<p class="metric">{dsas.length}</p>
					<p class="muted">Access requests: {accessRequests.length}</p>
				</Card>
				<Card>
					<p class="eyebrow">Sites</p>
					<p class="metric">{sites.length}</p>
					<p class="muted">Dataset versions: {versions.length}</p>
				</Card>
			</div>

			<section class="workspace-grid">
				<Card>
					<div class="form-card">
						<h3>Provision workspace</h3>
						<Input label="Study title" bind:value={workspaceTitle} />
						<Input label="Target enrollment" type="number" bind:value={targetEnrollment} />
						<Button variant="primary" onclick={provisionWorkspace}>Provision workspace</Button>
					</div>
				</Card>

				<Card>
					<div class="form-card">
						<h3>Create DSA</h3>
						<Input label="DSA title" bind:value={dsaTitle} />
						<Input label="Parties (comma separated)" bind:value={dsaParties} />
						<label class="textarea-group">
							<span class="label">Purpose</span>
							<textarea bind:value={dsaPurpose} rows="4"></textarea>
						</label>
						<Button variant="primary" onclick={createDsa} disabled={!activeStudyId}>Create DSA</Button>
					</div>
				</Card>

				<Card>
					<div class="form-card">
						<h3>Study comments</h3>
						<label class="textarea-group">
							<span class="label">Comment</span>
							<textarea bind:value={commentBody} rows="4"></textarea>
						</label>
						<Button variant="primary" onclick={addStudyComment} disabled={!activeStudyId || !commentBody.trim()}>
							Add study comment
						</Button>
					</div>
				</Card>

				<Card>
					<div class="form-card">
						<h3>Site coordination</h3>
						<Input label="Site name" bind:value={siteName} />
						<Input label="Institution" bind:value={siteInstitution} />
						<Input label="PI / lead" bind:value={sitePi} />
						<Button variant="primary" onclick={createSite} disabled={!activeStudyId}>Add site</Button>
					</div>
				</Card>
			</section>

			<div class="content-grid">
				<section>
					<h3>Data-sharing agreements</h3>
					<div class="stack">
						{#each dsas as dsa}
							<Card>
								<div class="dsa-card">
									<div class="card-header">
										<strong>{dsa.title ?? dsa.dsa_id}</strong>
										<Badge variant={dsa.status === 'active' ? 'success' : dsa.status === 'revoked' ? 'danger' : 'warning'}>
											{String(dsa.status ?? 'draft')}
										</Badge>
									</div>
									<p class="meta">{(dsa.parties as string[] | undefined)?.join(' · ') ?? 'No parties'}</p>
									<p class="meta">Study: {String(dsa.study_id ?? 'n/a')}</p>
									<div class="action-row">
										<Button variant="secondary" size="sm" onclick={() => activateDsa(dsaIdOf(dsa))} disabled={dsa.status === 'active'}>
											Activate
										</Button>
										<Button variant="secondary" size="sm" onclick={() => requestAccess(dsaIdOf(dsa))}>
											Request access
										</Button>
									</div>
								</div>
							</Card>
						{/each}
						{#if dsas.length === 0}
							<Card><div class="empty">Provision a workspace and create the first DSA.</div></Card>
						{/if}
					</div>
				</section>

				<section>
					<h3>Access review</h3>
					<Card>
						<div class="form-card compact">
							<Input label="Requester" bind:value={accessRequester} />
							<label class="textarea-group">
								<span class="label">Justification</span>
								<textarea bind:value={accessJustification} rows="3"></textarea>
							</label>
						</div>
					</Card>
					<div class="stack">
						{#each accessRequests as request}
							<Card>
								<div class="access-request-card">
									<div class="card-header">
										<strong>{String(request.requester ?? request.request_id)}</strong>
										<Badge variant={request.status === 'approved' ? 'success' : request.status === 'denied' ? 'danger' : 'warning'}>
											{String(request.status ?? 'pending')}
										</Badge>
									</div>
									<p class="meta">{String(request.justification ?? 'No justification')}</p>
									<Button variant="primary" size="sm" onclick={() => approveRequest(requestIdOf(request))} disabled={request.status === 'approved'}>
										Approve request
									</Button>
								</div>
							</Card>
						{/each}
						{#if accessRequests.length === 0}
							<Card><div class="empty">No access requests yet.</div></Card>
						{/if}
					</div>
				</section>

				<section>
					<h3>Sites</h3>
					<div class="stack">
						{#each sites as site}
							<Card>
								<div class="site-card">
									<div class="card-header">
										<strong>{site.name ?? site.site_id}</strong>
										<Badge variant={site.status === 'active' ? 'success' : 'info'}>
											{String(site.status ?? 'planned')}
										</Badge>
									</div>
									<p class="meta">{String(site.institution ?? 'Unknown institution')}</p>
									<p class="meta">Enrollment: {String(site.current_enrollment ?? 0)} / {String(site.target_enrollment ?? targetEnrollment)}</p>
									<Button variant="secondary" size="sm" onclick={() => activateSite(siteIdOf(site))}>
										Activate site
									</Button>
								</div>
							</Card>
						{/each}
						{#if sites.length === 0}
							<Card><div class="empty">No collaboration sites yet.</div></Card>
						{/if}
					</div>
				</section>
			</div>

			<div class="content-grid">
				<section>
					<div class="section-header">
						<h3>Comments</h3>
						<Button variant="secondary" size="sm" onclick={publishDatasetVersion} disabled={!activeStudyId}>
							Publish dataset version
						</Button>
					</div>
					<Input label="Version tag" bind:value={versionTag} />
					<div class="stack">
						{#each comments as comment}
							<Card>
								<div class="comment-card">
									<div class="card-header">
										<strong>{String(comment.author ?? 'Unknown')}</strong>
										<span class="meta">{String(comment.created_at ?? '')}</span>
									</div>
									<p>{String(comment.body ?? '')}</p>
									<Button variant="secondary" size="sm" onclick={() => openThread(commentIdOf(comment))}>
										View thread
									</Button>
								</div>
							</Card>
						{/each}
						{#if comments.length === 0}
							<Card><div class="empty">No study comments yet.</div></Card>
						{/if}
					</div>
				</section>

				<section>
					<h3>Dataset versions</h3>
					<div class="stack">
						{#each versions as version}
							<Card>
								<div class="version-card">
									<div class="card-header">
										<strong>{String(version.version_tag ?? version.version_id)}</strong>
										<Badge variant="info">{String(version.dataset_id ?? 'dataset')}</Badge>
									</div>
									<p class="meta">Published: {String(version.created_at ?? 'n/a')}</p>
								</div>
							</Card>
						{/each}
						{#if versions.length === 0}
							<Card><div class="empty">No dataset versions published yet.</div></Card>
						{/if}
					</div>
				</section>

				<section>
					<h3>Comment thread</h3>
					<Card>
						<div class="research-collab-thread">
							{#if activeCommentId}
								<p class="meta">Parent comment: {activeCommentId}</p>
							{/if}
							{#if commentThread.length > 0}
								{#each commentThread as item}
									<div class="thread-item">
										<strong>{String(item.author ?? 'Unknown')}</strong>
										<p>{String(item.body ?? '')}</p>
									</div>
								{/each}
							{:else}
								<p class="empty compact">Replies are empty in the current compat seed state until explicit child comments are created.</p>
							{/if}
						</div>
					</Card>
				</section>
			</div>

			<section>
				<h3>Activity feed</h3>
				<Card>
					<div class="research-collab-activity">
						{#if activity.length > 0}
							{#each activity as item}
								<div class="activity-item">
									<strong>{String(item.event ?? item.type ?? item.id ?? 'activity')}</strong>
									<span class="meta">{String(item.created_at ?? '')}</span>
								</div>
							{/each}
						{:else}
							<p class="empty compact">The current compatibility backend returns an empty activity feed by design.</p>
						{/if}
					</div>
				</Card>
			</section>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 1100px; }
	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}
	.quick-links {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin-top: 0.75rem;
	}
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin: 0; }
	.hero-grid, .workspace-grid, .content-grid {
		display: grid;
		gap: 0.9rem;
		margin-bottom: 1rem;
	}
	.hero-grid { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
	.workspace-grid, .content-grid { grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
	.eyebrow {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		margin: 0 0 0.35rem;
	}
	.metric { font-size: 1.2rem; font-weight: 700; margin: 0; }
	.muted, .meta { color: var(--text-secondary); font-size: 0.84rem; margin: 0; }
	.form-card, .dsa-card, .access-request-card, .site-card, .comment-card, .version-card {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem;
	}
	.compact { gap: 0.6rem; }
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.card-header, .section-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}
	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.textarea-group {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
	.label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--text-secondary);
	}
	textarea {
		min-height: 6rem;
		padding: 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		font: inherit;
		resize: vertical;
	}
	textarea:focus {
		outline: none;
		border-color: var(--accent-cyan);
		box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.1);
	}
	.research-collab-thread, .research-collab-activity {
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.thread-item, .activity-item {
		padding-bottom: 0.75rem;
		border-bottom: 1px solid var(--border-subtle, var(--border));
	}
	.thread-item:last-child, .activity-item:last-child {
		padding-bottom: 0;
		border-bottom: 0;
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

	@media (max-width: 700px) {
		.page-header, .card-header, .section-header {
			flex-direction: column;
			align-items: flex-start;
		}

		.quick-links {
			justify-content: flex-start;
		}
	}
</style>
