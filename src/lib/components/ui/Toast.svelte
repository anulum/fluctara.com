<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Toast Component
-->
<script lang="ts">
	import { toasts, dismissToast } from '$lib/stores/toast.svelte';
</script>

{#if toasts.items.length > 0}
	<div class="toast-container" aria-live="assertive" role="status">
		{#each toasts.items as toast (toast.id)}
			<div class="toast {toast.type}" role="alert">
				<span class="message">{toast.message}</span>
				<button class="dismiss" onclick={() => dismissToast(toast.id)} aria-label="Dismiss">&times;</button>
			</div>
		{/each}
	</div>
{/if}

<style>
	.toast-container {
		position: fixed;
		top: 1rem;
		right: 1rem;
		z-index: 2000;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		max-width: 380px;
	}

	.toast {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border-radius: var(--radius-md);
		font-size: 0.875rem;
		box-shadow: var(--shadow-md);
		animation: slide-in 0.2s ease-out;
	}

	.info    { background: var(--bg-card); border: 1px solid var(--accent-cyan); }
	.success { background: var(--bg-card); border: 1px solid var(--accent-green); }
	.error   { background: var(--bg-card); border: 1px solid var(--accent-red); }
	.warning { background: var(--bg-card); border: 1px solid var(--accent-amber); }

	.message { flex: 1; }

	.dismiss {
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: 1.25rem;
		line-height: 1;
		padding: 0;
	}

	.dismiss:hover { color: var(--text-primary); }

	@keyframes slide-in {
		from { transform: translateX(100%); opacity: 0; }
		to { transform: translateX(0); opacity: 1; }
	}
</style>
