<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Tenant Console Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { tenantApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	const relatedSurfaces = [
		{ href: '/app/billing', label: 'Billing' },
		{ href: '/app/personalization', label: 'Personalisation' },
		{ href: '/app/onboarding', label: 'Onboarding' },
		{ href: '/app/mobile-pwa', label: 'Mobile App' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/settings', label: 'Settings' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/group', label: 'Group Session' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
	] as const;

	type TenantStatusEnvelope = {
		status: string;
		engine: string;
		version: string;
		total_tenants: number;
		active_tenants: number;
		total_members: number;
		supported_tiers: string[];
	};

	type TenantRecord = {
		id: string;
		name: string;
		slug: string;
		contact_email: string;
		tier: string;
		org_type: string;
		status: string;
		license_id: string;
		created_at: string;
	};

	type MemberRecord = {
		id: string;
		email: string;
		display_name: string;
		role: string;
		added_at: string;
	};

	type BrandingRecord = {
		organization_name: string;
		primary_color: string;
		secondary_color: string;
		accent_color: string;
		background_color: string;
		text_color: string;
		font_family: string;
		border_radius: string;
		theme_mode: string;
		logo_url?: string | null;
		favicon_url?: string | null;
		custom_css?: string | null;
	};

	type UsageEnvelope = {
		usage: {
			sessions: number;
			patients: number;
			api_calls: number;
			members: number;
			period: string;
		};
		limits: Record<string, number>;
	};

	type AuditEnvelope = {
		count: number;
		entries: Array<{ id: string; action: string; timestamp: string }>;
	};

	type ExportEnvelope = {
		exported_at: string;
		members: MemberRecord[];
		domains: string[];
		audit_log: Array<Record<string, unknown>>;
	};

	const defaultSettings = {
		locale: 'en-GB',
		timezone: 'Europe/Zurich',
		data_residency: 'ch',
		alerting: 'email'
	};

	function defaultBranding(name: string): BrandingRecord {
		return {
			organization_name: name,
			primary_color: '#3b82f6',
			secondary_color: '#8b5cf6',
			accent_color: '#22c55e',
			background_color: '#0f172a',
			text_color: '#e2e8f0',
			font_family: 'Inter, system-ui, sans-serif',
			border_radius: '8px',
			theme_mode: 'dark',
			logo_url: null,
			favicon_url: null,
			custom_css: null
		};
	}

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Tenant console request failed';
	}

	let platformStatus = $state<TenantStatusEnvelope | null>(null);
	let tenants = $state<TenantRecord[]>([]);
	let selectedTenant = $state<TenantRecord | null>(null);
	let members = $state<MemberRecord[]>([]);
	let usage = $state<UsageEnvelope | null>(null);
	let audit = $state<AuditEnvelope | null>(null);
	let settings = $state<Record<string, unknown>>(defaultSettings);
	let branding = $state<BrandingRecord>(defaultBranding('Fluctara Workspace'));
	let tenantExport = $state<ExportEnvelope | null>(null);
	let error = $state('');
	let loading = $state(true);

	let tenantName = $state('Clinical Team Space');
	let contactEmail = $state(auth.user?.email ?? 'ops@test.local');
	let tenantTier = $state('professional');
	let memberEmail = $state('member@test.local');
	let memberName = $state('Clinical Operator');
	let memberRole = $state('staff');
	let domainName = $state('workspace.partner.test');

	async function loadSummary() {
		loading = true;
		error = '';
		try {
			const [statusResult, listResult] = await Promise.all([
				tenantApi.status(),
				tenantApi.listTenants()
			]);
			platformStatus = statusResult as TenantStatusEnvelope;
			tenants = ((listResult as { tenants?: TenantRecord[] }).tenants ?? []);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function selectTenantWorkspace(tenantId: string) {
		try {
			const [tenantResult, brandingResult, membersResult, usageResult, settingsResult, auditResult] = await Promise.all([
				tenantApi.getTenant(tenantId),
				tenantApi.getBranding(tenantId),
				tenantApi.listMembers(tenantId),
				tenantApi.usage(tenantId),
				tenantApi.getSettings(tenantId),
				tenantApi.audit(tenantId)
			]);
			selectedTenant = tenantResult as TenantRecord;
			branding = ((brandingResult as { branding?: BrandingRecord | null }).branding ?? defaultBranding(selectedTenant.name));
			members = ((membersResult as { members?: MemberRecord[] }).members ?? []);
			usage = usageResult as UsageEnvelope;
			settings = ((settingsResult as { settings?: Record<string, unknown> }).settings ?? defaultSettings);
			audit = auditResult as AuditEnvelope;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function createTenant() {
		error = '';
		try {
			const result = (await tenantApi.createTenant({
				name: tenantName,
				contact_email: contactEmail,
				tier: tenantTier,
				org_type: 'clinic'
			})) as { tenant: TenantRecord };
			await loadSummary();
			branding = defaultBranding(result.tenant.name);
			await selectTenantWorkspace(result.tenant.id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function saveBranding() {
		if (!selectedTenant) return;
		error = '';
		try {
			await tenantApi.updateBranding(selectedTenant.id, branding);
			await selectTenantWorkspace(selectedTenant.id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function addMember() {
		if (!selectedTenant) return;
		error = '';
		try {
			await tenantApi.addMember(selectedTenant.id, {
				email: memberEmail,
				display_name: memberName,
				role: memberRole
			});
			await selectTenantWorkspace(selectedTenant.id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function applyDefaultSettings() {
		if (!selectedTenant) return;
		error = '';
		try {
			await tenantApi.updateSettings(selectedTenant.id, defaultSettings);
			await selectTenantWorkspace(selectedTenant.id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function addDomain() {
		if (!selectedTenant) return;
		error = '';
		try {
			await tenantApi.addDomain(selectedTenant.id, domainName);
			await selectTenantWorkspace(selectedTenant.id);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function exportTenantData() {
		if (!selectedTenant) return;
		error = '';
		try {
			tenantExport = (await tenantApi.exportTenant(selectedTenant.id)) as ExportEnvelope;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(loadSummary);
</script>

<svelte:head><title>Tenant Console — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Tenant Console</h2>
				<p class="lead">
					Create white-label tenants, brand them, add members, and export tenant state through the multi-tenant compatibility API.
				</p>
			</div>
			<Button variant="secondary" onclick={loadSummary} loading={loading}>
				{#snippet children()}Refresh tenants{/snippet}
			</Button>
		</div>
		<div class="header-actions">
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Engine</p>
				<p class="metric small">{platformStatus?.engine ?? 'Loading…'}</p>
				<p class="muted">Version {platformStatus?.version ?? '—'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Tenants</p>
				<p class="metric">{platformStatus?.total_tenants ?? tenants.length}</p>
				<p class="muted">Active: {platformStatus?.active_tenants ?? 0}</p>
			</Card>
			<Card>
				<p class="eyebrow">Members</p>
				<p class="metric">{platformStatus?.total_members ?? 0}</p>
				<p class="muted">{platformStatus?.supported_tiers?.join(', ') ?? 'Loading tiers…'}</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Create Tenant</h3>
				<form class="stack" onsubmit={(event) => {
					event.preventDefault();
					void createTenant();
				}}>
					<Input label="Tenant name" bind:value={tenantName} placeholder="Clinical Team Space" />
					<Input label="Contact email" bind:value={contactEmail} type="email" placeholder="ops@tenant.test" />
					<label class="field">
						<span class="label">Tier</span>
						<select bind:value={tenantTier}>
							<option value="trial">trial</option>
							<option value="basic">basic</option>
							<option value="professional">professional</option>
							<option value="enterprise">enterprise</option>
							<option value="unlimited">unlimited</option>
						</select>
					</label>
					<Button variant="primary" disabled={!tenantName.trim() || !contactEmail.trim()}>
						{#snippet children()}Create tenant{/snippet}
					</Button>
				</form>
			</Card>

			<Card>
				<h3>Tenants</h3>
				<div class="tenant-list">
					{#if tenants.length}
						{#each tenants as tenant}
							<button class="tenant-row" onclick={() => selectTenantWorkspace(tenant.id)}>
								<span>{tenant.name}</span>
								<span class="muted">{tenant.tier} · {tenant.status}</span>
							</button>
						{/each}
					{:else}
						<p class="muted">No tenants created yet.</p>
					{/if}
				</div>
			</Card>
		</div>

		{#if selectedTenant}
			<div class="content-grid">
				<Card>
					<h3>Tenant Workspace</h3>
					<div class="stack">
						<div class="workspace-summary">
							<div>
								<p class="eyebrow">Selected</p>
								<p>{selectedTenant.name}</p>
							</div>
							<div>
								<p class="eyebrow">Slug</p>
								<p>{selectedTenant.slug}</p>
							</div>
							<div>
								<p class="eyebrow">Usage members</p>
								<p>{usage?.usage.members ?? members.length}</p>
							</div>
							<div>
								<p class="eyebrow">Audit entries</p>
								<p>{audit?.count ?? 0}</p>
							</div>
						</div>

						<div class="actions">
							<Button variant="secondary" onclick={applyDefaultSettings}>
								{#snippet children()}Apply default settings{/snippet}
							</Button>
							<Button variant="ghost" onclick={exportTenantData}>
								{#snippet children()}Export tenant{/snippet}
							</Button>
						</div>
					</div>
				</Card>

				<Card>
					<h3>Branding</h3>
					<div class="stack">
						<Input label="Organisation name" bind:value={branding.organization_name} placeholder="Clinical Team Space" />
						<label class="field">
							<span class="label">Primary colour</span>
							<input bind:value={branding.primary_color} type="color" />
						</label>
						<label class="field">
							<span class="label">Theme mode</span>
							<select bind:value={branding.theme_mode}>
								<option value="light">light</option>
								<option value="dark">dark</option>
								<option value="auto">auto</option>
							</select>
						</label>
						<Button variant="secondary" onclick={saveBranding}>
							{#snippet children()}Save branding{/snippet}
						</Button>
					</div>
				</Card>
			</div>

			<div class="content-grid">
				<Card>
					<h3>Members</h3>
					<div class="stack">
						<Input label="Member email" bind:value={memberEmail} type="email" placeholder="member@test.local" />
						<Input label="Member name" bind:value={memberName} placeholder="Clinical Operator" />
						<label class="field">
							<span class="label">Role</span>
							<select bind:value={memberRole}>
								<option value="owner">owner</option>
								<option value="admin">admin</option>
								<option value="clinician">clinician</option>
								<option value="staff">staff</option>
							</select>
						</label>
						<Button variant="secondary" onclick={addMember}>
							{#snippet children()}Add member{/snippet}
						</Button>
					</div>

					<div class="member-list">
						{#if members.length}
							{#each members as member}
								<div class="member-row">
									<span>{member.display_name}</span>
									<span class="muted">{member.role} · {member.email}</span>
								</div>
							{/each}
						{:else}
							<p class="muted">No members yet.</p>
						{/if}
					</div>
				</Card>

				<Card>
					<h3>Domains & Export</h3>
					<div class="stack">
						<Input label="Custom domain" bind:value={domainName} placeholder="workspace.partner.test" />
						<Button variant="ghost" onclick={addDomain}>
							{#snippet children()}Add domain{/snippet}
						</Button>
						<div class="result">
							<p class="eyebrow">Settings</p>
							<code>{JSON.stringify(settings, null, 2)}</code>
						</div>
						{#if tenantExport}
							<div class="result tenant-export" aria-live="polite">
								<p class="eyebrow">Latest export</p>
								<p class="muted">Exported at {tenantExport.exported_at}</p>
								<p>{tenantExport.members.length} members · {tenantExport.domains.length} domains · {tenantExport.audit_log.length} audit entries</p>
							</div>
						{/if}
					</div>
				</Card>
			</div>
		{/if}
	</div>
</TierGate>

<style>
	.page {
		max-width: 1100px;
		margin: 0 auto;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header,
	.actions {
		display: flex;
		gap: 1rem;
		flex-wrap: wrap;
		justify-content: space-between;
	}

	.header-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		justify-content: flex-end;
	}

	h2,
	h3,
	p {
		margin: 0;
	}

	.lead,
	.muted {
		color: var(--text-secondary);
	}

	.hero-grid,
	.content-grid,
	.workspace-summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 1rem;
	}

	.stack,
	.tenant-list,
	.member-list {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
	}

	.metric {
		font-size: clamp(1.875rem, 5vw, 2.75rem);
		font-weight: 600;
	}

	.metric.small {
		font-size: clamp(1.25rem, 3vw, 1.75rem);
	}

	.eyebrow,
	.label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	select,
	input[type='color'] {
		padding: 0.5rem 0.75rem;
		background: var(--bg-input);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
	}

	input[type='color'] {
		min-height: 3rem;
		padding: 0.375rem;
	}

	.tenant-row,
	.member-row,
	.result {
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 0.875rem;
		background: rgba(255, 255, 255, 0.02);
	}

	.tenant-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		background: rgba(255, 255, 255, 0.02);
		color: var(--text-primary);
	}

	code {
		display: block;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--accent-red);
	}

	@media (max-width: 640px) {
		.page {
			padding-inline: 0.75rem;
		}

		.tenant-row,
		.member-row {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
