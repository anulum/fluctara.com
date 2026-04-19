<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Settings Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import ApiUrlField from '$lib/components/settings/ApiUrlField.svelte';
	import AudioOutputPicker from '$lib/components/settings/AudioOutputPicker.svelte';
	import AudioQualityPicker from '$lib/components/settings/AudioQualityPicker.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { settings } from '$lib/stores/settings.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { i18n } from '$lib/stores/i18n.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { profileApi, privacyApi, syncApi, authApi } from '$lib/api/endpoints';

	let displayName = $state('');
	let profileLoading = $state(false);
	let profileSaving = $state(false);

	let privacyConsent = $state<Record<string, unknown> | null>(null);
	let exportRequested = $state(false);

	let backups = $state<Record<string, unknown>[]>([]);
	let syncLoading = $state(false);

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) return;

		profileLoading = true;
		await Promise.allSettled([
			profileApi.sections().then(() => {
				displayName = auth.user?.display_name ?? '';
			}),
			privacyApi.consent(userId).then(c => { privacyConsent = c; }),
			syncApi.backups(userId).then(b => { backups = b; })
		]);
		profileLoading = false;
	});

	async function saveProfile() {
		try {
			profileSaving = true;
			await authApi.updatePreferences({ display_name: displayName });
			addToast('Profile saved', 'success');
		} catch { addToast('Failed to save profile', 'error'); }
		profileSaving = false;
	}

	async function requestExport() {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			await privacyApi.exportData(userId);
			exportRequested = true;
			addToast('Data export requested', 'info');
		} catch { addToast('Export request failed', 'error'); }
	}

	async function createBackup() {
		const userId = auth.user?.id;
		if (!userId) return;
		syncLoading = true;
		try {
			await syncApi.backup({
				user_id: userId,
				session_id: `settings-${Date.now()}`,
				data: {
					settings: {
						api_url: settings.apiUrl,
						audio_output_id: settings.audioOutputId,
						locale: i18n.locale,
						display_name: displayName
					}
				}
			});
			backups = await syncApi.backups(userId);
			addToast('Backup created', 'success');
		} catch { addToast('Backup failed', 'error'); }
		syncLoading = false;
	}

	async function restoreBackup(backupId: string) {
		try {
			await syncApi.restore(backupId);
			addToast('Backup restored', 'success');
		} catch { addToast('Restore failed', 'error'); }
	}

	function resetSettings() {
		settings.reset();
		addToast('Settings reset to defaults', 'info');
	}

	function changeLocale(e: Event) {
		const code = (e.target as HTMLSelectElement).value;
		i18n.setLocale(code);
		addToast(`Language: ${i18n.locales.find(l => l.code === code)?.name ?? code}`, 'info');
	}
</script>

<svelte:head>
	<title>Settings — Fluctara</title>
</svelte:head>

