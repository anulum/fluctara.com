<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Profile Transfer
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { auth } from '$lib/stores/auth.svelte';
	import { i18n } from '$lib/stores/i18n.svelte';
	import { settings } from '$lib/stores/settings.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { api } from '$lib/api/client';
	import { personalizationApi, profileApi, privacyApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	type SectionEntry = Record<string, unknown>;
	type TransferFormat = 'json' | 'portable' | 'encrypted';
	type TransferMode = 'create_new' | 'replace' | 'merge' | 'skip_existing';
	type ImportValidation = {
		valid: boolean;
		errors: string[];
		warnings: string[];
		keys: string[];
		preview: Record<string, unknown> | null;
	};

	const sectionCatalogueFallback: SectionEntry[] = [
		{ id: 'identity', name: 'Identity', description: 'User identification and account fields' },
		{ id: 'birth_data', name: 'Birth Data', description: 'Birth information for timing and profile context' },
		{ id: 'biometric', name: 'Biometric', description: 'Physiological measurements and runtime body data' },
		{ id: 'constitutional', name: 'Constitutional', description: 'Constitution, Ayurvedic and meditation context' },
		{ id: 'cgp_data', name: 'CGP Data', description: 'Calculated CGP / CGS data and derived profile state' },
		{ id: 'preferences', name: 'Preferences', description: 'Session, audio, and application preferences' },
		{ id: 'contraindications', name: 'Contraindications', description: 'Health constraints and medications' },
		{ id: 'session_history', name: 'Session History', description: 'Session totals and timestamps' }
	];

	const relatedSurfaces = [
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/privacy', label: 'Privacy' },
		{ href: '/app/cloud', label: 'Cloud Suite' },
		{ href: '/app/sync', label: 'Sync Center' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	const transferFormats: { id: TransferFormat; name: string; description: string }[] = [
		{ id: 'json', name: 'JSON', description: 'Plain JSON export and import' },
		{ id: 'portable', name: 'Portable', description: 'Compressed package for transfer' },
		{ id: 'encrypted', name: 'Encrypted', description: 'Password-protected package' }
	];

	const transferModes: { id: TransferMode; name: string; description: string }[] = [
		{ id: 'create_new', name: 'Create new', description: 'Always create a new profile on import' },
		{ id: 'replace', name: 'Replace', description: 'Replace the target profile if present' },
		{ id: 'merge', name: 'Merge', description: 'Merge imported sections into the target profile' },
		{ id: 'skip_existing', name: 'Skip existing', description: 'Abort if the target profile already exists' }
	];

	let loading = $state(true);
	let exportBusy = $state(false);
	let importBusy = $state(false);
	let validating = $state(false);

	let sectionCatalogue = $state<SectionEntry[]>([]);
	let selectedSections = $state<string[]>([]);
	let adaptiveProfile = $state<Record<string, unknown> | null>(null);
	let privacyConsent = $state<Record<string, unknown> | null>(null);

	let exportFormat = $state<TransferFormat>('json');
	let exportPassword = $state('');
	let includeSensitive = $state(false);
	let exportResponse = $state<Record<string, unknown> | null>(null);
	let exportPreview = $state<Record<string, unknown> | null>(null);

	let importFormat = $state<TransferFormat>('json');
	let importMode = $state<TransferMode>('create_new');
	let importPassword = $state('');
	let importNewUserId = $state('');
	let importData = $state('');
	let importValidation = $state<ImportValidation | null>(null);
	let importResponse = $state<Record<string, unknown> | null>(null);

	function sectionId(section: SectionEntry): string {
		return String(section.id ?? section.value ?? section.name ?? section.label ?? '');
	}

	function sectionName(section: SectionEntry): string {
		return String(section.name ?? section.label ?? section.id ?? section.value ?? 'Section');
	}

	function sectionDescription(section: SectionEntry): string {
		return String(section.description ?? section.note ?? '');
	}

	function currentUserId(): string {
		return auth.user?.id ?? '';
	}

	function currentDisplayName(): string {
		return auth.user?.display_name ?? auth.user?.email ?? 'Signed in user';
	}

	function asRecord(value: unknown): Record<string, unknown> | null {
		return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
	}

	function buildIdentitySection(): Record<string, unknown> {
		return {
			user_id: currentUserId(),
			display_name: auth.user?.display_name ?? '',
			username: auth.user?.email ?? '',
			email: includeSensitive ? auth.user?.email ?? '' : undefined,
			locale: i18n.locale
		};
	}

	function buildPreferencesSection(): Record<string, unknown> {
		return {
			api_url: settings.apiUrl,
			audio_output_id: settings.audioOutputId,
			locale: i18n.locale,
			display_name: auth.user?.display_name ?? '',
			include_sensitive: includeSensitive
		};
	}

	function buildSessionHistorySection(): Record<string, unknown> {
		const source = adaptiveProfile ?? {};
		return {
			total_sessions: Number(source.total_sessions ?? 0),
			total_minutes: Number(source.total_minutes ?? 0),
			last_session: source.last_session ?? null,
			created_at: source.created_at ?? null,
			updated_at: source.updated_at ?? null
		};
	}

	function buildSectionPayload(section: string): Record<string, unknown> | null {
		switch (section) {
			case 'identity':
				return buildIdentitySection();
			case 'birth_data':
				return asRecord(adaptiveProfile?.birth_data) ?? {
					locale: i18n.locale,
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
				};
			case 'biometric':
				return asRecord(adaptiveProfile?.biometric) ?? asRecord(adaptiveProfile?.bio) ?? null;
			case 'constitutional':
				return asRecord(adaptiveProfile?.constitutional) ?? null;
			case 'cgp_data':
				return asRecord(adaptiveProfile?.cgp_data) ?? {
					cgp_calculated: Boolean((adaptiveProfile ?? {}).cgp_calculated),
					cgp_data: (adaptiveProfile ?? {}).cgp_data ?? null
				};
			case 'preferences':
				return buildPreferencesSection();
			case 'contraindications':
				return asRecord(adaptiveProfile?.contraindications) ?? (privacyConsent ? { consent_state: privacyConsent } : null);
			case 'session_history':
				return buildSessionHistorySection();
			default:
				return asRecord((adaptiveProfile ?? {})[section]);
		}
	}

	function buildExportData(): Record<string, unknown> {
		const data: Record<string, unknown> = {
			_meta: {
				source: 'fluctara-profile-transfer',
				exported_at: new Date().toISOString(),
				format: exportFormat,
				include_sensitive: includeSensitive,
				selected_sections: selectedSections
			}
		};

		for (const section of selectedSections) {
			const payload = buildSectionPayload(section);
			if (payload) data[section] = payload;
		}

		data.profile_context = {
			user_id: currentUserId(),
			display_name: currentDisplayName(),
			settings: buildPreferencesSection(),
			privacy_consent: privacyConsent,
			adaptive_profile: adaptiveProfile
		};

		return data;
	}

	function downloadText(filename: string, text: string, mime = 'application/json') {
		if (!browser) return;
		const blob = new Blob([text], { type: mime });
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = filename;
		anchor.click();
		URL.revokeObjectURL(url);
	}

	function exportFilename(): string {
		const label = (auth.user?.display_name ?? auth.user?.email ?? 'profile').replace(/\s+/g, '_').toLowerCase();
		const ext = exportFormat === 'json' ? 'json' : 'ccwp';
		return `${label || 'profile'}_transfer.${ext}`;
	}

	async function loadContext() {
		const userId = currentUserId();
		try {
			const [sections, profile, consent] = await Promise.allSettled([
				profileApi.sections(),
				userId ? personalizationApi.profile(userId) : Promise.resolve(null),
				userId ? privacyApi.consent(userId) : Promise.resolve(null)
			]);

			if (sections.status === 'fulfilled') {
				sectionCatalogue = sections.value.length > 0 ? sections.value : sectionCatalogueFallback;
				selectedSections = sectionCatalogue.map(sectionId).filter(Boolean);
			} else {
				sectionCatalogue = sectionCatalogueFallback;
				selectedSections = sectionCatalogueFallback.map(sectionId);
			}

			if (profile.status === 'fulfilled') adaptiveProfile = asRecord(profile.value);
			if (consent.status === 'fulfilled') privacyConsent = asRecord(consent.value);

			exportPreview = buildExportData();
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadContext();
	});

	async function validateImport() {
		validating = true;
		try {
			const trimmed = importData.trim();
			const errors: string[] = [];
			const warnings: string[] = [];
			let parsed: Record<string, unknown> | null = null;

			if (!trimmed) {
				errors.push('Import payload is empty');
			} else if (importFormat === 'json') {
				try {
					parsed = JSON.parse(trimmed) as Record<string, unknown>;
					if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
						errors.push('JSON import must be an object');
					}
				} catch (err) {
					errors.push(err instanceof Error ? err.message : 'Invalid JSON payload');
				}
			} else {
				const portable = trimmed.startsWith('CCW_PROFILE_V1:') || trimmed.startsWith('CCW_PROFILE_V1_ENC:');
				if (!portable) errors.push('Portable imports must use the CCW_PROFILE_V1 header');
				if (importFormat === 'encrypted' && !importPassword.trim()) {
					errors.push('Encrypted imports require a password');
				}
			}

			if (parsed) {
				const keys = Object.keys(parsed).filter((key) => !key.startsWith('_'));
				if (keys.length === 0) warnings.push('No export sections found in the payload');
				importValidation = {
					valid: errors.length === 0,
					errors,
					warnings,
					keys,
					preview: asRecord(parsed._meta)
				};
			} else {
				importValidation = {
					valid: errors.length === 0,
					errors,
					warnings,
					keys: [],
					preview: null
				};
			}
		} finally {
			validating = false;
		}
	}

	async function exportProfilePackage() {
		exportBusy = true;
		try {
			const payload = {
				profile_data: buildExportData(),
				format: exportFormat,
				sections: selectedSections,
				include_sensitive: includeSensitive,
				password: exportFormat === 'encrypted' ? exportPassword.trim() : undefined
			};

			exportResponse = await api.post<Record<string, unknown>>('/api/v1/profile/export', payload);
			exportPreview = buildExportData();

			const exported = exportResponse?.data;
			if (typeof exported === 'string' && exported.length > 0) {
				importData = exported;
			} else {
				importData = JSON.stringify(exportResponse, null, 2);
			}

			addToast('Profile export generated', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Profile export failed', 'error');
		} finally {
			exportBusy = false;
		}
	}

	async function importProfilePackage() {
		importBusy = true;
		try {
			const payload = {
				data: importData.trim(),
				format: importFormat,
				mode: importMode,
				sections: selectedSections,
				password: importPassword.trim() || undefined,
				new_user_id: importNewUserId.trim() || undefined
			};

			importResponse = await api.post<Record<string, unknown>>('/api/v1/profile/import', payload);
			addToast('Profile import completed', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Profile import failed', 'error');
		} finally {
			importBusy = false;
		}
	}

	function downloadExportPackage() {
		const payload = exportResponse?.data;
		const text = typeof payload === 'string' && payload.length > 0
			? payload
			: JSON.stringify(exportResponse ?? buildExportData(), null, 2);
		downloadText(exportFilename(), text, 'application/json');
	}

	function selectAllSections() {
		selectedSections = sectionCatalogue.map(sectionId).filter(Boolean);
		exportPreview = buildExportData();
	}

	function clearSections() {
		selectedSections = [];
		exportPreview = buildExportData();
	}

	function toggleSensitive() {
		includeSensitive = !includeSensitive;
		exportPreview = buildExportData();
	}

	function syncPreview() {
		exportPreview = buildExportData();
	}
</script>

<svelte:head>
	<title>Profile Transfer — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone profile transfer</p>
			<h1>Export, validate, and import profiles</h1>
			<p class="lede">
				The standalone profile export/import workflow is now exposed as a dedicated Fluctara surface with
				selective section control, validation, transfer modes, and direct package import.
			</p>
			<div class="quick-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/profile"><Button variant="primary">Open profile</Button></a>
			<a href="/app/privacy"><Button variant="secondary">Open privacy</Button></a>
			<a href="/app/cloud"><Button variant="secondary">Open cloud suite</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Section catalogue</p>
					<h2>{sectionCatalogue.length}</h2>
					<p>Available profile sections surfaced by the backend.</p>
					<div class="section-toolbar">
						<Button variant="ghost" size="sm" onclick={selectAllSections}>Select all</Button>
						<Button variant="ghost" size="sm" onclick={clearSections}>Clear</Button>
					</div>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Selected sections</p>
					<h2>{selectedSections.length}</h2>
					<p>These sections will be carried into the next export and import package.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Export format</p>
					<h2>{exportFormat.toUpperCase()}</h2>
					<p>{includeSensitive ? 'Sensitive fields are included.' : 'Sensitive fields are hidden.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Transfer mode</p>
					<h2>{importMode.replace(/_/g, ' ')}</h2>
					<p>{importFormat.toUpperCase()} import path with validation and conflict handling.</p>
				</div>
			</Card>
		</section>

		<section class="columns">
			<Card>
				<div class="panel">
					<p class="eyebrow">Section selection</p>
					<h2>Profile export scope</h2>
					<div class="controls">
						<div class="row">
							<span class="field-label">Format</span>
							<select bind:value={exportFormat} onchange={syncPreview}>
								{#each transferFormats as format}
									<option value={format.id}>{format.name}</option>
								{/each}
							</select>
						</div>
						<div class="row">
							<span class="field-label">Include sensitive</span>
							<Button variant={includeSensitive ? 'primary' : 'ghost'} size="sm" onclick={toggleSensitive}>
								{includeSensitive ? 'Yes' : 'No'}
							</Button>
						</div>
						<div class="row">
							<span class="field-label">Password</span>
							<Input bind:value={exportPassword} type="password" autocomplete="new-password" placeholder="Required for encrypted export" />
						</div>
						<div class="row">
							<span class="field-label">Sections</span>
							<select bind:value={selectedSections} multiple size="8" class="multi-select" onchange={syncPreview}>
								{#each sectionCatalogue as section}
									<option value={sectionId(section)}>{sectionName(section)}{sectionDescription(section) ? ` — ${sectionDescription(section)}` : ''}</option>
								{/each}
							</select>
						</div>
					</div>
					<div class="actions">
						<Button variant="primary" onclick={exportProfilePackage} loading={exportBusy}>Generate export</Button>
						<Button variant="secondary" onclick={downloadExportPackage} disabled={!exportResponse}>Download export</Button>
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<p class="eyebrow">Import package</p>
					<h2>Validate and merge</h2>
					<div class="controls">
						<div class="row">
							<span class="field-label">Import format</span>
							<select bind:value={importFormat}>
								{#each transferFormats as format}
									<option value={format.id}>{format.name}</option>
								{/each}
							</select>
						</div>
						<div class="row">
							<span class="field-label">Mode</span>
							<select bind:value={importMode}>
								{#each transferModes as mode}
									<option value={mode.id}>{mode.name}</option>
								{/each}
							</select>
						</div>
						<div class="row">
							<span class="field-label">Password</span>
							<Input bind:value={importPassword} type="password" autocomplete="new-password" placeholder="Required for encrypted imports" />
						</div>
						<div class="row">
							<span class="field-label">New user ID</span>
							<Input bind:value={importNewUserId} placeholder="Optional override" />
						</div>
						<div class="row">
							<span class="field-label">Import payload</span>
							<textarea bind:value={importData} rows="10" class="text-area" placeholder="Paste exported profile package here"></textarea>
						</div>
					</div>
					<div class="actions">
						<Button variant="secondary" onclick={validateImport} loading={validating}>Validate import</Button>
						<Button variant="primary" onclick={importProfilePackage} loading={importBusy}>Import profile</Button>
					</div>
				</div>
			</Card>
		</section>

		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Current user</p>
					<h2>{currentDisplayName()}</h2>
					<dl>
						<dt>User ID</dt><dd>{auth.user?.id ?? '—'}</dd>
						<dt>Email</dt><dd>{auth.user?.email ?? '—'}</dd>
						<dt>Locale</dt><dd>{i18n.locale}</dd>
					</dl>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Profile context</p>
					<h2>{adaptiveProfile ? 'Loaded' : 'Unavailable'}</h2>
					<p>{adaptiveProfile ? 'Adaptive profile data is available for transfer packaging.' : 'No adaptive profile payload was returned.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Consent context</p>
					<h2>{privacyConsent ? 'Loaded' : 'Unavailable'}</h2>
					<p>{privacyConsent ? 'Consent payload is available for export packaging.' : 'No consent payload returned.'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Preview</p>
					<h2>{exportPreview ? 'Ready' : 'Pending'}</h2>
					<p>The generated package preview follows the currently selected section set.</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Export package preview</h2>
			<Card>
				<div class="payload">
					{#if exportPreview}
						{#each Object.entries(exportPreview).slice(0, 18) as [key, value]}
							<div class="row preview-row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 120) : String(value)}</span>
							</div>
						{/each}
					{:else}
						<p class="muted">Generate an export to see the package preview.</p>
					{/if}
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Validation and transfer result</h2>
			<div class="result-grid">
				<Card>
					<div class="panel">
						<p class="eyebrow">Validation</p>
						<h3>{importValidation?.valid ? 'Valid' : 'Not validated'}</h3>
						{#if importValidation}
							<div class="stack">
								<div class="result-list">
									<strong>Errors</strong>
									{#if importValidation.errors?.length}
										{#each importValidation.errors as error}
											<span>{error}</span>
										{/each}
									{:else}
										<span>None</span>
									{/if}
								</div>
								<div class="result-list">
									<strong>Warnings</strong>
									{#if importValidation.warnings?.length}
										{#each importValidation.warnings as warning}
											<span>{warning}</span>
										{/each}
									{:else}
										<span>None</span>
									{/if}
								</div>
								<div class="result-list">
									<strong>Sections</strong>
									{#if importValidation.keys?.length}
										<span>{importValidation.keys.join(', ')}</span>
									{:else}
										<span>—</span>
									{/if}
								</div>
							</div>
						{:else}
							<p class="muted">Validate an import package to see the summary.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<p class="eyebrow">Import response</p>
						<h3>{importResponse ? 'Completed' : 'Waiting'}</h3>
						{#if importResponse}
							<dl>
								{#each Object.entries(importResponse).slice(0, 12) as [key, value]}
									<dt>{key.replace(/_/g, ' ')}</dt>
									<dd>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</dd>
								{/each}
							</dl>
						{:else}
							<p class="muted">Run a profile import to see the server response.</p>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="panel">
						<p class="eyebrow">Export response</p>
						<h3>{exportResponse ? 'Completed' : 'Waiting'}</h3>
						{#if exportResponse}
							<dl>
								{#each Object.entries(exportResponse).slice(0, 12) as [key, value]}
									<dt>{key.replace(/_/g, ' ')}</dt>
									<dd>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</dd>
								{/each}
							</dl>
						{:else}
							<p class="muted">Generate an export package to inspect the backend response.</p>
						{/if}
					</div>
				</Card>
			</div>
		</section>

		<section class="block">
			<h2>Section catalogue</h2>
			<div class="catalogue-grid">
				{#each (sectionCatalogue.length ? sectionCatalogue : sectionCatalogueFallback) as section}
					<Card hover={true}>
						<div class="panel">
							<div class="catalogue-head">
								<strong>{sectionName(section)}</strong>
								<Badge>{selectedSections.includes(sectionId(section)) ? 'Selected' : 'Available'}</Badge>
							</div>
							<p>{sectionDescription(section)}</p>
							<small>{sectionId(section)}</small>
						</div>
					</Card>
				{/each}
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1160px; }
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
	h1 { font-size: clamp(2rem, 4vw, 2.8rem); line-height: 1.05; margin-top: 0.3rem; }
	h2, h3 { margin-bottom: 0.4rem; }
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 0.75rem; }
	.result-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 0.75rem; }
	.catalogue-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.section-toolbar, .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
	.controls { display: flex; flex-direction: column; gap: 0.75rem; margin-top: 0.75rem; }
	.row { display: flex; flex-direction: column; gap: 0.35rem; }
	.field-label { font-size: 0.82rem; color: var(--text-secondary); }
	select, .text-area {
		width: 100%;
		padding: 0.8rem 0.9rem;
		border-radius: 0.85rem;
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-primary);
	}
	.multi-select { min-height: 10rem; }
	.text-area { resize: vertical; }
	dl { margin: 0.5rem 0 0; display: grid; grid-template-columns: auto 1fr; gap: 0.3rem 0.75rem; font-size: 0.86rem; }
	dt { color: var(--text-muted); }
	dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
	.payload { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.preview-row, .catalogue-head { display: flex; justify-content: space-between; gap: 0.75rem; align-items: center; }
	.preview-row span:last-child, small { color: var(--text-secondary); overflow-wrap: anywhere; text-align: right; }
	.stack, .result-list { display: flex; flex-direction: column; gap: 0.25rem; }
	.result-list strong { color: var(--text-primary); }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.quick-links { justify-content: flex-start; }
		dl { grid-template-columns: 1fr; }
		dd { text-align: left; }
	}
</style>
