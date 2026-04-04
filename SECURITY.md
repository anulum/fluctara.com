# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 0.1.x   | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security vulnerability in Fluctara.com, please report it
responsibly:

1. **GitHub Security Advisories** (preferred): [Report a vulnerability](https://github.com/anulum/fluctara.com/security/advisories/new)
2. **Email:** protoscience@anulum.li — Subject: `[SECURITY] Fluctara.com — <brief description>`
3. **Do not** open a public GitHub issue for security vulnerabilities.

We will acknowledge receipt within 48 hours and aim to provide a fix within
7 days for critical issues.

## Scope

Fluctara.com is a SvelteKit frontend consuming the Fluctara API. Security
concerns are primarily:

- XSS via user-generated content or API responses
- JWT token handling (localStorage storage, Bearer auth)
- WebSocket message validation
- CORS and CSP header configuration
- Third-party dependency vulnerabilities (npm audit)

## Hardening Measures in Place

- TypeScript strict mode (compile-time type safety)
- SvelteKit built-in XSS protection (template escaping)
- Auth guard on all `/app/*` routes
- WebSocket auto-reconnect with exponential backoff

## Known Limitations

- JWT stored in localStorage (susceptible to XSS; consider httpOnly cookies)
- No Content Security Policy headers configured yet
- No third-party security audit
