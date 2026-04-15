<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Landing Page
-->
<script lang="ts">
	import Nav from '$lib/components/layout/Nav.svelte';
</script>

<svelte:head>
	<title>Fluctara — Consciousness-Grade Audio Entrainment</title>
	<meta
		name="description"
		content="Personalized binaural and isochronic audio protocols grounded in SCPN physics, driven by real-time biometric feedback."
	/>
</svelte:head>

<a class="skip-link" href="#main-content">Skip to content</a>
<Nav />

<main id="main-content">
	<section class="hero">
		<div class="hero-glow"></div>
		<div class="hero-content">
			<h1>Fluctara</h1>
			<p class="tagline">Consciousness-grade audio entrainment</p>
			<p class="description">
				Personalized binaural and isochronic audio protocols grounded in
				<abbr title="Self-Consistent Phenomenological Network">SCPN</abbr> physics.
				Every session verified by real-time brainwave measurement.
			</p>
			<div class="cta-group">
				<a href="/auth?tab=register" class="btn-primary">Get started</a>
				<a href="/auth?tab=login" class="btn-secondary">Log in</a>
			</div>
		</div>
	</section>

	<section class="features">
		<div class="feature">
			<div class="feature-icon">~</div>
			<h3>Physics-Driven Protocols</h3>
			<p>16-layer SCPN framework generates entrainment frequencies matched to your neural state.</p>
		</div>
		<div class="feature">
			<div class="feature-icon">&lambda;</div>
			<h3>Real-Time Verification</h3>
			<p>EVS scoring proves your brain is responding — every session, every user, no guesswork.</p>
		</div>
		<div class="feature">
			<div class="feature-icon">&oplus;</div>
			<h3>Closed-Loop Adaptation</h3>
			<p>Audio parameters adjust in real-time based on EEG and HRV biometric feedback.</p>
		</div>
	</section>

	<section class="protocols">
		<h2>Entrainment Protocols</h2>
		<div class="protocol-grid">
			<div class="protocol-card">
				<span class="band">Delta &middot; 0.5–4 Hz</span>
				<h4>Deep Sleep</h4>
				<p>Restorative delta-wave entrainment for sleep onset and deep NREM stages.</p>
			</div>
			<div class="protocol-card">
				<span class="band">Theta &middot; 4–8 Hz</span>
				<h4>Meditation</h4>
				<p>Theta-band protocols for mindfulness, creativity, and hypnagogic states.</p>
			</div>
			<div class="protocol-card">
				<span class="band">Alpha &middot; 8–13 Hz</span>
				<h4>Relaxation</h4>
				<p>Alpha synchronization for calm alertness, stress reduction, and flow.</p>
			</div>
			<div class="protocol-card">
				<span class="band">Gamma &middot; 40 Hz</span>
				<h4>Focus</h4>
				<p>40 Hz gamma entrainment for cognitive enhancement and neural binding.</p>
			</div>
		</div>
	</section>

	<footer>
		<p>&copy; 1998–2026 Miroslav Sotek / Anulum Institute</p>
	</footer>
</main>

<style>
	main {
		min-height: 100vh;
		padding-top: 60px;
	}

	.hero {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
		padding: 8rem 2rem 6rem;
		overflow: hidden;
	}

	.hero-glow {
		position: absolute;
		width: 600px;
		height: 600px;
		background: radial-gradient(circle, rgba(0, 212, 255, 0.08) 0%, transparent 70%);
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		pointer-events: none;
	}

	.hero-content {
		position: relative;
		max-width: 640px;
	}

	h1 {
		font-size: clamp(3rem, 8vw, 5rem);
		font-weight: 300;
		letter-spacing: -0.02em;
		background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
		margin-bottom: 0.5rem;
	}

	.tagline {
		font-size: 1.25rem;
		color: var(--text-secondary);
		font-weight: 300;
		margin-bottom: 1.5rem;
	}

	.description {
		font-size: 1rem;
		color: var(--text-secondary);
		line-height: 1.7;
		margin-bottom: 2.5rem;
	}

	.cta-group {
		display: flex;
		gap: 1rem;
		justify-content: center;
	}

	.btn-primary, .btn-secondary {
		padding: 0.625rem 1.75rem;
		border-radius: var(--radius-full);
		font-size: 0.9375rem;
		font-weight: 500;
		transition: all var(--transition-fast);
	}

	.btn-primary {
		background: var(--accent-cyan);
		color: var(--bg-primary);
	}
	.btn-primary:hover {
		background: #33ddff;
		box-shadow: 0 0 24px rgba(0, 212, 255, 0.3);
		text-decoration: none;
	}

	.btn-secondary {
		border: 1px solid var(--border);
		color: var(--text-primary);
	}
	.btn-secondary:hover {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
		text-decoration: none;
	}

	.features {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 1.5rem;
		padding: 4rem 2rem;
		max-width: 960px;
		margin: 0 auto;
	}

	.feature {
		padding: 1.5rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		text-align: center;
	}

	.feature-icon {
		font-size: 2rem;
		color: var(--accent-cyan);
		margin-bottom: 0.75rem;
		font-family: var(--font-mono);
	}

	.feature h3 {
		font-size: 1rem;
		font-weight: 600;
		margin-bottom: 0.5rem;
	}

	.feature p {
		font-size: 0.875rem;
		color: var(--text-secondary);
		line-height: 1.6;
	}

	.protocols {
		padding: 4rem 2rem;
		max-width: 960px;
		margin: 0 auto;
		text-align: center;
	}

	.protocols h2 {
		font-size: 1.5rem;
		font-weight: 600;
		margin-bottom: 2rem;
	}

	.protocol-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 1rem;
		text-align: left;
	}

	.protocol-card {
		padding: 1.25rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		transition: all var(--transition-fast);
	}

	.protocol-card:hover {
		border-color: var(--accent-cyan);
		background: var(--bg-card-hover);
	}

	.band {
		font-size: 0.75rem;
		color: var(--accent-cyan);
		font-weight: 500;
		letter-spacing: 0.03em;
	}

	.protocol-card h4 {
		font-size: 1rem;
		margin: 0.375rem 0 0.5rem;
	}

	.protocol-card p {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		line-height: 1.5;
	}

	footer {
		padding: 3rem 2rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.8rem;
		border-top: 1px solid var(--border);
	}
</style>
