<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Spinner Component
-->
<script lang="ts">
	interface Props {
		size?: number;
	}

	let { size = 24 }: Props = $props();
</script>

<svg
	class="spinner"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2.5"
>
	<circle cx="12" cy="12" r="10" opacity="0.2" />
	<path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round" />
</svg>

<style>
	.spinner {
		animation: spin 0.8s linear infinite;
		color: var(--accent-cyan);
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}
</style>