<div class="page">
	<div class="page-header">
		<div>
			<h2>Settings</h2>
			<div class="quick-links">
				<a href="/app/profile"><Button variant="secondary" size="sm">Profile</Button></a>
				<a href="/app/profile-transfer"><Button variant="ghost" size="sm">Profile Transfer</Button></a>
				<a href="/app/analytics"><Button variant="ghost" size="sm">Analytics</Button></a>
				<a href="/app/reporting"><Button variant="ghost" size="sm">Reports</Button></a>
				<a href="/app/personalization"><Button variant="ghost" size="sm">Personalisation</Button></a>
				<a href="/app/smart"><Button variant="ghost" size="sm">Smart</Button></a>
				<a href="/app/mobile-pwa"><Button variant="ghost" size="sm">Mobile App</Button></a>
				<a href="/app/sync"><Button variant="ghost" size="sm">Sync Center</Button></a>
				<a href="/app/notifications"><Button variant="ghost" size="sm">Notification Center</Button></a>
				<a href="/app/cloud"><Button variant="ghost" size="sm">Cloud Suite</Button></a>
				<a href="/app/privacy"><Button variant="ghost" size="sm">Privacy</Button></a>
				<a href="/app/onboarding"><Button variant="ghost" size="sm">Onboarding</Button></a>
				<a href="/app/tenant"><Button variant="ghost" size="sm">Tenant Console</Button></a>
				<a href="/app/messages"><Button variant="ghost" size="sm">Messages</Button></a>
				<a href="/app/community"><Button variant="ghost" size="sm">Community</Button></a>
				<a href="/app/group"><Button variant="ghost" size="sm">Group Session</Button></a>
				<a href="/app/sessions"><Button variant="ghost" size="sm">Sessions</Button></a>
				<a href="/app/export"><Button variant="ghost" size="sm">Export</Button></a>
			</div>
		</div>
		<div class="header-actions">
			<a href="/app/profile"><Button variant="secondary" size="sm">Profile</Button></a>
			<a href="/app/profile-transfer"><Button variant="secondary" size="sm">Profile Transfer</Button></a>
			<a href="/app/analytics"><Button variant="secondary" size="sm">Analytics</Button></a>
			<a href="/app/billing"><Button variant="secondary" size="sm">Billing</Button></a>
			<a href="/app/personalization"><Button variant="secondary" size="sm">Personalisation</Button></a>
			<a href="/app/mobile-pwa"><Button variant="secondary" size="sm">Mobile App</Button></a>
			<a href="/app/messages"><Button variant="secondary" size="sm">Messages</Button></a>
			<a href="/app/community"><Button variant="secondary" size="sm">Community</Button></a>
			<a href="/app/notifications"><Button variant="secondary" size="sm">Notifications</Button></a>
			<a href="/app/cloud"><Button variant="secondary" size="sm">Cloud Suite</Button></a>
			<a href="/app/privacy"><Button variant="secondary" size="sm">Privacy</Button></a>
		</div>
	</div>

	<div class="sections">
		<Card>
			<h3>Profile</h3>
			{#if profileLoading}
				<Spinner />
			{:else}
				<div class="form-group">
					{#if auth.user}
						<dl>
							<dt>Email</dt><dd>{auth.user.email}</dd>
						</dl>
					{/if}
					<Input label="Display name" bind:value={displayName} placeholder="Your name" />
					<Button variant="primary" size="sm" onclick={saveProfile} loading={profileSaving}>Save profile</Button>
				</div>
			{/if}
		</Card>

		<Card>
			<h3>Language</h3>
			<div class="lang-select">
				<select onchange={changeLocale} value={i18n.locale}>
					{#each i18n.locales as loc}
						<option value={loc.code}>{loc.name}</option>
					{/each}
				</select>
			</div>
		</Card>

		<Card>
			<h3>Tier</h3>
			<dl>
				<dt>Current</dt><dd>{tier.current.charAt(0).toUpperCase() + tier.current.slice(1)}</dd>
			</dl>
			<a href="/app/billing" class="upgrade-link">Manage subscription</a>
		</Card>

		<Card>
			<h3>Privacy & Data</h3>
			<div class="privacy-actions">
				<Button variant="secondary" size="sm" onclick={requestExport} disabled={exportRequested}>
					{exportRequested ? 'Export requested' : 'Export my data'}
				</Button>
			</div>
			{#if privacyConsent}
				<div class="consent-info">
					{#each Object.entries(privacyConsent).filter(([k]) => k !== 'user_id') as [key, val]}
						<div class="consent-row">
							<span>{key.replace(/_/g, ' ')}</span>
							<span class="val">{val}</span>
						</div>
					{/each}
				</div>
			{/if}
		</Card>

		<TierGate required="premium">
		<Card>
			<h3>Backup & Sync</h3>
			{#if syncLoading}
				<Spinner />
			{:else}
				<div class="sync-section">
					<div class="sync-actions">
						<Button variant="primary" size="sm" onclick={createBackup}>Create backup</Button>
					</div>
					{#if backups.length > 0}
						<div class="sync-devices">
							<span class="label">Backups:</span>
							{#each backups as backup}
								<div class="device-row">
									<span>{backup.created_at ? new Date(backup.created_at as string).toLocaleDateString() : backup.backup_id}</span>
									<button class="remove-btn" onclick={() => restoreBackup((backup.backup_id ?? backup.id) as string)}>Restore</button>
								</div>
							{/each}
						</div>
					{:else}
						<p class="muted">No backups yet.</p>
					{/if}
				</div>
			{/if}
		</Card>
		</TierGate>

		<Card>
			<h3>Connection</h3>
			<ApiUrlField />
		</Card>

		<Card>
			<h3>Audio</h3>
			<AudioOutputPicker />
			<div class="audio-divider"></div>
			<AudioQualityPicker />
		</Card>

		<Card>
			<h3>Advanced</h3>
			<Button variant="secondary" size="sm" onclick={resetSettings}>Reset all settings</Button>
		</Card>
	</div>
</div>

<style>
	.page { max-width: 600px; }
	.audio-divider { height: 1px; background: var(--border); margin: 0.85rem 0; }
	h2 { font-size: 1.375rem; font-weight: 600; margin: 0; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.5rem; }
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }

	.sections {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	h3 {
		font-size: 0.9375rem;
		font-weight: 600;
		margin-bottom: 1rem;
	}

	dl {
		display: grid;
		grid-template-columns: 80px 1fr;
		gap: 0.5rem;
	}

	dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; }

	.lang-select select {
		padding: 0.375rem 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-primary);
		color: var(--text-primary);
		font-size: 0.875rem;
		width: 100%;
		max-width: 280px;
	}

	.upgrade-link {
		display: inline-block;
		margin-top: 0.5rem;
		font-size: 0.8125rem;
		color: var(--accent-cyan);
	}

	.form-group {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.privacy-toggles {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}

	.toggle-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 0.875rem;
		text-transform: capitalize;
		cursor: pointer;
	}

	.toggle-row input[type="checkbox"] { accent-color: var(--accent-cyan); }

	.privacy-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.muted { font-size: 0.8125rem; color: var(--text-muted); }

	.sync-section {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.sync-status {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
	}

	.sync-actions { display: flex; gap: 0.5rem; }

	.sync-devices {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.sync-devices .label {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		font-weight: 500;
	}

	.device-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 0.8125rem;
		padding: 0.25rem 0;
	}

	.remove-btn {
		background: none;
		border: none;
		color: var(--accent-red);
		font-size: 0.75rem;
		cursor: pointer;
		padding: 0.125rem 0.375rem;
	}

	.remove-btn:hover { text-decoration: underline; }

	@media (max-width: 768px) {
		.page-header { flex-direction: column; }
		.quick-links { justify-content: flex-start; }
	}
</style>
