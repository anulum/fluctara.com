// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace Navigation Model

export type WorkspaceModeId =
	| 'operator'
	| 'intelligence'
	| 'clinical'
	| 'collective'
	| 'advanced'
	| 'platform';

export interface WorkspaceLink {
	href: string;
	label: string;
	icon: string;
	description: string;
	mode: WorkspaceModeId;
	dedicated?: boolean;
}

export interface WorkspaceMode {
	id: WorkspaceModeId;
	label: string;
	strap: string;
	description: string;
	accent: string;
	links: WorkspaceLink[];
}

export const workspaceLinks: WorkspaceLink[] = [
	{ href: '/app', label: 'Workspace', icon: '◈', description: 'Central operator surface', mode: 'operator' },
	{ href: '/app/player', label: 'Player', icon: '▶', description: 'Run active entrainment sessions', mode: 'operator' },
	{ href: '/app/protocols', label: 'Pre-built Protocols', icon: '♫', description: 'Browse and start CCW protocol templates', mode: 'operator' },
	{ href: '/app/presets', label: 'Presets', icon: '◎', description: 'Browse and play built-in or saved presets', mode: 'operator' },
	{ href: '/app/sessions', label: 'Session Log', icon: '▤', description: 'Inspect completed and active sessions', mode: 'operator' },
	{ href: '/app/devices', label: 'Device Matrix', icon: '⌘', description: 'Attach hardware and signal inputs', mode: 'operator' },
	{ href: '/app/monitor', label: 'Live Monitor', icon: '◌', description: 'Observe live biosignal state', mode: 'operator' },
	{ href: '/app/breathpacer', label: 'Breath Pacer', icon: '◔', description: 'Control resonance pacing flows', mode: 'operator' },
	{ href: '/app/alerts', label: 'Alerts', icon: '⚠', description: 'Review device and environmental alerts', mode: 'operator' },
	{ href: '/app/evs-dashboard', label: 'EVS Surface', icon: '△', description: 'Inspect entrainment verification signals', mode: 'operator' },
	{ href: '/app/calibration', label: 'Calibration', icon: '⌘', description: 'Calibrate device and signal inputs', mode: 'operator' },
	{ href: '/app/hardware', label: 'Hardware', icon: '⌂', description: 'Inspect hardware matrix and stream health', mode: 'operator' },

	{ href: '/app/predictive', label: 'Predictive Health', icon: '◆', description: 'Forecast trends and risks', mode: 'intelligence' },
	{ href: '/app/analytics', label: 'Analytics', icon: '▲', description: 'Inspect session performance and trends', mode: 'intelligence' },
	{ href: '/app/wellness', label: 'Wellness AI', icon: '♣', description: 'Coach and recommendation layer', mode: 'intelligence' },
	{ href: '/app/ai', label: 'AI Coach', icon: '✦', description: 'Interactive coaching tools', mode: 'intelligence' },
	{ href: '/app/knowledge', label: 'Knowledge', icon: '⌕', description: 'Search and sync the knowledge catalogue', mode: 'intelligence' },
	{ href: '/app/voice', label: 'Voice AI', icon: '♪', description: 'Voice analysis and synthesis', mode: 'intelligence' },
	{ href: '/app/smart', label: 'Smart', icon: '✧', description: 'Adaptive guidance and optimizer surfaces', mode: 'intelligence' },
	{ href: '/app/discoveries', label: 'Discoveries', icon: '✧', description: 'Cross-domain insight findings', mode: 'intelligence' },
	{ href: '/app/temporal', label: 'Temporal', icon: '◷', description: 'Temporal and cycle intelligence', mode: 'intelligence' },
	{ href: '/app/personalization', label: 'Personalization', icon: '♙', description: 'Adaptive parameter surfaces', mode: 'intelligence' },
	{ href: '/app/education', label: 'Education', icon: '★', description: 'Learning and guided explanations', mode: 'intelligence' },

	{ href: '/app/clinical', label: 'Clinical', icon: '⚕', description: 'Clinical coordination and study flows', mode: 'clinical' },
	{ href: '/app/studies', label: 'Studies', icon: '⌬', description: 'Study management and templates', mode: 'clinical' },
	{ href: '/app/therapy', label: 'Therapy', icon: '⚑', description: 'Therapeutic session controls', mode: 'clinical' },
	{ href: '/app/sleep', label: 'Sleep', icon: '☾', description: 'Sleep and dream programmes', mode: 'clinical' },
	{ href: '/app/research', label: 'Research', icon: '⌬', description: 'Study and researcher workflows', mode: 'clinical' },
	{ href: '/app/research-collab', label: 'Research Collab', icon: '⟷', description: 'Cross-site research coordination', mode: 'clinical' },
	{ href: '/app/reporting', label: 'Reports', icon: '☰', description: 'Clinical and research reporting', mode: 'clinical' },
	{ href: '/app/export', label: 'Export', icon: '⇅', description: 'Extract data and session artefacts', mode: 'clinical' },
	{ href: '/app/lazarus', label: 'Lazarus', icon: '✠', description: 'Recovery and Lazarus specialist surface', mode: 'clinical', dedicated: true },
	{ href: '/app/closedloop-dashboard', label: 'Closed-Loop', icon: '↺', description: 'Closed-loop adaptive control surface', mode: 'clinical' },
	{ href: '/app/fnirs', label: 'fNIRS', icon: '◉', description: 'Functional near-infrared spectroscopy', mode: 'clinical' },
	{ href: '/app/cgm', label: 'Glucose', icon: '◍', description: 'Continuous glucose monitoring', mode: 'clinical' },

	{ href: '/app/community', label: 'Community', icon: '☄', description: 'Community and challenge surface', mode: 'collective' },
	{ href: '/app/group', label: 'Group', icon: '☍', description: 'Shared group session layer', mode: 'collective' },
	{ href: '/app/messages', label: 'Messages', icon: '✉', description: 'Direct and collaborative messaging', mode: 'collective' },
	{ href: '/app/favorites', label: 'Favorites', icon: '★', description: 'Saved launchers and protocol bookmarks', mode: 'collective' },
	{ href: '/app/multiperson', label: 'Multiperson', icon: '⇆', description: 'Multiperson session coordination', mode: 'collective', dedicated: true },
	{ href: '/app/gamification', label: 'Progress', icon: '★', description: 'Achievements and progression loops', mode: 'collective' },
	{ href: '/app/marketplace-browse', label: 'Marketplace', icon: '✪', description: 'Browse community and partner assets', mode: 'collective' },
	{ href: '/app/mobile-pwa', label: 'Mobile and Offline', icon: '⌁', description: 'Install, offline, and sync state', mode: 'collective' },

	{ href: '/app/xr', label: 'WebXR', icon: '◇', description: 'XR and immersive runtime', mode: 'advanced' },
	{ href: '/app/immersive', label: 'Immersive', icon: '♬', description: 'Immersive entrainment modes', mode: 'advanced' },
	{ href: '/app/av-studio', label: 'AV Studio', icon: '◈', description: 'Audio-visual studio surface', mode: 'advanced' },
	{ href: '/app/spaceweather', label: 'Space Weather', icon: '☉', description: 'Space-weather overlays and signals', mode: 'advanced' },
	{ href: '/app/scpn', label: 'SCPN', icon: '✺', description: 'SCPN exploration and control', mode: 'advanced' },
	{ href: '/app/ssgf', label: 'SSGF', icon: '✶', description: 'SSGF specialist tools', mode: 'advanced' },
	{ href: '/app/cosmic', label: 'Cosmic', icon: '☽', description: 'Cosmic geometry and alignment surface', mode: 'advanced' },
	{ href: '/app/vibrana', label: 'Vibrana', icon: '♒', description: 'Vibrana geometry and resonance', mode: 'advanced' },
	{ href: '/app/cymatics', label: 'Cymatics', icon: '✷', description: 'Wave field visualisation', mode: 'advanced' },
	{ href: '/app/crossmodal', label: 'Cross-Modal', icon: '⊛', description: 'Cross-modal entrainment mapping', mode: 'advanced' },
	{ href: '/app/theta-gamma', label: 'Theta-Gamma', icon: 'θ', description: 'Theta-gamma coupling visualisation', mode: 'advanced' },
	{ href: '/app/cgp', label: 'Cosmogram', icon: '☍', description: 'Cosmogram and transit analysis', mode: 'advanced' },
	{ href: '/app/somatic', label: 'Somatic', icon: '✳', description: 'Somatic resonance surface', mode: 'advanced' },
	{ href: '/app/protocolgen', label: 'Protocol Generator', icon: '✎', description: 'Generate and refine protocols', mode: 'advanced' },

	{ href: '/app/enterprise', label: 'Enterprise', icon: '⚑', description: 'Enterprise orchestration and compliance', mode: 'platform' },
	{ href: '/app/tenant', label: 'Tenant', icon: '▣', description: 'Tenant and organisation controls', mode: 'platform' },
	{ href: '/app/partners', label: 'Partners', icon: '⚯', description: 'Partner lifecycle and webhooks', mode: 'platform' },
	{ href: '/app/federated', label: 'Federated', icon: '◫', description: 'Federated learning and model sync', mode: 'platform' },
	{ href: '/app/developer', label: 'Developer', icon: '⌘', description: 'Developer portal and keys', mode: 'platform' },
	{ href: '/app/billing', label: 'Billing', icon: '¤', description: 'Subscriptions and plan state', mode: 'platform' },
	{ href: '/app/docs', label: 'Docs', icon: '☰', description: 'Parity map and workspace documentation', mode: 'platform' },
	{ href: '/app/profile', label: 'Profile', icon: '◫', description: 'Account and personalization profile', mode: 'platform' },
	{ href: '/app/chakra-system', label: 'Chakra System', icon: '☸', description: 'Atlas chakra and frequency mapping', mode: 'platform' },
	{ href: '/app/settings', label: 'Settings', icon: '⚙', description: 'Global settings and sync controls', mode: 'platform', dedicated: true },
	{ href: '/app/onboarding', label: 'Onboarding', icon: '✎', description: 'Initial operator setup and profile', mode: 'platform', dedicated: true },
	{ href: '/app/atlas', label: 'Body Atlas', icon: '☋', description: 'Atlas specialist surface', mode: 'platform', dedicated: true },
	{ href: '/app/biofeedback', label: 'Biofeedback', icon: '↻', description: 'Biofeedback specialist surface', mode: 'platform', dedicated: true },
	{ href: '/app/biometrics', label: 'Biometric Dashboard', icon: '♥', description: 'Biometric specialist surface', mode: 'platform', dedicated: true }
];

