// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Next.js configuration
import type { NextConfig } from "next";

/** Read the full SHA-1 tree ID supplied by the release packager, if enabled. */
function releaseTree(): string | undefined {
  const id = process.env.FLUCTARA_STATIC_RELEASE_TREE;
  if (id !== undefined && !/^[0-9a-f]{40}$/.test(id)) {
    throw new Error("Invalid static release Git tree");
  }
  return id;
}

// The app is a pure client-side SPA (every page is "use client", all data comes
// from the FastAPI backend over fetch/WebSocket), so it ships as static files
// served by Caddy (operations/caddy/fluctara.caddy) behind the same origin as the API.
// `output: "export"` makes `next build` emit a static `out/` directory.
const nextConfig: NextConfig = {
  output: "export",
  /** Keep the framework default for ordinary builds and identify release assets by tree. */
  get generateBuildId() {
    const id = releaseTree();
    return id === undefined ? undefined : () => id;
  },
  images: { unoptimized: true },
  // Tier 0 keeps agent instruction files in the monorepo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  /**
   * Preserve complete native compiler options while avoiding invalid warmed disk-cache hashes.
   * @param configuration Actual compiler options supplied by Next.
   * @param target Next.js compiler target.
   * @returns Compiler options with persistent caching disabled and stable browser IDs on release builds.
   */
  webpack(
    configuration: { cache?: boolean | object; optimization: { moduleIds?: string; splitChunks?: false | { minSize?: number; cacheGroups?: Record<string, unknown> } } },
    { isServer }: { isServer: boolean },
  ) {
    configuration.cache = false;
    // Share medium-sized modules across browser routes without changing
    // the existing cache groups, request limits or server chunking.
    // Smaller splits add two requests to the cold sleep journal (27 vs 25).
    const split = configuration.optimization.splitChunks;
    if (!isServer && split && typeof split.minSize === "number") {
      // Deduplicate shared features without adding requests to the sleep journal.
      if (split.cacheGroups && split.minSize > 8000) {
        // Keep the sensor bus and frame decoder together across Devices,
        // breathing and the lazy sensor runtime, even for small route entries.
        split.cacheGroups.sensorRuntime = {
          test: /[\\/]src[\\/]lib[\\/]sensor-(?:frame|bus)\.ts$/,
          name: "sensor-runtime",
          chunks: "all",
          minChunks: 2,
          enforce: true,
          priority: 5,
          reuseExistingChunk: true,
        };
        // The shell loads these three on every route. Keep them in one file, or
        // a route that uses only one of them adds a request to every page.
        split.cacheGroups.sensoryDose = {
          test: /[\\/]src[\\/]lib[\\/](?:visual-dose|sensory-load-governor|shared-audio-player)\.ts$/,
          name: "sensory-dose",
          chunks: "all",
          minChunks: 2,
          enforce: true,
          priority: 5,
          reuseExistingChunk: true,
        };
        split.cacheGroups.sharedFeatures = {
          minChunks: 2,
          minSize: 4800,
          priority: -30,
          reuseExistingChunk: true,
          chunks: "all",
          // Filter whole modules. Filtering their chunks would leave duplicate
          // copies in the shell and sleep entries.
          test(module: { resource?: string }, { chunkGraph }: {
            chunkGraph: { getModuleChunksIterable(item: object): Iterable<{ name?: string }> };
          }) {
            if (!/[\\/]src[\\/](lib|components)[\\/]/.test(module.resource ?? "")) return false;
            for (const chunk of chunkGraph.getModuleChunksIterable(module)) {
              if (chunk.name?.startsWith("app/sleep") || chunk.name === "app/layout") return false;
            }
            return true;
          },
        };
      }
      split.minSize = Math.min(split.minSize, 18000);
    }
    // Next encodes absolute source paths in the client entry loader. Hashing those
    // requests changes chunk names when the same tree is built in another directory.
    if (!isServer && releaseTree() !== undefined) {
      configuration.optimization.moduleIds = "natural";
    }
    return configuration;
  },
};

export default nextConfig;
