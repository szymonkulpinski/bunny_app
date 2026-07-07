# Deployment Glossary — the technologies and terms, explained from zero

Companion to `deployment.md`. No frontend background assumed.

## The big picture

Bunny Hunt is a **static site**: after building, it's just a folder of files
(HTML, JavaScript, images, a WASM binary). A host's only job is to hand those
files to any browser that asks. There is no server-side code — once the files
arrive, *everything* (camera, AI detection, the game) runs inside the phone's
browser. That's why hosting can be free: serving files is the cheapest thing
on the internet.

```
your laptop                    Cloudflare's CDN                 player's phone
─────────────                  ────────────────                 ──────────────
git push  ──► build (Vite) ──► dist/ files stored ──► HTTPS ──► browser runs
                               on edge servers                  the whole game
                               worldwide                        locally
```

## Build tooling

**Vite** — the build tool (like a compiler + dev server for web apps). Two jobs:
1. `npm run dev`: serves the app locally with instant reload while you code.
2. `npm run build`: turns the TypeScript source into optimized plain JavaScript
   and copies everything into `dist/` — the deployable folder.

**`dist/`** — "distribution". The build output folder. This — not the source
code — is what gets uploaded to the host.

**`public/`** — files Vite copies into `dist/` unchanged (no compilation).
Our ONNX Runtime WASM files and the `_headers` file live here.

**TypeScript** — JavaScript plus type checking. Browsers can't run it directly;
Vite compiles it to JavaScript at build time.

## Hosting & delivery

**Static hosting** — a service that stores your files and serves them over
HTTP. No code runs on the server; it's a glorified file cabinet with a fast
delivery network attached.

**CDN (Content Delivery Network)** — many copies of your files on servers
around the world ("edge servers"), so a phone in Warsaw downloads from Warsaw,
not from Texas. Cloudflare is fundamentally a CDN company.

**Cloudflare Workers** — Cloudflare's platform for running code on their edge
servers. We use none of the code-running part — only its **Static Assets**
feature, which is their modern static hosting (replacing the older product,
Cloudflare Pages).

**wrangler** — Cloudflare's command-line tool. `wrangler deploy` uploads
`dist/` to their network. Configured by `wrangler.jsonc`.

**`_headers` file** — a plain-text file that tells the host: "when you serve
these files, attach these HTTP response headers." Our way of switching on
COOP/COEP (below) without running any server code.

**Bandwidth / egress** — the data a host sends out to visitors, the thing
hosts usually meter and bill. Each new device loading Bunny Hunt downloads
~36 MB of app + ~108 MB of model. Cloudflare doesn't meter static assets at
all (that's the headline reason we chose it); AWS S3 charges ~$0.09/GB, which
is why we'd use Cloudflare R2 (free egress) for the future custom model.

## Security & browser policy terms

**HTTPS** — encrypted HTTP. Browsers refuse to expose powerful APIs (like the
camera) on unencrypted pages, so HTTPS is a hard requirement, not a
nice-to-have. Hosts provide it automatically.

**Origin** — the scheme + domain + port of a page, e.g.
`https://bunny-hunt.workers.dev`. Browsers treat each origin as a security
boundary; "cross-origin" means "from a different site" (e.g. our page fetching
the model from `huggingface.co`).

**CORS (Cross-Origin Resource Sharing)** — the opt-in mechanism that lets a
page read data fetched from another origin. The other server must reply with a
header like `Access-Control-Allow-Origin: *` ("anyone may read this"). The
Hugging Face CDN does, which is why we can pull the model from there.

**COOP / COEP (the two headers in `_headers`)** —
- `Cross-Origin-Opener-Policy: same-origin` — isolates our page from windows
  of other origins.
- `Cross-Origin-Embedder-Policy: require-corp` — promises the browser that
  every cross-origin resource on the page is explicitly CORS/CORP-approved.

Together they make the page **cross-origin isolated** (check:
`crossOriginIsolated === true` in the dev console). Browsers demand this
before enabling SharedArrayBuffer, because of CPU side-channel attacks
(Spectre, 2018): shared memory + precise timers can let malicious embedded
content read memory it shouldn't, so browsers only allow it on pages that have
locked out un-vetted cross-origin content.

**SharedArrayBuffer** — a block of memory that several browser threads can
read and write simultaneously. Required for *multi-threaded* WASM. No
cross-origin isolation → no SharedArrayBuffer → WASM falls back to a single
thread → detection gets slower than our already-marginal ~1 FPS. This is why
COOP/COEP is a hard requirement for us.

## The AI-in-browser stack

**WASM (WebAssembly)** — a portable binary format browsers can execute at
near-native speed. Lets code written in C++/Rust (like an ML runtime) run in
a web page. Our detection math runs in WASM because WebGPU failed on the
target devices.

**ONNX / ONNX Runtime** — ONNX is a standard file format for trained ML
models (~108 MB of learned numbers, in our case). ONNX Runtime is the engine
that executes them; `ort-wasm-simd-threaded.wasm` is its browser build —
*simd* (one CPU instruction processes several numbers at once) and *threaded*
(multiple cores, needs SharedArrayBuffer) are the two speed tricks in the name.

**transformers.js** — the Hugging Face JavaScript library that wraps ONNX
Runtime: downloads the model, caches it in the browser, runs inference. By
default it fetches models from the Hugging Face CDN; one config line
(`env.remoteHost`) points it elsewhere (e.g. R2) later.

**WebGPU** — the newer, faster browser API that runs ML on the graphics chip.
Tested and rejected for this project (broken on iPhone 15 Safari / Mac), which
is why everything above is about making the WASM path fast instead.

**Web Worker** — a background thread in JavaScript (unrelated to *Cloudflare*
Workers — unfortunate name clash). Detection runs in one
(`detector.worker.ts`) so the UI doesn't freeze during the ~1 s inference.

## Browser storage

**IndexedDB** — a small database built into the browser, stored on the device.
Trophy photos live there: they survive page reloads, never leave the phone,
and cost us nothing to host.

**Service Worker / PWA (planned, not yet built)** — a service worker is a
script the browser keeps even when the page is closed; it can intercept
network requests and serve cached files, making the app work fully offline. A
PWA (Progressive Web App) adds a manifest so the app installs to the home
screen like a native app. Future step so a hunt works with zero connectivity
after first load.

## Cloud storage (future)

**S3** — Amazon's file-storage service; "S3-compatible" is the de-facto API
standard for cloud file storage.

**R2** — Cloudflare's S3-compatible storage. Key difference: **zero egress
fees** (downloads are free; S3 charges ~$0.09/GB). Where the future custom
bunny model will live. A "public bucket" = a folder anyone can download
from via a URL.
