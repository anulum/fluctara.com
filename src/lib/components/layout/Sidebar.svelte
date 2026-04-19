<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sidebar Component
-->
<script lang="ts">
	import { page } from '$app/stores';
	import { tier } from '$lib/stores/tier.svelte';

	let open = $state(false);

	interface NavLink {
		href: string;
		label: string;
		icon: string;
		minTier?: string;
	}

	interface NavGroup {
		title: string;
		minTier?: string;
		links: NavLink[];
	}

	const groups: NavGroup[] = [
		{
			title: 'Core',
			links: [
				{ href: '/app', label: 'Dashboard', icon: '&#9632;' },
				{ href: '/app/docs', label: 'Docs', icon: '&#128196;' },
				{ href: '/app/profile', label: 'Profile', icon: '&#128100;' },
				{ href: '/app/player', label: 'Player', icon: '&#9654;' },
				{ href: '/app/sessions', label: 'Sessions', icon: '&#9776;' },
				{ href: '/app/protocols', label: 'Protocols', icon: '&#9836;' },
				{ href: '/app/favorites', label: 'Favorites', icon: '&#9733;' },
				{ href: '/app/evs-dashboard', label: 'EVS', icon: '&#10003;' },
				{ href: '/app/presets', label: 'Presets', icon: '&#9881;' },
				{ href: '/app/education', label: 'Learn', icon: '&#9733;' },
				{ href: '/app/calibration', label: 'Calibration', icon: '&#8982;' },
				{ href: '/app/onboarding', label: 'Get Started', icon: '&#9998;' },
				{ href: '/app/mobile-pwa', label: 'Mobile App', icon: '&#128241;' }
			]
		},
		{
			title: 'Intelligence',
			minTier: 'premium',
			links: [
				{ href: '/app/analytics', label: 'Analytics', icon: '&#9652;', minTier: 'premium' },
				{ href: '/app/predictive', label: 'Predictions', icon: '&#9670;', minTier: 'premium' },
				{ href: '/app/temporal', label: 'Temporal', icon: '&#9200;', minTier: 'premium' },
				{ href: '/app/discoveries', label: 'Discoveries', icon: '&#10024;', minTier: 'premium' },
				{ href: '/app/personalization', label: 'Personal', icon: '&#9823;', minTier: 'premium' },
				{ href: '/app/wellness', label: 'Wellness AI', icon: '&#9827;', minTier: 'premium' },
				{ href: '/app/smart', label: 'Smart', icon: '&#10026;', minTier: 'premium' }
			]
		},
		{
			title: 'Biometrics',
			minTier: 'premium',
			links: [
				{ href: '/app/biometrics', label: 'Biometrics', icon: '&#9829;', minTier: 'premium' },
				{ href: '/app/biofeedback', label: 'Biofeedback', icon: '&#8635;', minTier: 'premium' },
				{ href: '/app/closedloop-dashboard', label: 'Closed-Loop', icon: '&#8634;', minTier: 'premium' },
				{ href: '/app/devices', label: 'Devices', icon: '&#9881;', minTier: 'premium' },
				{ href: '/app/hardware', label: 'Hardware', icon: '&#8962;', minTier: 'premium' },
				{ href: '/app/monitor', label: 'Monitor', icon: '&#9681;', minTier: 'premium' },
				{ href: '/app/fnirs', label: 'fNIRS', icon: '&#9672;', minTier: 'pro' },
				{ href: '/app/cgm', label: 'Glucose', icon: '&#9672;', minTier: 'pro' }
			]
		},
		{
			title: 'Entrainment',
			minTier: 'premium',
			links: [
				{ href: '/app/vibrana', label: 'VIBRANA', icon: '&#9783;', minTier: 'premium' },
				{ href: '/app/somatic', label: 'Somatic', icon: '&#10032;', minTier: 'premium' },
				{ href: '/app/cymatics', label: 'Cymatics', icon: '&#10026;', minTier: 'premium' },
				{ href: '/app/crossmodal', label: 'Cross-Modal', icon: '&#9783;', minTier: 'pro' },
				{ href: '/app/cosmic', label: 'Cosmic', icon: '&#9788;', minTier: 'pro' },
				{ href: '/app/av-studio', label: 'AV Studio', icon: '&#127911;', minTier: 'pro' },
				{ href: '/app/immersive', label: 'Immersive', icon: '&#9834;', minTier: 'pro' },
				{ href: '/app/breathpacer', label: 'Breath Pacer', icon: '&#9716;', minTier: 'premium' },
				{ href: '/app/protocolgen', label: 'Generator', icon: '&#10070;', minTier: 'pro' },
				{ href: '/app/ssgf', label: 'SSGF', icon: '&#10026;', minTier: 'pro' },
				{ href: '/app/scpn', label: 'SCPN', icon: '&#10026;', minTier: 'pro' }
			]
		},
		{
			title: 'Clinical',
			minTier: 'pro',
			links: [
				{ href: '/app/therapy', label: 'Therapy', icon: '&#9770;', minTier: 'pro' },
				{ href: '/app/clinical', label: 'Clinical', icon: '&#9769;', minTier: 'pro' },
				{ href: '/app/studies', label: 'Studies', icon: '&#9878;', minTier: 'pro' },
				{ href: '/app/sleep', label: 'Sleep', icon: '&#9790;', minTier: 'pro' },
				{ href: '/app/lazarus', label: 'Lazarus', icon: '&#10016;', minTier: 'pro' },
				{ href: '/app/atlas', label: 'Body Atlas', icon: '&#9775;', minTier: 'premium' },
				{ href: '/app/reporting', label: 'Reports', icon: '&#9776;', minTier: 'pro' },
				{ href: '/app/research', label: 'Research', icon: '&#9878;', minTier: 'pro' },
				{ href: '/app/research-collab', label: 'Research Collab', icon: '&#9874;', minTier: 'pro' },
				{ href: '/app/export', label: 'Export', icon: '&#8615;', minTier: 'pro' }
			]
		},
		{
			title: 'Community',
			minTier: 'premium',
			links: [
				{ href: '/app/community', label: 'Community', icon: '&#9784;', minTier: 'premium' },
				{ href: '/app/marketplace-browse', label: 'Marketplace', icon: '&#9733;', minTier: 'premium' },
				{ href: '/app/group', label: 'Group', icon: '&#9782;', minTier: 'premium' },
				{ href: '/app/messages', label: 'Messages', icon: '&#9993;', minTier: 'premium' },
				{ href: '/app/multiperson', label: 'Multiperson', icon: '&#8646;', minTier: 'premium' },
				{ href: '/app/gamification', label: 'Progress', icon: '&#9733;', minTier: 'premium' },
				{ href: '/app/alerts', label: 'Alerts', icon: '&#9888;', minTier: 'premium' }
			]
		},
		{
			title: 'Advanced',
			minTier: 'pro',
			links: [
				{ href: '/app/ai', label: 'AI Coach', icon: '&#10070;', minTier: 'pro' },
				{ href: '/app/voice', label: 'Voice AI', icon: '&#9835;', minTier: 'pro' },
				{ href: '/app/xr', label: 'WebXR', icon: '&#9672;', minTier: 'pro' },
				{ href: '/app/vibrana', label: 'VIBRANA', icon: '&#10011;', minTier: 'premium' },
				{ href: '/app/evs-dashboard', label: 'EVS Dashboard', icon: '&#9312;', minTier: 'pro' },
				{ href: '/app/somatic', label: 'Somatic', icon: '&#10045;', minTier: 'premium' },
				{ href: '/app/ssgf', label: 'SSGF', icon: '&#8764;', minTier: 'pro' },
				{ href: '/app/spaceweather', label: 'Space Weather', icon: '&#9788;', minTier: 'pro' },
				{ href: '/app/cgp', label: 'Cosmogram', icon: '&#9790;', minTier: 'premium' }
			]
		},
		{
			title: 'Platform',
			minTier: 'pro',
			links: [
				{ href: '/app/enterprise', label: 'Enterprise', icon: '&#9873;', minTier: 'pro' },
				{ href: '/app/tenant', label: 'Tenant', icon: '&#9635;', minTier: 'pro' },
				{ href: '/app/partners', label: 'Partners', icon: '&#9877;', minTier: 'pro' },
				{ href: '/app/federated', label: 'Federated', icon: '&#9851;', minTier: 'pro' },
				{ href: '/app/developer', label: 'Developer', icon: '&#9000;', minTier: 'pro' },
				{ href: '/app/docs', label: 'Docs', icon: '&#128214;', minTier: 'pro' },
				{ href: '/app/chakra-system', label: 'Chakra System', icon: '&#9840;', minTier: 'pro' }
			]
		},
		{
			title: 'Account',
			links: [
				{ href: '/app/billing', label: 'Billing', icon: '&#9733;' },
				{ href: '/app/settings', label: 'Settings', icon: '&#9881;' }
			]
		}
	];

	function isActive(href: string): boolean {
		const path = $page.url.pathname;
		return path === href || (href !== '/app' && path.startsWith(href));
	}

	function canAccess(minTier?: string): boolean {
		if (!minTier) return true;
		return tier.canAccess(minTier);
	}

	function close() {
		open = false;
	}