function modeLinks(mode: WorkspaceModeId): WorkspaceLink[] {
	return workspaceLinks.filter((link) => link.mode === mode);
}

export const workspaceModes: WorkspaceMode[] = [
	{
		id: 'operator',
		label: 'Operator',
		strap: 'Session control',
		description: 'Run the core entrainment workspace, device streams, and live session operations.',
		accent: 'var(--accent-cyan)',
		links: modeLinks('operator')
	},
	{
		id: 'intelligence',
		label: 'Intelligence',
		strap: 'Adaptive insight',
		description: 'Work with predictions, AI guidance, temporal analysis, and personal adaptation.',
		accent: 'var(--accent-purple)',
		links: modeLinks('intelligence')
	},
	{
		id: 'clinical',
		label: 'Clinical',
		strap: 'Research and therapy',
		description: 'Coordinate therapy, studies, reporting, and clinical specialist surfaces.',
		accent: 'var(--accent-green)',
		links: modeLinks('clinical')
	},
	{
		id: 'collective',
		label: 'Collective',
		strap: 'Group and community',
		description: 'Handle multiperson, messaging, marketplace, and community workflows.',
		accent: 'var(--accent-amber)',
		links: modeLinks('collective')
	},
	{
		id: 'advanced',
		label: 'Advanced',
		strap: 'XR and field systems',
		description: 'Use advanced immersive, cosmic, and specialist scientific surfaces.',
		accent: 'var(--accent-red)',
		links: modeLinks('advanced')
	},
	{
		id: 'platform',
		label: 'Platform',
		strap: 'Operations and account',
		description: 'Manage enterprise, tenant, onboarding, settings, and account surfaces.',
		accent: 'var(--text-primary)',
		links: modeLinks('platform')
	}
];

