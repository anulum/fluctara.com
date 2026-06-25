# Fluctara Product Frontend

This Next.js app is the current Fluctara product frontend source of truth.

- Build new product UI work here.
- Use `../FLUCTARA.COM` only as the legacy SvelteKit reference surface.
- The app currently has no git remote; commits stay local until a remote is explicitly configured.
- The live preview target is `https://fluctara.46.62.242.10.nip.io`.

## Getting Started

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Set `NEXT_PUBLIC_API_BASE` when targeting a non-local backend:

```bash
NEXT_PUBLIC_API_BASE=http://localhost:8000 npm run dev
```

## Verification

```bash
npm run lint
npm run test
npm run test:cov
npm run build
```

## Usage

Use `src/lib/api.ts` for backend calls. Use the existing page test pattern for every new product screen. Do not fabricate data to close parity gaps; render honest empty or unavailable states when the backend does not expose a real engine yet.

## Deployment

The preview deploy is a static export served from Hetzner:

```bash
NEXT_PUBLIC_API_BASE=https://fluctara.46.62.242.10.nip.io npm run build
rsync -az --delete out/ -e "ssh -i ~/.ssh/id_ed25519_hetzner" root@46.62.242.10:/opt/fluctara-next/
```
