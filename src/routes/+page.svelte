<svelte:head>
	<title>Fluctara — Consciousness-Grade Audio Entrainment</title>
	<meta
		name="description"
		content="Fluctara generates personalized binaural and isochronic audio protocols grounded in SCPN physics and real-time biometric feedback."
	/>
</svelte:head>

<main>
	<section class="hero">
		<div class="hero-content">
			<h1>Fluctara</h1>
			<p class="tagline">Consciousness-grade audio entrainment</p>
			<p class="description">
				Personalized binaural and isochronic audio protocols grounded in
				<abbr title="Self-Consistent Phenomenological Network">SCPN</abbr> physics,
				driven by real-time biometric feedback.
			</p>
			<div class="cta">
				<span class="status">Coming soon</span>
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
		display: flex;
		flex-direction: column;
	}

	.hero {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
		padding: 2rem;
	}

	.hero-content {
		max-width: 640px;
	}

	h1 {
		font-size: clamp(3rem, 8vw, 5rem);
		font-weight: 300;
		letter-spacing: -0.02em;
		background: linear-gradient(135deg, var(--color-primary-light), var(--color-accent));
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
		margin-bottom: 0.5rem;
	}

	.tagline {
		font-size: 1.25rem;
		color: var(--color-text-muted);
		font-weight: 300;
		margin-bottom: 1.5rem;
	}

	.description {
		font-size: 1rem;
		color: var(--color-text-muted);
		line-height: 1.7;
		margin-bottom: 2rem;
	}

	.status {
		display: inline-block;
		padding: 0.5rem 1.5rem;
		border: 1px solid var(--color-primary);
		border-radius: 2rem;
		color: var(--color-primary-light);
		font-size: 0.875rem;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	footer {
		padding: 2rem;
		text-align: center;
		color: var(--color-text-muted);
		font-size: 0.8rem;
	}
</style>
