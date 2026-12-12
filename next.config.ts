// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Next.js configuration
import type { NextConfig } from "next";

// The app is a pure client-side SPA (every page is "use client", all data comes
// from the FastAPI backend over fetch/WebSocket), so it ships as static files
// served by Caddy (operations/caddy/fluctara.caddy) behind the same origin as the API.
// `output: "export"` makes `next build` emit a static `out/` directory.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  // Tier 0 keeps agent instruction files in the monorepo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  /**
   * Preserve complete native compiler options while avoiding invalid warmed disk-cache hashes.
   * @param configuration Actual compiler options supplied by Next.
   * @returns The original options object with caching disabled.
   */
  webpack(configuration: { cache?: boolean | object }) {
    configuration.cache = false;
    return configuration;
  },
};

export default nextConfig;
