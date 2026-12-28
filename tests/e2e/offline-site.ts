// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — A small export of several builds behind the real export server, for the tests of the offline copy

import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSync } from "esbuild";

/** Build files that stay the same in every build: more than three groups of the worker. */
export const SHARED_FILES = Array.from({ length: 20 }, (_, index) => `/_next/static/chunks/shared-${String(index).padStart(2, "0")}.js`);
/** Pages of every build. */
export const PAGES = ["/", "/about", "/session"];

/** What a build of the small site holds. */
export interface Build {
  /** The version that its pages, their script and their route data show. */
  version: string;
  /** True for the service worker of release 0.4.1, which stored all files at once and wrote no digests down. */
  former?: boolean;
}

/** The build and server scripts are ES modules, which a test file of Playwright can only import at run time. */
const scripts = async () => ({
  ...(await import("../../scripts/finalize-service-worker.mjs")),
  ...(await import("../../scripts/static-export-server.mjs")),
});

/** Write one build as Next exports it: pages, route data, build files and the finalised worker. */
async function writeBuild(root: string, { version, former }: Build): Promise<void> {
  const { collectPrecacheAssets, finalizeServiceWorker } = await scripts();
  const chunks = join(root, "_next", "static", "chunks");
  mkdirSync(chunks, { recursive: true });
  for (const name of ["offline.html", "icon-fluctara.svg", "ui-init.js", "sw.js"]) cpSync(join("public", name), join(root, name));
  // The page's real side of the copy, compiled as it is.
  buildSync({
    stdin: { contents: 'import { keepOfflineCopy } from "./src/lib/offline-copy"; keepOfflineCopy();', resolveDir: process.cwd() },
    bundle: true, minify: true, outfile: join(chunks, "page.js"),
  });
  writeFileSync(join(chunks, `words-${version}.js`), `document.querySelector("main").textContent = "script ${version}";`);
  for (const name of SHARED_FILES) writeFileSync(join(root, name), `// ${name}`);
  // Its address does not change with its content, and a browser may keep it for an hour.
  writeFileSync(join(root, "icon-192.png"), `icon ${version}`);
  for (const page of PAGES) {
    const file = page === "/" ? "index" : page.slice(1);
    writeFileSync(join(root, `${file}.txt`), `route data ${version}`);
    writeFileSync(join(root, `${file}.html`), `<!doctype html><html lang="en"><head><title>${file}</title><script src="/ui-init.js"></script></head>
<body data-build="${version}"><main></main><script src="/_next/static/chunks/words-${version}.js"></script>
<script src="/_next/static/chunks/page.js"></script><img src="/icon-192.png" alt=""></body></html>`);
  }
  if (!former) {
    finalizeServiceWorker(root);
    return;
  }
  writeFileSync(join(root, "sw.js"), readFileSync("tests/e2e/service-worker-0.4.1.js", "utf8")
    .replace("fluctara-shell-build-placeholder", `fluctara-shell-${version}`)
    .replace('const PRECACHE_ASSETS = ["/offline.html"];', `const PRECACHE_ASSETS = ${JSON.stringify(collectPrecacheAssets(root))};`));
}

/** A running site whose build, answers and connection a test controls. */
export class OfflineSite {
  /** Every request in the order of its arrival, without the ones that `forget` dropped. */
  requests: string[] = [];
  /** Paths that answer 503. */
  broken = new Set<string>();
  /** Address of the site. */
  origin = "";

  private readonly folder = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "offline-site-"));
  private readonly held = new Map<string, Promise<void>>();
  private readonly roots = new Map<string, string>();
  private files!: Server;
  private server!: Server;

  /** Write the builds and serve the first of them. */
  async start(...builds: Build[]): Promise<void> {
    for (const build of builds) {
      const root = join(this.folder, build.version);
      await writeBuild(root, build);
      this.roots.set(build.version, root);
    }
    await this.deploy(builds[0].version);
    await this.connect(0);
  }

  /** Serve another build from now on; the build files of the former one stay, as a deployment keeps them. */
  async deploy(version: string, worker = version): Promise<void> {
    const { createStaticServer } = await scripts();
    const root = join(this.folder, `live-${version}-${worker}`);
    for (const former of this.roots.values()) cpSync(join(former, "_next"), join(root, "_next"), { recursive: true });
    cpSync(this.roots.get(version)!, root, { recursive: true });
    cpSync(join(this.roots.get(worker)!, "sw.js"), join(root, "sw.js"));
    this.files = createStaticServer({ root });
  }

  /** Answer nothing for this path until the returned function is called. */
  hold(path: string): () => void {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.held.set(path, promise);
    return () => {
      this.held.delete(path);
      resolve();
    };
  }

  /** Drop the list of requests. */
  forget(): void {
    this.requests = [];
  }

  /** Close the port and every connection: nobody reaches the site any more. */
  async disconnect(): Promise<void> {
    const closed = new Promise((resolve) => this.server.close(resolve));
    this.server.closeAllConnections();
    await closed;
  }

  /** Open the port, again on the same address after `disconnect`. */
  async connect(port = Number(new URL(this.origin).port)): Promise<void> {
    this.server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      // Browsers ask for this one by themselves, at any moment.
      if (path !== "/favicon.ico") this.requests.push(path);
      void Promise.resolve(this.held.get(path)).then(() => {
        if (this.broken.has(path)) response.writeHead(503).end();
        else this.files.emit("request", request, response);
      });
    });
    await new Promise<void>((resolve) => this.server.listen(port, "127.0.0.1", resolve));
    this.origin = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** Stop the site and remove its files. */
  async end(): Promise<void> {
    if (this.server.listening) await this.disconnect();
    rmSync(this.folder, { recursive: true, force: true });
  }
}
