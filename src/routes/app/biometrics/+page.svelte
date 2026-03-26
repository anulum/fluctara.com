<script lang="ts">
	import Card from '$lib/components/ui/Card.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';

	const bands = [
		{ name: 'Delta', value: 12.4, color: '#6366f1' },
		{ name: 'Theta', value: 18.7, color: '#8b5cf6' },
		{ name: 'Alpha', value: 25.1, color: '#3b82f6' },
		{ name: 'Beta', value: 14.3, color: '#f59e0b' },
		{ name: 'Gamma', value: 8.2, color: '#ef4444' }
	];
</script>

<svelte:head>
	<title>Biometrics — Fluctara</title>
</svelte:head>

<div class="page">
	<h2>Biometric Dashboard</h2>
	<p class="subtitle">Real-time physiological metrics and trends</p>

	<section class="metrics" aria-label="Current biometric readings">
		<MetricTile label="Heart Rate" value={68} unit="bpm" status="good" trend="stable" />
		<MetricTile label="HRV (RMSSD)" value={42.3} unit="ms" status="good" trend="up" />
		<MetricTile label="Coherence" value={0.72} status="good" trend="up" />
		<MetricTile label="Stress Index" value={0.35} status="good" trend="down" />
		<MetricTile label="SpO2" value={98} unit="%" status="good" trend="stable" />
		<MetricTile label="Resp. Rate" value={14} unit="/min" status="neutral" trend="stable" />
	</section>

	<div class="panels">
		<Card>
			<div class="panel-inner">
				<h3>EEG Band Power</h3>
				<BandChart {bands} />
			</div>
		</Card>

		<Card>
			<div class="panel-inner">
				<h3>Session Trends</h3>
				<div class="trend-list" role="list" aria-label="Recent session trends">
					<div class="trend-item" role="listitem">
						<span class="trend-label">Avg EVS (7d)</span>
						<span class="trend-value good">72.4</span>
						<span class="trend-delta up">+3.2</span>
					</div>
					<div class="trend-item" role="listitem">
						<span class="trend-label">Avg HRV (7d)</span>
						<span class="trend-value good">45.1 ms</span>
						<span class="trend-delta up">+2.8</span>
					</div>
					<div class="trend-item" role="listitem">
						<span class="trend-label">Sessions (7d)</span>
						<span class="trend-value">5</span>
						<span class="trend-delta stable">=</span>
					</div>
					<div class="trend-item" role="listitem">
						<span class="trend-label">Stress (7d avg)</span>
						<span class="trend-value good">0.32</span>
						<span class="trend-delta down">-0.08</span>
					</div>
				</div>
			</div>
		</Card>
	</div>

	<Card>
		<div class="panel-inner">
			<h3>Connected Devices</h3>
			<p class="empty-state">No devices connected. Pair a wearable in Settings to see live data.</p>
		</div>
	</Card>
</div>

<style>
	.page { max-width: 960px; }

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		margin-bottom: 0.25rem;
	}

	.subtitle {
		color: var(--text-secondary);
		font-size: 0.875rem;
		margin-bottom: 1.5rem;
	}

	h3 {
		font-size: 1rem;
		font-weight: 600;
		margin-bottom: 1rem;
	}

	.metrics {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}

	.panels {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-bottom: 1rem;
	}

	.panel-inner { padding: 1.25rem; }

	.trend-list {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.trend-item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.trend-label {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		flex: 1;
	}

	.trend-value {
		font-size: 0.875rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.trend-value.good { color: var(--accent-green); }

	.trend-delta {
		font-size: 0.75rem;
		font-weight: 600;
		min-width: 3rem;
		text-align: right;
	}

	.trend-delta.up { color: var(--accent-green); }
	.trend-delta.down { color: var(--accent-green); }
	.trend-delta.stable { color: var(--text-muted); }

	.empty-state {
		color: var(--text-muted);
		font-size: 0.875rem;
		padding: 1.5rem 0;
		text-align: center;
	}

	@media (max-width: 768px) {
		.panels { grid-template-columns: 1fr; }
		.metrics { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
	}

	@media (max-width: 480px) {
		.metrics { grid-template-columns: 1fr 1fr; }
	}
</style>
