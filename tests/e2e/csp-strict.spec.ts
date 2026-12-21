// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Strict hashed CSP & Trusted Types browser smoke, injection proof, and negative control.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, expect, test } from "@playwright/test";
import { CSP_PARSER_CORPUS } from "../csp-parser-corpus.mjs";

test("shared script corpus agrees with Chromium execution", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  for (const { name, html, bodies } of CSP_PARSER_CORPUS) {
    pageErrors.length = 0;
    await page.setContent(
      '<script>globalThis.cspCalls = []; globalThis.run = () => cspCalls.push("run"); ' +
        'globalThis.ignored = () => cspCalls.push("ignored");</script>' + html,
      { waitUntil: "load" },
    );
    const calls = await page.evaluate(() => (window as typeof window & { cspCalls: string[] }).cspCalls);
    expect(pageErrors, name).toEqual([]);
    expect(calls, name).toEqual(bodies.filter((body) => body === "run()").map(() => "run"));
  }
});

/** The samples of the inline scripts a policy refused, in document order, read once the final sentinel has been refused. */
async function refusedInlineSamples(context: BrowserContext, policy: string, html: string): Promise<string[]> {
  // A fresh page: a document keeps every policy it has met, even across `setContent`.
  const page = await context.newPage();
  await page.setContent(
    `<meta http-equiv="Content-Security-Policy" content="${policy} 'report-sample'">` +
      '<script nonce="corpus">globalThis.cspRefused = []; globalThis.run = () => {}; globalThis.ignored = () => {}; ' +
      'document.addEventListener("securitypolicyviolation", (event) => { if (event.blockedURI === "inline") cspRefused.push(event.sample); });</script>' +
      html +
      // Violations are reported in document order, so once the sentinel's arrives every earlier one has.
      "<script>sentinel()</script>",
    { waitUntil: "load" },
  );
  await expect
    .poll(() => page.evaluate(() => (window as typeof window & { cspRefused: string[] }).cspRefused.at(-1)))
    .toBe("sentinel()");
  const refused = await page.evaluate(() => (window as typeof window & { cspRefused: string[] }).cspRefused);
  await page.close();
  return refused.slice(0, -1);
}

test("shared script corpus lists exactly the inline scripts Chromium checks against script-src", async ({ context }) => {
  // Two fresh pages per corpus entry (100 page loads for 50 entries) take 12-16 s on a hosted
  // runner and have reached 30 s on a slow one, so the default timeout is too tight for the loop.
  test.setTimeout(120_000);
  for (const { name, html, bodies } of CSP_PARSER_CORPUS) {
    // With neither hash nor nonce for them, Chromium refuses and reports every inline script it checks,
    // sampling the first 40 characters of its trimmed text.
    expect.soft(await refusedInlineSamples(context, "script-src 'nonce-corpus'", html), name).toEqual(
      bodies.map((body) => body.trim().slice(0, 40)),
    );
    // With the SHA-256 hash of each body, as the parsers list them, it admits every one.
    const hashes = [...new Set(bodies.map((body) => `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`))].join(" ");
    expect.soft(await refusedInlineSamples(context, `script-src 'nonce-corpus' ${hashes}`, html), `${name} (hashed)`).toEqual([]);
  }
});

const manifest = JSON.parse(readFileSync(join("out", ".csp-manifest.json"), "utf8")) as {
  basePolicy: string;
  routes: Record<string, { paths: string[]; hashes: string[]; header: string }>;
};

const ALL_EXPORTED_ROUTES = Object.entries(manifest.routes)
  .map(([file, entry]) => {
    const html = readFileSync(join("out", file), "utf8");
    return {
      file,
      path: entry.paths[0],
      hashes: entry.hashes,
      runsScripts: /<script\b/i.test(html),
      loadsPolicy: html.includes('<script src="/ui-init.js"></script>'),
    };
  })
  .sort((a, b) => a.path.localeCompare(b.path));

/**
 * The anonymous card verifier renders without the account providers (see `Providers.tsx`), and the
 * account providers are what register the service worker, so this route registers none by design.
 */
const ANONYMOUS_VERIFIER_PREFIX = "/verify/card";

/**
 * The atlas pages are standalone documents copied from the public site. They load the policy
 * before their own scripts but never hydrate the application, so they register no service worker.
 */
const STATIC_ATLAS_PREFIX = "/human-holonomic-atlas/";