export const dedicatedEntryLinks = workspaceLinks.filter((link) => link.dedicated);

export const mobilePrimaryLinks = [
	'/app',
	'/app/player',
	'/app/protocols',
	'/app/devices',
	'/app/research'
]
	.map((href) => workspaceLinks.find((link) => link.href === href))
	.filter((link): link is WorkspaceLink => Boolean(link));

export const featuredWorkspaceLinks = [
	'/app/player',
	'/app/protocols',
	'/app/presets',
	'/app/analytics',
	'/app/discoveries',
	'/app/scpn'
]
	.map((href) => workspaceLinks.find((link) => link.href === href))
	.filter((link): link is WorkspaceLink => Boolean(link));

export function getWorkspaceMode(modeId: WorkspaceModeId): WorkspaceMode {
	return workspaceModes.find((mode) => mode.id === modeId) ?? workspaceModes[0];
}

export function findWorkspaceLink(pathname: string): WorkspaceLink | null {
	const sorted = [...workspaceLinks].sort((a, b) => b.href.length - a.href.length);
	return sorted.find((link) => pathname === link.href || (link.href !== '/app' && pathname.startsWith(link.href))) ?? null;
}

export function deriveWorkspaceMode(pathname: string): WorkspaceModeId {
	return findWorkspaceLink(pathname)?.mode ?? 'operator';
}
