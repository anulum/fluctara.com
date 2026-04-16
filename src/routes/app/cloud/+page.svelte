<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cloud & Clinical Suite
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { clinicalApi, dataApi, mobilePwaApi, privacyApi, researchApi, syncApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type Entity = Record<string, unknown>;

	type Tab = 'cloud' | 'protocols' | 'mobile' | 'clinical';

	const STORAGE_KEY = 'fluctara:cloud-suite';

	const relatedSurfaces = [
		{ href: '/app/sync', label: 'Sync Center' },
		{ href: '/app/studies', label: 'Studies' },
		{ href: '/app/research', label: 'Research' },
		{ href: '/app/clinical', label: 'Clinical' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/profile-transfer', label: 'Profile Transfer' },
		{ href: '/app/privacy', label: 'Privacy' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	let loading = $state(true);
	let refreshing = $state(false);
	let activeTab = $state<Tab>('cloud');
	let connected = $state(false);
	let cloudUserId = $state('');
	let cloudEmail = $state('');
	let cloudIdentity = $state('');
	let manifest = $state<Entity | null>(null);
	let mobileHealth = $state<Entity | null>(null);
	let mobileConfig = $state<Entity | null>(null);
	let quickSessions = $state<Entity[]>([]);
	let backups = $state<Entity[]>([]);
	let sharedProtocols = $state<Entity[]>([]);
	let selectedProtocol = $state<Entity | null>(null);
	let communityInsights = $state<Entity[]>([]);
	let studies = $state<Entity[]>([]);
	let studyTemplates = $state<Entity[]>([]);
	let selectedStudy = $state<Entity | null>(null);
	let statistics = $state<Entity | null>(null);
	let consent = $state<Entity | null>(null);
	let consentCheckResult = $state<Entity | null>(null);
	let exportResult = $state<Entity | null>(null);
	let compliance = $state<Entity | null>(null);
	let checklist = $state<Entity | null>(null);
	let criteria = $state<Entity | null>(null);
	let studyCreationResult = $state<Entity | null>(null);
	let validationSummary = $state<Entity | null>(null);
	let studyTitle = $state('');
	let studyDescription = $state('');
	let studyPi = $state('');
	let studyInstitution = $state('');
	let studyIrb = $state('');
	let consentUser = $state('');
	let consentStudy = $state('');
	let consentVersion = $state('1.0');
	let consentText = $state('');
	let checkUser = $state('');
	let checkStudy = $state('');
	let exportUser = $state('');
	let exportDataJson = $state('{"eeg":[1,2,3],"hrv":[800,810,790]}');
	let exportFormat = $state('json');
	let exportStudyId = $state('');
	let protocolGoalFilter = $state('');
	let validationEeg = $state('[[1.1,1.2],[1.0,0.9]]');
	let validationRate = $state('256');
	let validationChannels = $state('["Fp1","Fp2"]');
	let validationHrv = $state('[800,810,790,805]');
	let backupSessionId = $state(`cloud-${Date.now()}`);
	let backupDataJson = $state('{"state":"ready"}');
	let backupEncrypt = $state(false);
	let shareName = $state('My Protocol');
	let shareDescription = $state('Created from the cloud suite.');
	let shareGoal = $state('focus');
	let shareParams = $state('{"beat_frequency":10,"duration":1200}');
	let shareTags = $state('focus, starter');
	let deviceId = $state(auth.user?.id ? `mobile-${auth.user.id}` : 'mobile');
	let platform = $state('web');
	let pushToken = $state('');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Cloud suite request failed';
	}

	function currentUserId(): string {
		return cloudUserId.trim() || auth.user?.id || '';
	}

	function parseJson(value: string): Record<string, unknown> {
		try {
			const parsed = JSON.parse(value);
			return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
		} catch {
			return { raw: value };
		}
	}

	function listFrom(payload: unknown, key: string): Entity[] {
		if (Array.isArray(payload)) return payload as Entity[];
		if (payload && typeof payload === 'object') {
			const record = payload as Entity;
			const candidate = record[key];
			if (Array.isArray(candidate)) return candidate as Entity[];
		}
		return [];
	}

	function backupIdOf(backup: Entity): string {
		return String(backup.backup_id ?? backup.id ?? '');
	}

	function studyIdOf(study: Entity): string {
		return String(study.study_id ?? study.id ?? '');
	}

	function studyLabel(study: Entity): string {
		return String(study.title ?? study.name ?? study.study_id ?? study.id ?? 'study');
	}

	function protocolLabel(protocol: Entity): string {
		return String(protocol.name ?? protocol.title ?? protocol.protocol_id ?? protocol.id ?? 'protocol');
	}

	function protocolMatchesGoal(protocol: Entity): boolean {
		if (!protocolGoalFilter.trim()) return true;
		const goal = String(protocol.goal ?? protocol.protocol_goal ?? '').toLowerCase();
		return goal.includes(protocolGoalFilter.trim().toLowerCase());
	}

	function loadStoredIdentity() {
		if (!browser) return;
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as Partial<{ cloudUserId: string; cloudEmail: string; activeTab: Tab }>;
			cloudUserId = parsed.cloudUserId ?? cloudUserId;
			cloudEmail = parsed.cloudEmail ?? cloudEmail;
			if (parsed.activeTab) activeTab = parsed.activeTab;
		} catch {
			// ignore malformed storage
		}
	}

	function persistIdentity() {
		if (!browser) return;
		localStorage.setItem(STORAGE_KEY, JSON.stringify({
			cloudUserId,
			cloudEmail,
			activeTab
		}));
	}

	async function refreshCloud() {
		refreshing = true;
		try {
			connected = Boolean(currentUserId());
			await Promise.all([
				mobilePwaApi.manifest().then((data) => { manifest = data; }).catch(() => { manifest = null; }),
				mobilePwaApi.health().then((data) => { mobileHealth = data; }).catch(() => { mobileHealth = null; }),
				mobilePwaApi.config().then((data) => { mobileConfig = data; }).catch(() => { mobileConfig = null; }),
				mobilePwaApi.quickSessions().then((data) => { quickSessions = listFrom(data, 'presets'); }).catch(() => { quickSessions = []; }),
				currentUserId() ? syncApi.backups(currentUserId()).then((data) => { backups = data; }) : Promise.resolve(),
				syncApi.browse().then((data) => { sharedProtocols = data; }).catch(() => { sharedProtocols = []; }),
				currentUserId() ? dataApi.userData(currentUserId()).then((data) => { communityInsights = Object.entries(data).slice(0, 8).map(([key, value]) => ({ key, value })); }) : Promise.resolve(),
				researchApi.studies().then((data) => { studies = data; }).catch(() => { studies = []; }),
				researchApi.templates().then((data) => { studyTemplates = data; }).catch(() => { studyTemplates = []; }),
				currentUserId() ? privacyApi.consent(currentUserId()).then((data) => { consent = data; }) : Promise.resolve()
			]);
		} finally {
			refreshing = false;
			loading = false;
			persistIdentity();
		}
	}

	onMount(() => {
		loadStoredIdentity();
		void refreshCloud();
	});

	async function connectCloud() {
		if (!currentUserId()) {
			addToast('Enter a cloud user ID', 'error');
			return;
		}
		connected = true;
		persistIdentity();
		await refreshCloud();
		addToast('Cloud identity connected', 'success');
	}

	function disconnectCloud() {
		connected = false;
		cloudUserId = '';
		cloudEmail = '';
		persistIdentity();
		addToast('Cloud identity disconnected', 'info');
	}

	async function backupSession() {
		const userId = currentUserId();
		if (!userId) return;
		try {
			await syncApi.backup({
				user_id: userId,
				session_id: backupSessionId,
				data: parseJson(backupDataJson),
				encrypt: backupEncrypt
			});
			backups = await syncApi.backups(userId);
			addToast('Backup created', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function restoreBackup(backupId: string) {
		try {
			await syncApi.restore(backupId);
			addToast('Backup restored', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function shareProtocol() {
		const userId = currentUserId();
		if (!userId) return;
		try {
			await syncApi.share({
				user_id: userId,
				name: shareName,
				description: shareDescription,
				goal: shareGoal,
				parameters: parseJson(shareParams),
				tags: shareTags.split(',').map((tag) => tag.trim()).filter(Boolean)
			});
			sharedProtocols = await syncApi.browse();
			addToast('Protocol shared', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	function useProtocol(protocol: Entity) {
		selectedProtocol = protocol;
		addToast(`Loaded ${protocolLabel(protocol)}`, 'info');
	}

	async function rateProtocol(protocolId: string) {
		try {
			await syncApi.rate({ protocol_id: protocolId, rating: 5, user_id: currentUserId() || 'guest' });
			addToast('Protocol rated', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function createStudy() {
		if (!studyTitle.trim()) return;
		try {
			studyCreationResult = await researchApi.createStudy({
				title: studyTitle.trim(),
				description: studyDescription.trim(),
				principal_investigator: studyPi.trim(),
				institution: studyInstitution.trim(),
				irb_number: studyIrb.trim()
			});
			studies = [studyCreationResult, ...studies];
			addToast('Study created', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function selectStudy(study: Entity) {
		try {
			selectedStudy = await researchApi.study(studyIdOf(study));
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function loadStatistics() {
		if (!selectedStudy) return;
		try {
			statistics = await researchApi.statistics(studyIdOf(selectedStudy));
			addToast('Statistics loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function exportStudy() {
		const studyId = exportStudyId.trim() || (selectedStudy ? studyIdOf(selectedStudy) : '');
		if (!studyId) return;
		try {
			await researchApi.exportStudy(studyId);
			addToast('Study export queued', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function recordConsent() {
		if (!consentUser.trim() || !consentStudy.trim()) return;
		try {
			await privacyApi.grantConsent({
				user_id: consentUser.trim(),
				study_id: consentStudy.trim(),
				consent_version: consentVersion.trim(),
				consent_text: consentText.trim()
			});
			consent = await privacyApi.consent(consentUser.trim());
			addToast('Consent recorded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function checkConsent() {
		if (!checkUser.trim() || !checkStudy.trim()) return;
		try {
			consentCheckResult = await dataApi.consentCheck(checkUser.trim(), checkStudy.trim());
			addToast('Consent check loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function exportData() {
		if (!exportUser.trim()) return;
		try {
			const payload = await privacyApi.exportData(exportUser.trim());
			exportResult = {
				format: exportFormat.trim() || 'json',
				payload
			};
			addToast('Data export loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function loadCompliance() {
		try {
			compliance = await clinicalApi.compliance();
			checklist = await clinicalApi.regulatoryChecklist().catch(() => null);
			criteria = await clinicalApi.ceRequirements().catch(() => null);
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function validateClinicalData() {
		try {
			const eeg = parseJson(validationEeg);
			const hrv = parseJson(validationHrv);
			validationSummary = {
				eeg_channels: JSON.parse(validationChannels),
				sampling_rate_hz: Number(validationRate),
				eeg_sample_count: Array.isArray(eeg) ? eeg.length : 0,
				hrv_sample_count: Array.isArray(hrv) ? hrv.length : 0
			};
			addToast('Clinical validation summary prepared', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function registerDevice() {
		try {
			await mobilePwaApi.registerDevice(deviceId, platform, pushToken || undefined);
			addToast('Device registered', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}
</script>

<svelte:head>
	<title>Cloud & Clinical Suite — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone cloud-sync-panel parity</p>
			<h1>Cloud & Clinical Suite</h1>
			<p class="lede">Cloud backups, protocol sharing, mobile readiness, research studies, consent, and compliance in one surface.</p>
			<div class="hero-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={connected ? 'success' : 'warning'}>{connected ? 'connected' : 'guest'}</Badge>
			<Button variant="secondary" onclick={refreshCloud} loading={refreshing}>Refresh</Button>
		</div>
	</section>

	<div class="tabs">
		{#each [
			['cloud', 'Cloud Sync'],
			['protocols', 'Protocols'],
			['mobile', 'Mobile/PWA'],
			['clinical', 'Clinical Research']
		] as [tabId, label]}
			<button class:active={activeTab === tabId} onclick={() => { activeTab = tabId as Tab; persistIdentity(); }}>
				{label}
			</button>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if activeTab === 'cloud'}
			<section class="grid">
				<Card>
					<div class="panel">
						<h2>Connect to Cloud</h2>
						<p class="muted">Use a user ID and optional email to anchor backups and sharing.</p>
						<Input label="User ID" bind:value={cloudUserId} />
						<Input label="Email" bind:value={cloudEmail} />
						<div class="actions">
							<Button variant="primary" onclick={connectCloud}>Connect</Button>
							<Button variant="ghost" onclick={disconnectCloud}>Disconnect</Button>
						</div>
						<p class="muted">Identity: {currentUserId() || 'not connected'}</p>
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Backups</h2>
						<Input label="Session ID" bind:value={backupSessionId} />
						<Input label="Session Data" bind:value={backupDataJson} />
						<label class="check-row">
							<input type="checkbox" bind:checked={backupEncrypt} />
							<span>Encrypt backup</span>
						</label>
						<Button variant="primary" onclick={backupSession}>Backup session</Button>
						{#if backups.length > 0}
							<div class="stack">
								{#each backups as backup}
									<div class="row">
										<div>
											<strong>{backup.created_at ? new Date(String(backup.created_at)).toLocaleString() : backupIdOf(backup)}</strong>
											<p class="muted">{backup.note ?? backup.backup_id ?? backup.id}</p>
										</div>
										<Button variant="ghost" size="sm" onclick={() => restoreBackup(backupIdOf(backup))}>Restore</Button>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No backups yet.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Community Insights</h2>
						{#if communityInsights.length > 0}
							<div class="stack">
								{#each communityInsights as insight}
									<div class="row">
										<span>{String(insight.key)}</span>
										<span>{typeof insight.value === 'object' ? JSON.stringify(insight.value).slice(0, 80) : String(insight.value)}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No user data surfaced yet.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Protocol Snapshot</h2>
						<p class="muted">{sharedProtocols.length} shared protocols available.</p>
						<Input label="Filter by goal" bind:value={protocolGoalFilter} />
						{#if sharedProtocols.length > 0}
							{@const visibleProtocols = sharedProtocols.filter(protocolMatchesGoal)}
							<div class="stack">
								{#each visibleProtocols.slice(0, 6) as protocol}
									<div class="row">
										<div>
											<strong>{protocolLabel(protocol)}</strong>
											<p class="muted">{String(protocol.description ?? protocol.goal ?? '')}</p>
										</div>
										<div class="actions">
											<Button variant="ghost" size="sm" onclick={() => useProtocol(protocol)}>Use</Button>
											<Button variant="ghost" size="sm" onclick={() => rateProtocol(String(protocol.protocol_id ?? protocol.id ?? ''))}>Rate</Button>
										</div>
									</div>
								{/each}
							</div>
							{#if visibleProtocols.length === 0}
								<p class="empty">No protocols match that goal filter.</p>
							{/if}
						{/if}
						{#if selectedProtocol}
							<div class="stack">
								<h3>Selected protocol</h3>
								{#each Object.entries(selectedProtocol).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
			</section>
		{:else if activeTab === 'protocols'}
			<section class="grid">
				<Card>
					<div class="panel">
						<h2>Share a Protocol</h2>
						<Input label="Name" bind:value={shareName} />
						<Input label="Description" bind:value={shareDescription} />
						<Input label="Goal" bind:value={shareGoal} />
						<Input label="Parameters" bind:value={shareParams} />
						<Input label="Tags" bind:value={shareTags} />
						<Button variant="primary" onclick={shareProtocol}>Share protocol</Button>
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Shared Protocols</h2>
						{#if sharedProtocols.length > 0}
							<div class="stack">
								{#each sharedProtocols as protocol}
									<div class="row">
										<div>
											<strong>{String(protocol.name ?? protocol.protocol_id ?? 'Protocol')}</strong>
											<p class="muted">{String(protocol.description ?? protocol.goal ?? '')}</p>
										</div>
										<Button variant="ghost" size="sm" onclick={() => rateProtocol(String(protocol.protocol_id ?? protocol.id ?? ''))}>Rate</Button>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No shared protocols loaded yet.</p>
						{/if}
					</div>
				</Card>
			</section>
		{:else if activeTab === 'mobile'}
			<section class="grid">
				<Card>
					<div class="panel">
						<h2>Progressive Web App</h2>
						<p class="muted">{manifest ? String(manifest.name ?? manifest.short_name ?? '') : 'No manifest loaded yet.'}</p>
						<p class="muted">{mobileHealth ? String(mobileHealth.status ?? 'ready') : 'No health payload loaded yet.'}</p>
						<div class="actions">
							<Button variant="primary" onclick={() => addToast('Use the browser install prompt', 'info')}>Install app</Button>
							<a href="/app/mobile-pwa"><Button variant="ghost">Open Mobile App</Button></a>
						</div>
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Mobile Configuration</h2>
						{#if mobileConfig}
							{#each Object.entries(mobileConfig).slice(0, 8) as [key, value]}
								<div class="row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No mobile config loaded.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Quick Sessions</h2>
						{#if quickSessions.length > 0}
							<div class="stack">
								{#each quickSessions as preset}
									<div class="row">
										<div>
											<strong>{String(preset.name ?? preset.id ?? 'Preset')}</strong>
											<p class="muted">{String(preset.goal ?? preset.description ?? '')}</p>
										</div>
										<Badge variant="info">{String(preset.duration ?? '')}</Badge>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No quick sessions returned.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Register Device</h2>
						<Input label="Device ID" bind:value={deviceId} />
						<Input label="Platform" bind:value={platform} />
						<Input label="Push token" bind:value={pushToken} />
						<Button variant="primary" onclick={registerDevice}>Register device</Button>
					</div>
				</Card>
			</section>
		{:else if activeTab === 'clinical'}
			<section class="grid">
				<Card>
					<div class="panel">
						<h2>Create Study</h2>
						<Input label="Title" bind:value={studyTitle} />
						<Input label="Description" bind:value={studyDescription} />
						<Input label="Principal investigator" bind:value={studyPi} />
						<Input label="Institution" bind:value={studyInstitution} />
						<Input label="IRB number" bind:value={studyIrb} />
						<Button variant="primary" onclick={createStudy}>Create study</Button>
						{#if studyCreationResult}
							<p class="muted">Created: {studyLabel(studyCreationResult)}</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Consent Management</h2>
						<Input label="Participant ID" bind:value={consentUser} />
						<Input label="Study ID" bind:value={consentStudy} />
						<Input label="Consent version" bind:value={consentVersion} />
						<Input label="Consent summary" bind:value={consentText} />
						<div class="actions">
							<Button variant="primary" onclick={recordConsent}>Record consent</Button>
							<Button variant="ghost" onclick={checkConsent}>Check consent</Button>
						</div>
						{#if consent}
							<p class="muted">Consent record loaded for {currentUserId() || 'connected user'}</p>
						{/if}
						{#if consentCheckResult}
							<div class="stack">
								{#each Object.entries(consentCheckResult).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Data Export</h2>
						<Input label="User ID" bind:value={exportUser} />
						<Input label="Study ID" bind:value={exportStudyId} />
						<Input label="Data JSON" bind:value={exportDataJson} />
						<label>
							<span>Format</span>
							<select bind:value={exportFormat}>
								<option value="json">JSON</option>
								<option value="csv">CSV</option>
								<option value="edf">EDF+</option>
								<option value="bids">BIDS</option>
								<option value="fhir">FHIR</option>
							</select>
						</label>
						<div class="actions">
							<Button variant="primary" onclick={exportData}>Export data</Button>
							<Button variant="ghost" onclick={exportStudy}>Export study</Button>
						</div>
						{#if exportResult}
							<div class="stack">
								{#each Object.entries(exportResult).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Compliance & Validation</h2>
						<Button variant="secondary" onclick={loadCompliance}>Load compliance</Button>
						<Button variant="ghost" onclick={validateClinicalData}>Validate summary</Button>
						{#if compliance}
							<div class="stack">
								{#each Object.entries(compliance).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
						{#if checklist}
							<p class="muted">{Object.keys(checklist).length} checklist entries loaded</p>
						{/if}
						{#if criteria}
							<p class="muted">{Object.keys(criteria).length} criteria entries loaded</p>
						{/if}
						{#if validationSummary}
							<div class="stack">
								{#each Object.entries(validationSummary).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Study Library</h2>
						{#if studies.length > 0}
							<div class="stack">
								{#each studies.slice(0, 8) as study}
									<button class="row-btn" onclick={() => selectStudy(study)}>
										<div>
											<strong>{studyLabel(study)}</strong>
											<p class="muted">{String(study.description ?? '')}</p>
										</div>
										<Badge variant={study.status === 'active' ? 'success' : 'info'}>{String(study.status ?? 'draft')}</Badge>
									</button>
								{/each}
							</div>
						{:else}
							<p class="empty">No studies returned yet.</p>
						{/if}
						{#if selectedStudy}
							<div class="stack">
								{#each Object.entries(selectedStudy).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
								<Button variant="secondary" onclick={loadStatistics}>Statistics</Button>
							</div>
						{/if}
						{#if statistics}
							<div class="stack">
								{#each Object.entries(statistics).slice(0, 8) as [key, value]}
									<div class="row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<h2>Templates</h2>
						{#if studyTemplates.length > 0}
							<div class="stack">
								{#each studyTemplates.slice(0, 8) as template}
									<div class="row">
										<div>
											<strong>{String(template.name ?? template.template_id ?? 'Template')}</strong>
											<p class="muted">{String(template.description ?? '')}</p>
										</div>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No study templates returned.</p>
						{/if}
					</div>
				</Card>
			</section>
		{/if}
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1180px; }
	.hero {
		padding: 1.5rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.tabs { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.tabs button {
		padding: 0.75rem 1rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-secondary);
	}
	.tabs button.active {
		background: rgba(0, 212, 255, 0.14);
		color: var(--text-primary);
		border-color: var(--accent-cyan);
	}
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.8rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.check-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.85rem;
		color: var(--text-secondary);
	}
	.stack { display: flex; flex-direction: column; gap: 0.5rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { text-align: right; overflow-wrap: anywhere; color: var(--text-secondary); }
	.row-btn {
		padding: 0.8rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		text-align: left;
	}
	.center { display: flex; justify-content: center; padding: 3rem; }
	.empty { padding: 1rem; text-align: center; color: var(--text-muted); }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.row, .row-btn { flex-direction: column; align-items: flex-start; }
	}
</style>