/** Routes that run scripts without the hydrated application and therefore its service worker. */
const NO_SERVICE_WORKER_PREFIXES = [ANONYMOUS_VERIFIER_PREFIX, STATIC_ATLAS_PREFIX];

/** Page globals the init script records for each document, and the Trusted Types factory it reads. */
type ProbeWindow = Window & {
  __fluctaraCspViolations?: { directive: string; blocked: string; sample: string }[];
  __fluctaraServiceWorker?: string[];
  trustedTypes?: { defaultPolicy?: { name: string } | null };
};

test("every exported static page loads under strict hashed CSP and Trusted Types with zero violations", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const violations: { route: string; directive: string; blocked: string; sample: string }[] = [];
  const pageErrors: { route: string; message: string }[] = [];
  let currentRoute = "";

  await page.addInitScript(() => {
    const win = window as ProbeWindow;
    win.__fluctaraCspViolations = [];
    win.__fluctaraServiceWorker = [];
    window.addEventListener("securitypolicyviolation", (event) => {
      win.__fluctaraCspViolations?.push({
        directive: event.effectiveDirective || event.violatedDirective,
        blocked: event.blockedURI,
        sample: event.sample,
      });
    });
    // The application registers "/sw.js" as a plain string, which a Trusted Types sink accepts only
    // through the default policy that ui-init.js registers. Record how each registration ends.
    if ("serviceWorker" in navigator) {
      const container = navigator.serviceWorker;
      const register = container.register.bind(container);
      const record = (outcome: string) => win.__fluctaraServiceWorker?.push(outcome);
      const refusal = (error: unknown) => `refused:${error instanceof Error ? error.message : String(error)}`;
      container.register = (scriptURL, options) => {
        try {
          const pending = register(scriptURL, options);
          pending.then(
            () => record("registered"),
            (error: unknown) => record(refusal(error)),
          );
          return pending;
        } catch (error) {
          record(refusal(error));
          throw error;
        }
      };
    }
  });

  page.on("pageerror", (error) => {
    pageErrors.push({ route: currentRoute, message: String(error) });
  });

  // Stub backend API calls cleanly so authenticated shells settle without external network noise.
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
  );

  expect(ALL_EXPORTED_ROUTES.length).toBeGreaterThanOrEqual(59);
  // Every application page loads the policy; only a script-free static page such as offline.html may not.
  expect(ALL_EXPORTED_ROUTES.filter((route) => route.loadsPolicy).length).toBeGreaterThanOrEqual(59);

  for (const { path, hashes, runsScripts, loadsPolicy } of ALL_EXPORTED_ROUTES) {
    currentRoute = path;
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response, `response for ${path}`).not.toBeNull();
    const csp = response!.headers()["content-security-policy"] ?? "";
    const scriptSrc =
      csp
        .split(";")
        .map((directive) => directive.trim())
        .find((directive) => directive.startsWith("script-src ")) ?? "";
    expect(scriptSrc, `${path} must never allow unsafe-inline in script-src`).not.toContain(
      "'unsafe-inline'",
    );
    expect(csp, `${path} must never allow unsafe-eval`).not.toContain("'unsafe-eval'");
    expect(csp, `${path} must enforce Trusted Types`).toContain("require-trusted-types-for 'script'");
    for (const hash of hashes) {
      expect(scriptSrc, `${path} missing inline script hash`).toContain(hash);
    }
    if (!loadsPolicy) {
      expect(runsScripts, `${path} runs scripts without loading the Trusted Types policy`).toBe(false);
    } else if (!NO_SERVICE_WORKER_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      // Wait until the hydrated application has registered its service worker, so that violations
      // from code running after hydration are counted too.
      await page.waitForFunction(
        () => ((window as ProbeWindow).__fluctaraServiceWorker ?? []).length > 0,
        undefined,
        { timeout: 30_000 },
      );
    } else {
      // The verifier and the atlas pages have no service worker to wait for; let their scripts settle.
      await page.waitForLoadState("networkidle");
    }
    const probe = await page.evaluate(() => {
      const win = window as ProbeWindow;
      return {
        violations: win.__fluctaraCspViolations ?? [],
        serviceWorker: win.__fluctaraServiceWorker ?? [],
        defaultPolicy: win.trustedTypes?.defaultPolicy?.name ?? null,
      };
    });
    if (loadsPolicy) {
      expect(probe.defaultPolicy, `${path} must register the default Trusted Types policy`).toBe("default");
      expect(
        probe.serviceWorker.filter((outcome) => outcome !== "registered"),
        `${path} service-worker registration must pass the default policy`,
      ).toEqual([]);
    }
    for (const item of probe.violations) {
      violations.push({ route: path, ...item });
    }
  }

  expect(violations).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("strict hashed CSP blocks an injected inline script and Trusted Types blocks DOM XSS sinks", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const win = window as typeof window & {
      __cspBlockedDirectives?: string[];
    };
    win.__cspBlockedDirectives = [];
    window.addEventListener("securitypolicyviolation", (event) => {
      win.__cspBlockedDirectives?.push(event.effectiveDirective || event.violatedDirective);
    });
  });

  await page.route("**/login", async (route) => {
    const upstream = await route.fetch();
    const html = await upstream.text();
    const injected = html.replace(
      "</body>",
      '<script>window.__csp_injected = "executed";</script></body>',
    );
    await route.fulfill({
      status: upstream.status(),
      headers: upstream.headers(),
      body: injected,
    });
  });

  await page.goto("/login", { waitUntil: "load" });

  const result = await page.evaluate(() => {
    const win = window as typeof window & {
      __csp_injected?: string;
      __cspBlockedDirectives?: string[];
    };
    // Each outcome carries the error message, so a refusal by the default policy (its own message) is
    // told apart from the browser's generic refusal when no policy exists at all.
    const outcome = (action: () => string) => {
      try {
        return action();
      } catch (error) {
        return error instanceof Error ? `blocked:${error.name}:${error.message}` : "blocked";
      }
    };
    const scriptUrl = (url: string) =>
      outcome(() => {
        const script = document.createElement("script");
        script.src = url;
        return `allowed:${new URL(script.src).pathname}`;
      });
    return {
      injected: win.__csp_injected ?? null,
      blockedDirectives: win.__cspBlockedDirectives ?? [],
      defaultPolicy: (window as ProbeWindow).trustedTypes?.defaultPolicy?.name ?? null,
      innerHtmlResult: outcome(() => {
        const box = document.createElement("div");
        box.innerHTML = "<img src=x onerror=alert(1)>";
        return "allowed";
      }),
      scriptTextResult: outcome(() => {
        const script = document.createElement("script");
        script.textContent = "window.__csp_injected = 'dynamic'";
        document.body.appendChild(script);
        return "allowed";
      }),
      crossOriginScriptResult: scriptUrl("https://evil.example/payload.js"),
      unlistedScriptResult: scriptUrl("/payload.js"),
      shippedScriptResult: scriptUrl("/ui-init.js"),
      chunkScriptResult: scriptUrl("/_next/static/chunks/app/page-0123abcd.js"),
    };
  });

  expect(result.injected).toBeNull();
  expect(result.blockedDirectives.some((d) => d.startsWith("script-src"))).toBe(true);
  expect(result.defaultPolicy).toBe("default");
  expect(result.innerHtmlResult).toBe("blocked:TypeError:Dynamic HTML injection blocked");
  expect(result.scriptTextResult).toBe("blocked:TypeError:Dynamic script execution blocked");
  expect(result.crossOriginScriptResult).toBe("blocked:TypeError:Cross-origin script URL blocked");
  expect(result.unlistedScriptResult).toBe("blocked:TypeError:Unlisted script URL blocked");
  expect(result.shippedScriptResult).toBe("allowed:/ui-init.js");
  expect(result.chunkScriptResult).toBe("allowed:/_next/static/chunks/app/page-0123abcd.js");
});

test("negative control: legacy script-src unsafe-inline header allows the same injected script to execute", async ({
  page,
}) => {
  const legacyCsp = manifest.basePolicy
    .replace("script-src 'self' 'wasm-unsafe-eval'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'")
    .replace("trusted-types default nextjs#bundler; ", "")
    .replace("require-trusted-types-for 'script'; ", "");

  await page.route("**/login", async (route) => {
    const upstream = await route.fetch();
    const html = await upstream.text();
    const injected = html.replace(
      "</body>",
      '<script>window.__csp_injected = "executed";</script></body>',
    );
    await route.fulfill({
      status: upstream.status(),
      headers: { ...upstream.headers(), "content-security-policy": legacyCsp },
      body: injected,
    });
  });

  await page.goto("/login", { waitUntil: "load" });
  const injected = await page.evaluate(
    () => (window as typeof window & { __csp_injected?: string }).__csp_injected ?? null,
  );
  expect(injected).toBe("executed");
});
