<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Imprint (Impressum)
-->
<script lang="ts">
	import Nav from '$lib/components/layout/Nav.svelte';
</script>

<svelte:head>
	<title>Imprint — Fluctara</title>
</svelte:head>

<Nav />

<main class="legal-page">
	<article class="legal-content">
		<h1>Imprint (Impressum)</h1>

		<section>
			<h2>Operator</h2>
			<p>
				Miroslav Šotek<br />
				ANULUM / Fortis Studio<br />
				Marbach SG, Switzerland
			</p>
		</section>

		<section>
			<h2>Contact</h2>
			<p>
				Email: <a href="mailto:protoscience@anulum.li">protoscience@anulum.li</a><br />
				Web: <a href="https://www.anulum.li">www.anulum.li</a>
			</p>
		</section>

		<section>
			<h2>ORCID</h2>
			<p><a href="https://orcid.org/0009-0009-3560-0851">0009-0009-3560-0851</a></p>
		</section>

		<section>
			<h2>Disclaimer</h2>
			<p>
				Fluctara is a wellness and personal development tool. It is not a medical
				device and is not intended to diagnose, treat, cure, or prevent any disease.
			</p>
		</section>

		<section>
			<h2>Applicable Law</h2>
			<p>Swiss law. Jurisdiction: Canton of St. Gallen, Switzerland.</p>
		</section>
	</article>
</main>

<style>
	.legal-page {
		max-width: 800px;
		margin: 0 auto;
		padding: 2rem 1.5rem 4rem;
	}

	.legal-content h1 {
		font-size: 2rem;
		margin-bottom: 1.5rem;
	}

	section {
		margin-bottom: 1.5rem;
	}

	h2 {
		font-size: 1.2rem;
		margin-bottom: 0.5rem;
	}

	a {
		color: var(--accent, #7c6aef);
	}
</style>
