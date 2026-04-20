<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EVS Dashboard (proof-of-entrainment spectral display, band powers, score trend)
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { evsStandaloneApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let history = $state<Record<string, unknown>[]>([]);
	let snapshot = $state<Record<string, unknown> | null>(null);
	let baseline = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let phase = $state<'idle' | 'baseline' | 'session'>('idle');
	let targetHz = $state(10);

	// Spectral visualisation canvases
	let bandCanvas = $state<HTMLCanvasElement | null>(null);
	let trendCanvas = $state<HTMLCanvasElement | null>(null);
	let alignCanvas = $state<HTMLCanvasElement | null>(null);
	let animFrame: number | null = null;
	let pollTimer: ReturnType<typeof setInterval> | null = null;

	onMount(async () => {
		await Promise.allSettled([
			evsStandaloneApi.history(30).then(h => {
				history = (Array.isArray(h) ? h : (h as Record<string, unknown>).history ?? []) as Record<string, unknown>[];
			}),
			evsStandaloneApi.snapshot().then(s => { snapshot = s; }),
		]);
		loading = false;
		drawAll();
	});

	onDestroy(() => {
		stopPolling();
		if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
	});

	// ── Controls ─────────────────────────────────────────────

	async function startBaseline() {
		try {
			await evsStandaloneApi.baselineStart();
			phase = 'baseline';
			addToast('Baseline started — collecting samples', 'success');
		} catch { addToast('Failed to start baseline', 'error'); }
	}

	async function finalizeBaseline() {
		try {
			baseline = await evsStandaloneApi.baselineFinalize();
			phase = 'idle';
			addToast('Baseline finalized', 'success');
		} catch { addToast('Finalize failed', 'error'); }
	}

	async function startSession() {
		try {
			const hz = Number(targetHz);
			if (!Number.isFinite(hz) || hz <= 0) {
				addToast('Target Hz must be > 0', 'error');
				return;
			}
			await evsStandaloneApi.sessionStart(hz);
			phase = 'session';
			startPolling();
			addToast(`EVS session started (${hz.toFixed(1)} Hz)`, 'success');
		} catch { addToast('Failed to start session', 'error'); }
	}

	async function stopSession() {
		try {
			stopPolling();
			await evsStandaloneApi.sessionStop();
			phase = 'idle';
			const raw = await evsStandaloneApi.history(30) as unknown;
			if (Array.isArray(raw)) { history = raw as Record<string, unknown>[]; }
			else { const d = raw as Record<string, unknown>; history = (d.history ?? []) as Record<string, unknown>[]; }
			drawAll();
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function refreshSnapshot() {
		try {
			snapshot = await evsStandaloneApi.snapshot();
			drawAll();
		} catch { addToast('Snapshot unavailable', 'info'); }
	}

	async function resetEvs() {
		try {
			stopPolling();
			await evsStandaloneApi.reset();
			snapshot = null;
			baseline = null;
			history = [];
			phase = 'idle';
			drawAll();
			addToast('EVS reset', 'info');
		} catch { addToast('Reset failed', 'error'); }
	}

	// ── Polling during session ──────────────────────────────

	function startPolling() {
		stopPolling();
		pollTimer = setInterval(async () => {
			try {
				snapshot = await evsStandaloneApi.snapshot();
				const raw = await evsStandaloneApi.history(60) as unknown;
				if (Array.isArray(raw)) { history = raw as Record<string, unknown>[]; }
				else { const d = raw as Record<string, unknown>; history = (d.history ?? []) as Record<string, unknown>[]; }
				drawAll();
			} catch { /* polling failure is non-fatal */ }
		}, 1000);
	}

	function stopPolling() {
		if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
	}

	// ── Spectral drawing ────────────────────────────────────

	function drawAll() {
		drawBandPowers();
		drawEVSTrend();
		drawPeakAlignment();
	}

	/** Band Power Bars — proof of which frequencies dominate */
	function drawBandPowers() {
		if (!bandCanvas) return;
		const ctx = bandCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = bandCanvas.clientWidth;
		const h = bandCanvas.clientHeight;
		bandCanvas.width = w * dpr;
		bandCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = '#0d1117';
		ctx.fillRect(0, 0, w, h);

		// Extract band powers from snapshot
		const snap = snapshot as Record<string, unknown> | null;
		const bp = extractBandPowers(snap);
		if (!bp) {
			ctx.fillStyle = '#4a5568';
			ctx.font = '12px monospace';
			ctx.textAlign = 'center';
			ctx.fillText('No spectral data — start a session', w / 2, h / 2);
			return;
		}

		const bands: { name: string; value: number; colour: string; range: string }[] = [
			{ name: 'δ Delta', value: bp.delta, colour: '#6366f1', range: '0.5–4 Hz' },
			{ name: 'θ Theta', value: bp.theta, colour: '#06b6d4', range: '4–8 Hz' },
			{ name: 'α Alpha', value: bp.alpha, colour: '#22c55e', range: '8–13 Hz' },
			{ name: 'β Beta', value: bp.beta, colour: '#f59e0b', range: '15–30 Hz' },
			{ name: 'γ Gamma', value: bp.gamma, colour: '#ef4444', range: '30–100 Hz' },
		];

		const maxVal = Math.max(...bands.map(b => b.value), 0.01);
		const barH = Math.min(28, (h - 30) / bands.length - 8);
		const labelW = 90;
		const valueW = 50;
		const barAreaW = w - labelW - valueW - 20;

		// Determine target band
		const targetBand = (snap?.target_band as string) ?? '';

		for (let i = 0; i < bands.length; i++) {
			const b = bands[i];
			const y = 10 + i * (barH + 8);
			const barW = (b.value / maxVal) * barAreaW;
			const isTarget = targetBand.toLowerCase().includes(b.name.split(' ')[1].toLowerCase());

			// Label
			ctx.fillStyle = isTarget ? '#e2e8f0' : '#94a3b8';
			ctx.font = isTarget ? 'bold 11px monospace' : '11px monospace';
			ctx.textAlign = 'left';
			ctx.fillText(b.name, 6, y + barH / 2 + 4);

			// Bar background
			ctx.fillStyle = '#1e293b';
			ctx.fillRect(labelW, y, barAreaW, barH);

			// Bar fill
			const grad = ctx.createLinearGradient(labelW, y, labelW + barW, y);
			grad.addColorStop(0, b.colour + 'cc');
			grad.addColorStop(1, b.colour);
			ctx.fillStyle = grad;
			ctx.fillRect(labelW, y, barW, barH);

			// Target indicator
			if (isTarget) {
				ctx.strokeStyle = '#fbbf24';
				ctx.lineWidth = 2;
				ctx.strokeRect(labelW - 1, y - 1, barAreaW + 2, barH + 2);
			}

			// Value
			ctx.fillStyle = '#e2e8f0';
			ctx.font = '11px monospace';
			ctx.textAlign = 'right';
			ctx.fillText(`${(b.value * 100).toFixed(1)}%`, w - 6, y + barH / 2 + 4);
		}

		// Range labels at bottom
		ctx.fillStyle = '#64748b';
		ctx.font = '9px monospace';
		ctx.textAlign = 'center';
		for (let i = 0; i < bands.length; i++) {
			const y = 10 + i * (barH + 8) + barH + 3;
			ctx.fillText(bands[i].range, labelW + barAreaW / 2, y + 6);
		}
	}

	/** EVS Score Trend — line chart showing entrainment quality over time */
	function drawEVSTrend() {
		if (!trendCanvas) return;
		const ctx = trendCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = trendCanvas.clientWidth;
		const h = trendCanvas.clientHeight;
		trendCanvas.width = w * dpr;
		trendCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = '#0d1117';
		ctx.fillRect(0, 0, w, h);

		if (history.length < 2) {
			ctx.fillStyle = '#4a5568';
			ctx.font = '12px monospace';
			ctx.textAlign = 'center';
			ctx.fillText('Need ≥2 snapshots for trend', w / 2, h / 2);
			return;
		}

		const pad = { top: 20, right: 12, bottom: 24, left: 40 };
		const pw = w - pad.left - pad.right;
		const ph = h - pad.top - pad.bottom;

		// Data extraction
		const scores = history.map(s => {
			const snap = (s.snapshot ?? s) as Record<string, unknown>;
			return typeof snap.evs_score === 'number' ? snap.evs_score : 0;
		});
		const maxScore = Math.max(100, ...scores);

		// Grid
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = 0.5;
		for (let y = 0; y <= 4; y++) {
			const py = pad.top + (y / 4) * ph;
			ctx.beginPath();
			ctx.moveTo(pad.left, py);
			ctx.lineTo(pad.left + pw, py);
			ctx.stroke();
			ctx.fillStyle = '#64748b';
			ctx.font = '9px monospace';
			ctx.textAlign = 'right';
			ctx.fillText(String(Math.round(maxScore * (1 - y / 4))), pad.left - 4, py + 3);
		}

		// Verification threshold line at 70
		const verifyY = pad.top + (1 - 70 / maxScore) * ph;
		ctx.strokeStyle = '#22c55e44';
		ctx.lineWidth = 1;
		ctx.setLineDash([4, 3]);
		ctx.beginPath();
		ctx.moveTo(pad.left, verifyY);
		ctx.lineTo(pad.left + pw, verifyY);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.fillStyle = '#22c55e88';
		ctx.font = '9px monospace';
		ctx.textAlign = 'left';
		ctx.fillText('verified', pad.left + pw - 40, verifyY - 3);

		// Score line
		ctx.strokeStyle = '#00d4ff';
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let i = 0; i < scores.length; i++) {
			const x = pad.left + (i / (scores.length - 1)) * pw;
			const y = pad.top + (1 - scores[i] / maxScore) * ph;
			if (i === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();

		// Fill area under line
		ctx.lineTo(pad.left + pw, pad.top + ph);
		ctx.lineTo(pad.left, pad.top + ph);
		ctx.closePath();
		const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ph);
		grad.addColorStop(0, '#00d4ff22');
		grad.addColorStop(1, '#00d4ff00');
		ctx.fillStyle = grad;
		ctx.fill();

		// Score dots — colour based on verification
		for (let i = 0; i < scores.length; i++) {
			const x = pad.left + (i / (scores.length - 1)) * pw;
			const y = pad.top + (1 - scores[i] / maxScore) * ph;
			const snap = (history[i].snapshot ?? history[i]) as Record<string, unknown>;
			const verified = snap.is_verified === true;
			ctx.fillStyle = verified ? '#22c55e' : '#f59e0b';
			ctx.beginPath();
			ctx.arc(x, y, 3, 0, Math.PI * 2);
			ctx.fill();
		}

		// X-axis
		ctx.fillStyle = '#64748b';
		ctx.font = '9px monospace';
		ctx.textAlign = 'center';
		ctx.fillText('oldest', pad.left + 20, h - 4);
		ctx.fillText('latest', pad.left + pw - 20, h - 4);
	}

	/** Peak Alignment Indicator — visual showing target_hz vs spectral peak */
	function drawPeakAlignment() {
		if (!alignCanvas) return;
		const ctx = alignCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = alignCanvas.clientWidth;
		const h = alignCanvas.clientHeight;
		alignCanvas.width = w * dpr;
		alignCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = '#0d1117';
		ctx.fillRect(0, 0, w, h);

		const snap = snapshot as Record<string, unknown> | null;
		const innerSnap = (snap?.snapshot ?? snap) as Record<string, unknown> | null;
		if (!innerSnap) {
			ctx.fillStyle = '#4a5568';
			ctx.font = '12px monospace';
			ctx.textAlign = 'center';
			ctx.fillText('No data', w / 2, h / 2);
			return;
		}

		const targetHz = Number(innerSnap.target_hz ?? 0);
		const peakHz = Number(innerSnap.spectral_peak_hz ?? innerSnap.peak_hz ?? 0);
		const alignment = Number(innerSnap.peak_alignment ?? 0);

		if (targetHz === 0) {
			ctx.fillStyle = '#4a5568';
			ctx.font = '12px monospace';
			ctx.textAlign = 'center';
			ctx.fillText('Set target frequency first', w / 2, h / 2);
			return;
		}

		const pad = 30;
		const barY = h / 2;
		const barW = w - pad * 2;

		// Frequency range: 0 to 50 Hz
		const maxHz = 50;
		const hzToX = (hz: number) => pad + (Math.min(hz, maxHz) / maxHz) * barW;

		// Frequency axis
		ctx.strokeStyle = '#334155';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(pad, barY);
		ctx.lineTo(pad + barW, barY);
		ctx.stroke();

		// Tick marks
		ctx.fillStyle = '#64748b';
		ctx.font = '9px monospace';
		ctx.textAlign = 'center';
		for (let hz = 0; hz <= maxHz; hz += 10) {
			const x = hzToX(hz);
			ctx.beginPath();
			ctx.moveTo(x, barY - 3);
			ctx.lineTo(x, barY + 3);
			ctx.stroke();
			ctx.fillText(`${hz}`, x, barY + 14);
		}

		// Band regions
		const bandRegions = [
			{ lo: 0.5, hi: 4, colour: '#6366f133', label: 'δ' },
			{ lo: 4, hi: 8, colour: '#06b6d433', label: 'θ' },
			{ lo: 8, hi: 13, colour: '#22c55e33', label: 'α' },
			{ lo: 15, hi: 30, colour: '#f59e0b33', label: 'β' },
			{ lo: 30, hi: 50, colour: '#ef444433', label: 'γ' },
		];
		for (const r of bandRegions) {
			const x0 = hzToX(r.lo);
			const x1 = hzToX(r.hi);
			ctx.fillStyle = r.colour;
			ctx.fillRect(x0, barY - 20, x1 - x0, 40);
			ctx.fillStyle = '#64748b';
			ctx.font = '10px monospace';
			ctx.fillText(r.label, (x0 + x1) / 2, barY - 24);
		}

		// Target frequency marker
		const targetX = hzToX(targetHz);
		ctx.strokeStyle = '#fbbf24';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(targetX, barY - 30);
		ctx.lineTo(targetX, barY + 25);
		ctx.stroke();
		ctx.fillStyle = '#fbbf24';
		ctx.font = 'bold 10px monospace';
		ctx.textAlign = 'center';
		ctx.fillText(`Target: ${targetHz.toFixed(1)} Hz`, targetX, barY - 34);

		// Peak frequency marker
		if (peakHz > 0) {
			const peakX = hzToX(peakHz);
			ctx.strokeStyle = '#00d4ff';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(peakX, barY - 25);
			ctx.lineTo(peakX, barY + 30);
			ctx.stroke();
			ctx.fillStyle = '#00d4ff';
			ctx.font = 'bold 10px monospace';
			ctx.fillText(`Peak: ${peakHz.toFixed(1)} Hz`, peakX, barY + 42);

			// Alignment arc between target and peak
			const midX = (targetX + peakX) / 2;
			const arcH = Math.abs(peakX - targetX) * 0.3 + 5;
			ctx.strokeStyle = alignment > 0.8 ? '#22c55e' : alignment > 0.5 ? '#f59e0b' : '#ef4444';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(targetX, barY - 20);
			ctx.quadraticCurveTo(midX, barY - 20 - arcH, peakX, barY - 20);
			ctx.stroke();

			// Alignment percentage
			ctx.fillStyle = ctx.strokeStyle;
			ctx.font = 'bold 11px monospace';
			ctx.fillText(`${(alignment * 100).toFixed(0)}%`, midX, barY - 20 - arcH - 4);
		}
	}

	function extractBandPowers(snap: Record<string, unknown> | null): { delta: number; theta: number; alpha: number; beta: number; gamma: number } | null {
		if (!snap) return null;
		const inner = (snap.snapshot ?? snap) as Record<string, unknown>;
		const bp = inner.band_powers_relative ?? inner.band_powers ?? null;
		if (bp && typeof bp === 'object') {
			const b = bp as Record<string, unknown>;
			return {
				delta: Number(b.delta ?? 0),
				theta: Number(b.theta ?? 0),
				alpha: Number(b.alpha ?? 0),
				beta: Number(b.beta ?? 0),
				gamma: Number(b.gamma ?? 0),
			};
		}
		// Try flat fields
		if ('delta' in inner || 'eeg_alpha' in inner) {
			return {
				delta: Number(inner.delta ?? inner.eeg_delta ?? 0),
				theta: Number(inner.theta ?? inner.eeg_theta ?? 0),
				alpha: Number(inner.alpha ?? inner.eeg_alpha ?? 0),
				beta: Number(inner.beta ?? inner.eeg_beta ?? 0),
				gamma: Number(inner.gamma ?? inner.eeg_gamma ?? 0),
			};
		}
		return null;
	}

	// ── Derived ─────────────────────────────────────────────

	let evsScore = $derived(() => {
		if (!snapshot) return null;
		const inner = ((snapshot as Record<string, unknown>).snapshot ?? snapshot) as Record<string, unknown>;
		return typeof inner.evs_score === 'number' ? inner.evs_score : null;
	});

	let isVerified = $derived(() => {
		if (!snapshot) return false;
		const inner = ((snapshot as Record<string, unknown>).snapshot ?? snapshot) as Record<string, unknown>;
		return inner.is_verified === true;
	});

	let confidence = $derived(() => {
		if (!snapshot) return null;
		const inner = ((snapshot as Record<string, unknown>).snapshot ?? snapshot) as Record<string, unknown>;
		return typeof inner.confidence === 'number' ? inner.confidence : null;
	});

	let signalQuality = $derived(() => {
		if (!snapshot) return null;
		const inner = ((snapshot as Record<string, unknown>).snapshot ?? snapshot) as Record<string, unknown>;
		return typeof inner.signal_quality === 'number' ? inner.signal_quality : null;
	});
</script>

<svelte:head><title>EVS Dashboard — Fluctara</title></svelte:head>

<div class="page">
	<div class="page-header">
		<div>
			<h2>EVS Dashboard</h2>
			<p class="subtitle">Entrainment Verification Scoring — proof-of-entrainment spectral analysis</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/clinical"><Button variant="secondary" size="sm">Clinical</Button></a>
				<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
				<a href="/app/predictive"><Button variant="ghost" size="sm">Predictive Health</Button></a>
				<a href="/app/monitor"><Button variant="ghost" size="sm">Continuous Monitor</Button></a>
				<a href="/app/spaceweather"><Button variant="ghost" size="sm">Space Weather</Button></a>
				<a href="/app/calibration"><Button variant="ghost" size="sm">Calibration</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop Dashboard</Button></a>
				<a href="/app/devices"><Button variant="ghost" size="sm">Devices</Button></a>
				<a href="/app/biofeedback"><Button variant="ghost" size="sm">Biofeedback</Button></a>
				<a href="/app/cgm"><Button variant="ghost" size="sm">CGM</Button></a>
			</div>
		</div>
		<div class="header-badges">
			<Badge variant={phase === 'session' ? 'success' : phase === 'baseline' ? 'warning' : 'default'}>{phase}</Badge>
			{#if isVerified()}
				<Badge variant="success">Verified</Badge>
			{/if}
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Controls -->
		<Card>
			<div class="control-panel">
				<div class="btn-row">
					{#if phase === 'idle'}
						<Button variant="primary" size="sm" onclick={startBaseline}>Start Baseline</Button>
						<label class="target-hz-field">
							<span>Target Hz</span>
							<input
								type="number"
								min="0.1"
								max="100"
								step="0.1"
								bind:value={targetHz}
							/>
						</label>
						<Button variant="secondary" size="sm" onclick={startSession}>Start Session</Button>
					{:else if phase === 'baseline'}
						<Button variant="primary" size="sm" onclick={finalizeBaseline}>Finalise Baseline</Button>
					{:else}
						<Button variant="secondary" size="sm" onclick={stopSession}>Stop Session</Button>
					{/if}
					<Button variant="secondary" size="sm" onclick={refreshSnapshot}>Snapshot</Button>
					<Button variant="secondary" size="sm" onclick={resetEvs}>Reset</Button>
				</div>
			</div>
		</Card>

		<!-- Score Hero -->
		<div class="score-hero">
			<Card>
				<div class="hero-panel">
					<div class="hero-score">
						<span class="hero-label">EVS Score</span>
						<span class="hero-value" class:verified={isVerified()} class:low={evsScore() != null && evsScore()! < 50}>
							{evsScore() != null ? evsScore()!.toFixed(0) : '—'}
						</span>
						<span class="hero-sub">{isVerified() ? 'Entrainment verified' : 'Measuring...'}</span>
					</div>
					<div class="hero-metrics">
						<div class="hero-metric">
							<span class="hm-label">Confidence</span>
							<span class="hm-value">{confidence() != null ? `${(confidence()! * 100).toFixed(0)}%` : '—'}</span>
						</div>
						<div class="hero-metric">
							<span class="hm-label">Signal Quality</span>
							<span class="hm-value">{signalQuality() != null ? `${(signalQuality()! * 100).toFixed(0)}%` : '—'}</span>
						</div>
						<div class="hero-metric">
							<span class="hm-label">Snapshots</span>
							<span class="hm-value">{history.length}</span>
						</div>
					</div>
				</div>
			</Card>
		</div>

		<!-- Spectral Visualisations -->
		<div class="viz-grid">
			<!-- Band Power Bars -->
			<section class="viz-section">
				<h3>Band Power Distribution</h3>
				<Card>
					<div class="canvas-wrap">
						<canvas bind:this={bandCanvas} class="evs-canvas band-canvas"></canvas>
					</div>
				</Card>
			</section>

			<!-- Peak Alignment -->
			<section class="viz-section">
				<h3>Peak Frequency Alignment</h3>
				<Card>
					<div class="canvas-wrap">
						<canvas bind:this={alignCanvas} class="evs-canvas align-canvas"></canvas>
					</div>
				</Card>
			</section>
		</div>

		<!-- EVS Trend -->
		<section>
			<h3>EVS Score Trend</h3>
			<Card>
				<div class="canvas-wrap">
					<canvas bind:this={trendCanvas} class="evs-canvas trend-canvas"></canvas>
				</div>
			</Card>
		</section>

		<div class="grid-2">
			<!-- Current Snapshot detail -->
			<section>
				<h3>Current Snapshot</h3>
				<Card>
					<div class="snapshot-panel">
						{#if snapshot}
							{@const inner = ((snapshot as Record<string, unknown>).snapshot ?? snapshot) as Record<string, unknown>}
							{#each Object.entries(inner).filter(([k]) => k !== 'raw' && k !== 'band_powers_relative' && k !== 'band_powers').slice(0, 12) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? val.toFixed(4) : typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No snapshot. Start a baseline or session.</p>
						{/if}
					</div>
				</Card>
			</section>

			<!-- Baseline -->
			<section>
				<h3>Baseline</h3>
				<Card>
					<div class="snapshot-panel">
						{#if baseline}
							{@const inner = ((baseline as Record<string, unknown>).baseline ?? baseline) as Record<string, unknown>}
							{#each Object.entries(inner).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? val.toFixed(4) : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No baseline recorded.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		<!-- History -->
		<section>
			<h3>History ({history.length})</h3>
			{#if history.length > 0}
				<div class="history-list">
					{#each history.slice(0, 20) as entry}
						{@const inner = ((entry as Record<string, unknown>).snapshot ?? entry) as Record<string, unknown>}
						<Card>
							<div class="history-row">
								<span class="score" class:verified-score={inner.is_verified === true}>
									{typeof inner.evs_score === 'number' ? (inner.evs_score as number).toFixed(0) : '—'}
								</span>
								<div class="history-detail">
									<span class="history-band">{inner.target_band ?? ''} @ {typeof inner.target_hz === 'number' ? (inner.target_hz as number).toFixed(1) : '?'} Hz</span>
									<span class="history-meta">
										Peak: {typeof inner.spectral_peak_hz === 'number' ? (inner.spectral_peak_hz as number).toFixed(1) : '?'} Hz ·
										Align: {typeof inner.peak_alignment === 'number' ? ((inner.peak_alignment as number) * 100).toFixed(0) : '?'}% ·
										Conf: {typeof inner.confidence === 'number' ? ((inner.confidence as number) * 100).toFixed(0) : '?'}%
									</span>
								</div>
								{#if inner.is_verified === true}
									<Badge variant="success">V</Badge>
								{:else}
									<Badge variant="warning">—</Badge>
								{/if}
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No EVS history. Complete a session to see scores.</div></Card>
			{/if}
		</section>
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-badges { display: flex; gap: 0.5rem; }
	section { margin-bottom: 1.5rem; }

	.control-panel { padding: 0.75rem 1rem; margin-bottom: 1rem; }
	.btn-row { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
	.target-hz-field { display: flex; align-items: center; gap: 0.35rem; font-size: 0.8rem; color: var(--text-secondary); }
	.target-hz-field input { width: 70px; padding: 0.25rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-family: monospace; }

	/* Score Hero */
	.score-hero { margin-bottom: 1.5rem; }
	.hero-panel { padding: 1.5rem; display: flex; align-items: center; gap: 2rem; }
	.hero-score { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; min-width: 140px; }
	.hero-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); }
	.hero-value { font-size: 3rem; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--text-muted); }
	.hero-value.verified { color: #22c55e; }
	.hero-value.low { color: #f59e0b; }
	.hero-sub { font-size: 0.75rem; color: var(--text-muted); }
	.hero-metrics { display: flex; gap: 2rem; flex: 1; justify-content: center; }
	.hero-metric { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; }
	.hm-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.hm-value { font-size: 1.125rem; font-weight: 700; font-family: monospace; }

	/* Canvases */
	.viz-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem; }
	.viz-section { margin-bottom: 0; }
	.canvas-wrap { padding: 0.5rem; }
	.evs-canvas { width: 100%; border-radius: var(--radius-md); }
	.band-canvas { height: 200px; }
	.align-canvas { height: 200px; }
	.trend-canvas { height: 180px; }

	/* Grid, snapshot, history */
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
	.snapshot-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; }
	.kv-key { color: var(--text-muted); text-transform: capitalize; }
	.kv-val { font-weight: 600; font-family: monospace; }

	.history-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.history-row { padding: 0.5rem 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.score { font-size: 1.25rem; font-weight: 700; min-width: 3rem; color: var(--text-primary); }
	.score.verified-score { color: #22c55e; }
	.history-detail { flex: 1; display: flex; flex-direction: column; gap: 0.125rem; }
	.history-band { font-size: 0.8125rem; text-transform: capitalize; }
	.history-meta { font-size: 0.6875rem; color: var(--text-muted); font-family: monospace; }

	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.grid-2, .viz-grid { grid-template-columns: 1fr; }
		.hero-panel { flex-direction: column; gap: 1rem; }
		.hero-metrics { gap: 1rem; }
		.page-header { flex-direction: column; gap: 0.5rem; }
	}
</style>
