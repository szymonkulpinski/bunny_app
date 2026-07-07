# Deployment: Cloudflare Workers with Static Assets

Date: 2026-06-12
Status: decided (supersedes the "Cloudflare Pages / Netlify" recommendation in the game design spec)

## Decision

Deploy Bunny Hunt as an **assets-only Cloudflare Worker** (Workers Static Assets):
the Vite build output (`app/dist/`, ~36 MB) is uploaded to Cloudflare's CDN and
served as plain static files. There is no server code — all detection runs
on-device in the browser.

The detection model (~108 MB fp32 ONNX) is served from the **Hugging Face CDN**
(the transformers.js default), so it never counts against any file-size or
bandwidth limit of our host. Self-hosting on Cloudflare R2 is supported in code
but dormant — we stay on HF for now because enabling R2 needs a card on
Cloudflare. See "Model hosting" below.

## What the host must provide (and how Workers satisfies it)

| Requirement | Why we need it | Workers Static Assets |
|---|---|---|
| HTTPS | `getUserMedia` (camera) only works on secure origins | Automatic on `*.workers.dev` and custom domains |
| COOP/COEP response headers | The threaded WASM build (`ort-wasm-simd-threaded.wasm`) uses SharedArrayBuffer, which browsers only enable on cross-origin-isolated pages | `_headers` file in `app/public/` |
| Serve `public/ort/` from same origin | WebKit-bug workaround: we ship our own non-asyncify ONNX Runtime WASM | Files are static assets; biggest is 12.3 MB, well under the 25 MiB/file limit |
| Model fetch must survive COEP | Under `Cross-Origin-Embedder-Policy: require-corp`, cross-origin downloads need CORS | The HF CDN sends permissive CORS and transformers.js fetches in `cors` mode, which satisfies COEP. Must be re-verified on iPhone 15 Safari after deploy |
| Deploy on git push | Convenience | Workers Builds connects to the GitHub repo; preview URL per commit |

## Why Workers Static Assets and not the alternatives

- **Cloudflare Pages** — would also work (same limits, same `_headers`), but
  Cloudflare is folding Pages into Workers: all new features ship Workers-first
  or Workers-only, the official guidance for new projects (since ~March 2026) is
  to start on Workers, and migration guides already exist. Choosing Pages today
  buys a forced migration later.
- **Vercel (Hobby)** — technically valid (headers via `vercel.json`), but the
  free tier has a 100 GB/month bandwidth cap and the site **pauses** when
  exceeded; also restricted to non-commercial use.
- **Netlify (Free)** — since the Sept 2025 credit-based pricing, the free tier
  is effectively ~15 GB/month of bandwidth (300 credits, 20 credits/GB). Was a
  fine option under the old 100 GB plan; no longer competitive.
- **GitHub Pages** — cannot set response headers at all; COOP/COEP would need
  the `coi-serviceworker` shim. Workable but hacky.

## Cost

**$0, with no usage cliff.**

- Requests to static assets are **free and unlimited** — the Workers Free plan's
  100,000 requests/day limit applies only to Worker *script* invocations, which
  an assets-only deployment never makes.
- No charge for asset storage, no bandwidth metering.
- Only conceivable future cost: a custom domain (~$10/year), optional.

## Configuration sketch

Two small files; the existing detection pipeline and build stay untouched.

`app/wrangler.jsonc`:

```jsonc
{
  "name": "bunny-hunt",
  "compatibility_date": "2026-06-12",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

`app/public/_headers` (copied into `dist/` by the Vite build) sets the
cross-origin-isolation headers plus a CSP and hardening headers:

```
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; connect-src 'self' https://*.r2.dev; worker-src 'self' blob:; object-src 'none'; base-uri 'none'
```

Note: `'wasm-unsafe-eval'` is **required** for ONNX Runtime to instantiate the
WASM model, and `connect-src https://*.r2.dev` must include wherever the model is
hosted (swap for the custom domain if/when we move off r2.dev).

Deploy: `npx wrangler deploy` (or via Workers Builds on git push).

## Model hosting

The model is loaded by transformers.js from the **Hugging Face CDN** (its default
host). HF sends permissive CORS, and transformers.js fetches in `cors` mode, so
the download satisfies COEP `require-corp`. Small files resolve on
`huggingface.co`; the LFS weights 302-redirect to `cas-bridge.xethub.hf.co` — both
must be in the CSP `connect-src` (they are: `huggingface.co`, `*.huggingface.co`,
`*.hf.co`). The model registry lives in `app/src/models.ts`.

**R2 path (retained but dormant).** Self-hosting is supported via the optional
`ModelInfo.host` field: when a model declares a `host`, the worker points
`env.remoteHost` there and uses `env.remotePathTemplate = '{model}/'` so paths are
`<host>/<id>/{config.json, preprocessor_config.json, onnx/model.onnx}`. To flip to
an R2 bucket later:

1. Provision R2 — needs a **payment method** on Cloudflare (free tier won't bill;
   10 GB storage, $0 egress) + `wrangler login`; create the bucket, upload the
   files under `<id>/`, set bucket CORS (GET from our origins), enable the public
   dev URL.
2. Add/point a `MODELS` entry's `host` at the r2.dev base URL.
3. Add the r2.dev host to the CSP `connect-src` in `app/public/_headers`
   (currently HF-only) — **omitting this silently breaks the model download**.
4. r2.dev is dev-grade (rate-limited); for real traffic use a custom domain, which
   also lets you add `Cross-Origin-Resource-Policy: cross-origin` for extra COEP
   safety.

## ⚠️ Post-deploy verification — RISK: a header regression silently breaks detection

These headers are **load-bearing**. If any is missing or wrong the page still
loads but **detection dies** (no error to the user) — so treat this checklist as
**deploy-blocking** and run it on every deploy, on **iPhone 15 Safari** (the
strictest target):

1. Open the `*.workers.dev` URL.
2. `crossOriginIsolated === true` in the console — confirms COOP/COEP applied. If
   false, the threaded WASM loses `SharedArrayBuffer` and inference fails.
3. Network tab: `config.json` / `model.onnx` load from **huggingface.co /
   cas-bridge.xethub.hf.co** with a 200 and CORS headers — confirms the model
   fetch survives COEP.
4. Console shows **no CSP violations** — confirms the CSP isn't blocking the WASM
   (`'wasm-unsafe-eval'`), the worker (`worker-src blob:`), the fonts, or the
   model `connect-src`.
5. Run a full hunt loop; detection at ~1 FPS as validated; a second load is
   served from the browser cache.
