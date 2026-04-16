<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Privacy Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { dataApi, privacyApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';

	type Entity = Record<string, unknown>;

	const relatedSurfaces = [
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/profile-transfer', label: 'Profile Transfer' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/cloud', label: 'Cloud Suite' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/reporting', label: 'Reporting' },
		{ href: '/app/clinical', label: 'Clinical' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	let loading = $state(true);
	let privacyConsent = $state<Entity | null>(null);
	let userData = $state<Entity | null>(null);
	let auditEntries = $state<Entity[]>([]);
	let exportPayload = $state<Entity | null>(null);
	let consentPurpose = $state('research');
	let consentStudy = $state('');
	let consentVersion = $state('1.0');
	let consentText = $state('');
	let withdrawPurpose = $state('research');
	let anonymizeJson = $state('{"name":"Example User","email":"user@example.com","metadata":{"notes":"redact"}}');
	let targetUserId = $state(auth.user?.id ?? '');
	let working = $state(false);

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Privacy request failed';
	}

	function currentUserId(): string {
		return targetUserId.trim() || auth.user?.id || '';
	}

	function parseJson(value: string): Record<string, unknown> {
		try {
			const parsed = JSON.parse(value);
			return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
		} catch {
			return { raw: value };
		}
	}

	onMount(async () => {
		const userId = currentUserId();
		if (!userId) {
			loading = false;
			return;
		}

		await Promise.allSettled([
			privacyApi.consent(userId).then((data) => { privacyConsent = data; }).catch(() => { privacyConsent = null; }),
			privacyApi.userData(userId).then((data) => { userData = data; }).catch(() => { userData = null; }),
			privacyApi.audit(userId).then((data) => { auditEntries = data; }).catch(() => { auditEntries = []; }),
			privacyApi.exportData(userId).then((data) => { exportPayload = data; }).catch(() => { exportPayload = null; })
		]);
		loading = false;
	});

	async function refreshPrivacy() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			privacyConsent = await privacyApi.consent(userId);
			userData = await privacyApi.userData(userId);
			auditEntries = await privacyApi.audit(userId);
			exportPayload = await privacyApi.exportData(userId);
			addToast('Privacy data refreshed', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function grantConsent() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			await privacyApi.grantConsent({
				user_id: userId,
				purpose: consentPurpose.trim(),
				study_id: consentStudy.trim() || undefined,
				consent_version: consentVersion.trim(),
				consent_text: consentText.trim() || undefined
			});
			await refreshPrivacy();
			addToast('Consent granted', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function withdrawConsent() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			await privacyApi.withdrawConsent(userId, withdrawPurpose.trim());
			await refreshPrivacy();
			addToast('Consent withdrawn', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function exportUserData() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			exportPayload = await privacyApi.exportData(userId);
			addToast('Privacy export loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function loadConsentState() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			privacyConsent = await privacyApi.consent(userId);
			addToast('Consent state loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function anonymizePayload() {
		working = true;
		try {
			await privacyApi.anonymize(parseJson(anonymizeJson));
			addToast('Payload anonymised', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}

	async function loadAudit() {
		const userId = currentUserId();
		if (!userId) return;
		working = true;
		try {
			auditEntries = await privacyApi.audit(userId);
			addToast('Audit log loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			working = false;
		}
	}
</script>

<svelte:head>
	<title>Privacy — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone privacy parity</p>
			<h1>Privacy Hub</h1>
			<p class="lede">Consent, export, audit, and anonymisation controls for the current user and study contexts.</p>
			<div class="hero-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={privacyConsent ? 'success' : 'warning'}>{privacyConsent ? 'consent loaded' : 'no consent'}</Badge>
			<Button variant="secondary" onclick={refreshPrivacy} loading={working}>Refresh</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<h2>Subject</h2>
					<Input label="User ID" bind:value={targetUserId} />
					<div class="actions">
						<Button variant="secondary" onclick={loadConsentState}>Load consent</Button>
						<Button variant="ghost" onclick={exportUserData}>Load export</Button>
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Consent</h2>
					<Input label="Purpose" bind:value={consentPurpose} />
					<Input label="Study ID" bind:value={consentStudy} />
					<Input label="Consent version" bind:value={consentVersion} />
					<Input label="Consent text" bind:value={consentText} />
					<div class="actions">
						<Button variant="primary" onclick={grantConsent} loading={working}>Grant</Button>
						<Button variant="ghost" onclick={withdrawConsent} loading={working}>Withdraw</Button>
					</div>
					<div class="actions">
						<Button variant="secondary" size="sm" onclick={() => { withdrawPurpose = consentPurpose; withdrawConsent(); }}>Withdraw current purpose</Button>
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Export</h2>
					{#if exportPayload}
						<div class="stack">
							{#each Object.entries(exportPayload).slice(0, 8) as [key, value]}
								<div class="row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No export payload loaded.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>User Data</h2>
					{#if userData}
						<div class="stack">
							{#each Object.entries(userData).slice(0, 8) as [key, value]}
								<div class="row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No user data available.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Audit</h2>
					<div class="actions">
						<Button variant="secondary" onclick={loadAudit} loading={working}>Load audit</Button>
					</div>
					{#if auditEntries.length > 0}
						<div class="stack">
							{#each auditEntries.slice(0, 8) as entry}
								<div class="row">
									<strong>{String(entry.action ?? entry.event ?? 'event')}</strong>
									<span>{String(entry.timestamp ?? entry.created_at ?? '')}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No audit entries loaded.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Anonymise</h2>
					<textarea bind:value={anonymizeJson} rows="6"></textarea>
					<div class="actions">
						<Button variant="secondary" onclick={anonymizePayload} loading={working}>Anonymise payload</Button>
					</div>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Consent State</h2>
			<Card>
				<div class="panel">
					{#if privacyConsent}
						{#each Object.entries(privacyConsent).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
							</div>
						{/each}
					{:else}
						<p class="empty">No consent payload loaded.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1100px; }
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
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.stack { display: flex; flex-direction: column; gap: 0.5rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { text-align: right; overflow-wrap: anywhere; color: var(--text-secondary); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.empty { padding: 1rem; text-align: center; color: var(--text-muted); }
	textarea {
		width: 100%;
		min-height: 9rem;
		padding: 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-primary);
		font: inherit;
	}
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.row { flex-direction: column; align-items: flex-start; }
		.row span:last-child { text-align: left; }
	}
</style>
