<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Privacy Policy
-->
<script lang="ts">
	import Nav from '$lib/components/layout/Nav.svelte';
</script>

<svelte:head>
	<title>Privacy Policy — Fluctara</title>
	<meta name="description" content="Fluctara privacy policy covering nDSG, GDPR, and health data processing." />
</svelte:head>

<Nav />

<main class="legal-page">
	<article class="legal-content">
		<h1>Privacy Policy</h1>
		<p class="effective-date">Effective: 4 April 2026 &middot; Version 1.0</p>

		<section>
			<h2>1. Controller</h2>
			<p>
				Miroslav Šotek, operating as <strong>ANULUM / Fortis Studio</strong><br />
				Marbach SG, Switzerland<br />
				Email: <a href="mailto:protoscience@anulum.li">protoscience@anulum.li</a><br />
				Website: <a href="https://www.anulum.li">www.anulum.li</a>
			</p>
			<p>
				This privacy policy applies to the Fluctara platform accessible at
				<a href="https://app.fluctara.com">app.fluctara.com</a> and
				<a href="https://api.fluctara.com">api.fluctara.com</a>.
			</p>
		</section>

		<section>
			<h2>2. Applicable Law</h2>
			<p>
				This policy complies with the Swiss Federal Act on Data Protection
				(<strong>nDSG</strong>, in force since 1 September 2023) and, where applicable to users
				in the European Economic Area, the EU General Data Protection Regulation
				(<strong>GDPR</strong>).
			</p>
		</section>

		<section>
			<h2>3. Data We Collect</h2>

			<h3>3.1 Account Data</h3>
			<p>When you register, we collect:</p>
			<ul>
				<li>Email address</li>
				<li>Display name</li>
				<li>Password (stored as PBKDF2-HMAC-SHA256 hash with 600,000 iterations; we never store your plaintext password)</li>
			</ul>

			<h3>3.2 Health and Biometric Data (Particularly Sensitive)</h3>
			<p>
				Under Art. 5 lit. c nDSG and Art. 9 GDPR, health data is classified as
				<strong>particularly sensitive personal data</strong> (<em>besonders schützenswerte
				Personendaten</em>). We collect the following <strong>only with your explicit consent</strong>:
			</p>
			<ul>
				<li>Health conditions: epilepsy, pacemaker, heart condition, pregnancy, psychiatric conditions</li>
				<li>Biometric measurements: heart rate, heart rate variability (HRV-RMSSD)</li>
				<li>EEG frequency bands: alpha, beta, theta, delta, gamma</li>
				<li>Entrainment session data: duration, protocol, EVS grade, state</li>
				<li>Clinical assessment responses and scores</li>
				<li>Birth date, chronotype, and individualised audio frequency (IAF)</li>
				<li>Wellness goals, experience level, sound sensitivity</li>
			</ul>
			<p>
				You may withdraw consent at any time via your account settings.
				Withdrawal does not affect the lawfulness of processing before withdrawal.
			</p>

			<h3>3.3 Wearable Device Data</h3>
			<p>
				If you connect a wearable device (Fitbit, Oura, Garmin, Polar, Withings, WHOOP,
				Huawei, Samsung, or via Terra), we receive biometric data through OAuth-authorised
				API access. You control this connection and can revoke access at any time via the
				provider's settings or your Fluctara account.
			</p>

			<h3>3.4 Usage Data</h3>
			<ul>
				<li>Session history and analytics events (internal only — no third-party analytics)</li>
				<li>In-app actions for product improvement</li>
				<li>IP address (logged in audit entries for security)</li>
			</ul>

			<h3>3.5 Data We Do NOT Collect</h3>
			<ul>
				<li>We do not use cookies for authentication or tracking</li>
				<li>We do not use Google Analytics, Meta Pixel, or any third-party analytics service</li>
				<li>We do not sell or share your data with advertisers</li>
				<li>We do not store payment card details (handled entirely by our payment processor)</li>
			</ul>
		</section>

		<section>
			<h2>4. Legal Basis for Processing</h2>
			<table>
				<thead>
					<tr>
						<th>Data Category</th>
						<th>Legal Basis (nDSG / GDPR)</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>Account data (email, name)</td>
						<td>Contract performance (Art. 6(1)(b) GDPR)</td>
					</tr>
					<tr>
						<td>Health and biometric data</td>
						<td>Explicit consent (Art. 6(1)(a) + Art. 9(2)(a) GDPR; Art. 6(6) nDSG)</td>
					</tr>
					<tr>
						<td>Wearable device data</td>
						<td>Explicit consent (Art. 6(1)(a) + Art. 9(2)(a) GDPR; Art. 6(6) nDSG)</td>
					</tr>
					<tr>
						<td>Usage and analytics data</td>
						<td>Legitimate interest (Art. 6(1)(f) GDPR; Art. 31(1) nDSG)</td>
					</tr>
					<tr>
						<td>Security logs (IP, actions)</td>
						<td>Legitimate interest (Art. 6(1)(f) GDPR; Art. 31(1) nDSG)</td>
					</tr>
				</tbody>
			</table>
		</section>

		<section>
			<h2>5. Data Processors and Transfers</h2>
			<table>
				<thead>
					<tr>
						<th>Processor</th>
						<th>Purpose</th>
						<th>Location</th>
						<th>Safeguards</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>Hetzner Online GmbH</td>
						<td>Server hosting</td>
						<td>Helsinki, Finland (EU)</td>
						<td>DPA in place; EU data residency</td>
					</tr>
					<tr>
						<td>Stripe, Inc.</td>
						<td>Payment processing</td>
						<td>USA</td>
						<td>Swiss-US Data Privacy Framework; DPA</td>
					</tr>
					<tr>
						<td>Google LLC (Google Fonts)</td>
						<td>Font delivery (CSS only)</td>
						<td>USA</td>
						<td>Swiss-US Data Privacy Framework</td>
					</tr>
					<tr>
						<td>GitHub, Inc.</td>
						<td>Landing page hosting (fluctara.com)</td>
						<td>USA</td>
						<td>Swiss-US Data Privacy Framework</td>
					</tr>
				</tbody>
			</table>
			<p>
				Wearable data providers (Fitbit/Google, Oura, Garmin, etc.) are not our processors.
				They are independent controllers. We access their data only with your OAuth consent.
			</p>
		</section>

		<section>
			<h2>6. Data Retention</h2>
			<ul>
				<li><strong>Account data:</strong> retained while your account is active. Deleted within 30 days of account deletion request.</li>
				<li><strong>Health and biometric data:</strong> retained while your account is active. Deleted upon account deletion or consent withdrawal.</li>
				<li><strong>Audit logs:</strong> retained for 12 months for security purposes, then automatically deleted.</li>
				<li><strong>Payment records:</strong> retained for 10 years as required by Swiss tax law (Art. 958f OR).</li>
			</ul>
		</section>

		<section>
			<h2>7. Your Rights</h2>
			<p>Under nDSG (Art. 25-29) and GDPR (Art. 15-22), you have the right to:</p>
			<ul>
				<li><strong>Access:</strong> request a copy of your personal data</li>
				<li><strong>Rectification:</strong> correct inaccurate data</li>
				<li><strong>Deletion:</strong> request erasure of your data ("right to be forgotten")</li>
				<li><strong>Data portability:</strong> receive your data in a structured, machine-readable format</li>
				<li><strong>Restriction:</strong> restrict processing under certain conditions</li>
				<li><strong>Objection:</strong> object to processing based on legitimate interest</li>
				<li><strong>Withdraw consent:</strong> at any time, without affecting prior processing</li>
			</ul>
			<p>
				To exercise these rights, contact
				<a href="mailto:protoscience@anulum.li">protoscience@anulum.li</a>.
				We respond within 30 days (nDSG) / one month (GDPR).
			</p>
		</section>

		<section>
			<h2>8. Security</h2>
			<ul>
				<li>All data transmitted via HTTPS/TLS</li>
				<li>Passwords hashed with PBKDF2-HMAC-SHA256 (600,000 iterations)</li>
				<li>HMAC-signed authentication tokens (24-hour expiry)</li>
				<li>Security headers: HSTS, CSP, X-Frame-Options DENY, X-Content-Type-Options nosniff</li>
				<li>CORS restricted to authorised origins</li>
				<li>Comprehensive audit logging</li>
			</ul>
		</section>

		<section>
			<h2>9. Children</h2>
			<p>
				Fluctara is not intended for persons under 16 years of age. We do not knowingly
				collect data from children. If you believe a child has provided us data, contact
				us and we will delete it promptly.
			</p>
		</section>

		<section>
			<h2>10. Supervisory Authority</h2>
			<p>
				If you believe your data protection rights have been violated, you may lodge a
				complaint with:
			</p>
			<ul>
				<li><strong>Switzerland:</strong> Federal Data Protection and Information Commissioner (FDPIC), <a href="https://www.edoeb.admin.ch">edoeb.admin.ch</a></li>
				<li><strong>EU:</strong> Your local supervisory authority under GDPR Art. 77</li>
			</ul>
		</section>

		<section>
			<h2>11. Changes to This Policy</h2>
			<p>
				We may update this policy. Material changes will be notified via email or in-app
				notification. The current version is always available at
				<a href="https://app.fluctara.com/privacy">app.fluctara.com/privacy</a>.
			</p>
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
		margin-bottom: 0.5rem;
	}

	.effective-date {
		color: var(--text-muted, #888);
		margin-bottom: 2rem;
		font-size: 0.9rem;
	}

	section {
		margin-bottom: 2rem;
	}

	h2 {
		font-size: 1.3rem;
		margin-bottom: 0.75rem;
		border-bottom: 1px solid var(--border, #333);
		padding-bottom: 0.5rem;
	}

	h3 {
		font-size: 1.1rem;
		margin: 1rem 0 0.5rem;
	}

	ul {
		padding-left: 1.5rem;
	}

	li {
		margin-bottom: 0.4rem;
		line-height: 1.6;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		margin: 1rem 0;
		font-size: 0.9rem;
	}

	th, td {
		border: 1px solid var(--border, #333);
		padding: 0.5rem 0.75rem;
		text-align: left;
	}

	th {
		background: var(--surface, #1a1a1a);
		font-weight: 600;
	}

	a {
		color: var(--accent, #7c6aef);
	}
</style>