</script>

<button
	class="hamburger"
	onclick={() => (open = !open)}
	aria-label="Toggle navigation"
	aria-expanded={open}
>
	<span class="bar"></span>
	<span class="bar"></span>
	<span class="bar"></span>
</button>

{#if open}
	<div class="backdrop" onclick={close} role="presentation"></div>
{/if}

<aside class="sidebar" class:open aria-label="Main navigation" role="navigation">
	<a href="/" class="brand" onclick={close}>Fluctara</a>

	<nav aria-label="App sections">
		{#each groups as group}
			<div class="group">
				{#if group.title !== 'Core' && group.title !== 'Account'}
					<span class="group-title" class:locked={!canAccess(group.minTier)}>
						{group.title}
						{#if !canAccess(group.minTier)}
							<span class="lock" aria-label="Requires {group.minTier}">&#128274;</span>
						{/if}
					</span>
				{/if}

				{#each group.links as link}
					{@const locked = !canAccess(link.minTier)}
					<a
						href={locked ? '/app/billing' : link.href}
						class="nav-item"
						class:active={isActive(link.href)}
						class:locked
						onclick={close}
						aria-current={isActive(link.href) ? 'page' : undefined}
						title={locked ? `Requires ${link.minTier} tier` : link.label}
					>
						<span class="icon" aria-hidden="true">{@html link.icon}</span>
						<span class="label">{link.label}</span>
						{#if locked}
							<span class="lock-sm" aria-hidden="true">&#128274;</span>
						{/if}
					</a>
				{/each}
			</div>
		{/each}
	</nav>
</aside>

<style>
	.sidebar {
		width: 220px;
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		background: var(--bg-secondary);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		padding: 1.25rem 0.75rem;
		gap: 1rem;
		z-index: 50;
		transition: transform var(--transition-base);
		overflow-y: auto;
	}

	.brand {
		font-size: 1.125rem;
		font-weight: 600;
		padding: 0 0.5rem;
		background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}

	.brand:hover { text-decoration: none; }

	nav {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.group {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.group + .group {
		margin-top: 0.5rem;
	}

	.group-title {
		font-size: 0.6875rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		padding: 0.375rem 0.75rem 0.125rem;
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.group-title.locked {
		opacity: 0.5;
	}

	.lock {
		font-size: 0.625rem;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.4375rem 0.75rem;
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
		color: var(--text-secondary);
		transition: all var(--transition-fast);
	}

	.nav-item:hover {
		background: var(--bg-card);
		color: var(--text-primary);
		text-decoration: none;
	}

	.nav-item.active {
		background: var(--bg-card);
		color: var(--accent-cyan);
	}

	.nav-item.locked {
		opacity: 0.4;
	}

	.nav-item.locked:hover {
		opacity: 0.6;
	}

	.icon {
		width: 1.25rem;
		text-align: center;
		font-size: 0.8125rem;
		flex-shrink: 0;
	}

	.label {
		flex: 1;
	}

	.lock-sm {
		font-size: 0.5625rem;
		opacity: 0.7;
	}

	.hamburger {
		display: none;
		position: fixed;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 60;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: 0.5rem;
		flex-direction: column;
		gap: 4px;
		min-width: 44px;
		min-height: 44px;
		align-items: center;
		justify-content: center;
	}

	.bar {
		display: block;
		width: 18px;
		height: 2px;
		background: var(--text-primary);
		border-radius: 1px;
	}

	.backdrop {
		display: none;
	}

	@media (max-width: 768px) {
		.sidebar {
			transform: translateX(-100%);
		}

		.sidebar.open {
			transform: translateX(0);
		}

		.hamburger {
			display: flex;
		}

		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			background: rgba(0, 0, 0, 0.5);
			z-index: 40;
		}
	}
</style>
