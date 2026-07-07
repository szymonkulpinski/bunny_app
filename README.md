# Bunny Hunt

A browser game that hunts (virtual) bunnies with a real object-detection model. The camera feed runs through [RF-DETR Nano](https://github.com/roboflow/rf-detr) entirely on your device: the model is downloaded once from the Hugging Face CDN and executed in the browser via WebAssembly. No server, no API keys, nothing leaves your phone.

**Live demo:** https://bunny-hunt.skulp.workers.dev (open on a phone, camera required)

<p align="center">
  <img src="docs/media/start-screen.png" alt="Start screen: pick number of hidden targets, target class and timer" width="270">
  &nbsp;&nbsp;
  <img src="docs/media/frozen-aim.png" alt="Aiming at a detected cup with a frozen frame and speed bonus" width="270">
</p>

## How it plays

Hide everyday objects (cups, books, shoes) around the room, then hunt them with the camera. When the model detects your target, the frame freezes so you can aim, then pull back and release to throw. Faster finds earn a speed bonus.

<p align="center">
  <img src="docs/media/howto.gif" alt="20-second gameplay tutorial" width="270">
</p>

## Tech stack

- [Vite](https://vite.dev) + TypeScript for the app itself
- [transformers.js](https://github.com/huggingface/transformers.js) to run the ONNX model in a Web Worker
- ONNX Runtime Web (WASM backend) as the execution engine
- Cloudflare Workers static assets for hosting

## Quick start

```bash
make install   # npm install + copies the ONNX runtime WASM into app/public/ort/
make dev       # dev server at http://localhost:5173 (also reachable on your LAN)
```

| Command        | What it does                                  |
|----------------|-----------------------------------------------|
| `make build`   | Typecheck + production build                  |
| `make preview` | Serve the production build locally            |
| `make test`    | Run the vitest suite                          |
| `make deploy`  | Build + deploy to Cloudflare Workers          |

## Testing on a phone

Browsers only allow camera access over HTTPS, so plain LAN access to the dev server is not enough. Any HTTPS tunnel works; this repo has a Makefile target for [Tailscale](https://tailscale.com):

```bash
make phone TS_URL=https://<your-machine>.<your-tailnet>.ts.net/
```

This exposes port 5173 via `tailscale serve` and starts the dev server. Open the URL in Safari on a phone connected to the same tailnet. Ctrl-C stops both; `make phone-stop` cleans up the proxy if it was killed uncleanly. `app/vite.config.ts` already allows `.ts.net` hosts.

## Repo layout

- `app/` — the web app (source in `app/src/`, tests alongside as `*.test.ts`)
- `docs/` — deployment notes, specs, legal disclaimer

## Device support

On iOS Safari the model runs on the WASM backend at roughly 1 FPS (iPhone 15, fp32). WebGPU would be faster but currently crashes Safari due to a GPU-process memory leak ([WebKit bug 304810](https://bugs.webkit.org/show_bug.cgi?id=304810)); as a related workaround, the non-asyncify ONNX runtime build is served from `app/public/ort/` instead of the default bundle. The game is designed around the low frame rate (aim, freeze, throw) rather than fighting it.

## Credits and licenses

This project is licensed under [Apache-2.0](LICENSE).

- **RF-DETR Nano** by [Roboflow](https://github.com/roboflow/rf-detr) — Apache-2.0. Weights are fetched at runtime from [`onnx-community/rfdetr_nano-ONNX`](https://huggingface.co/onnx-community/rfdetr_nano-ONNX); they are not part of this repo.
- **transformers.js** by Hugging Face — Apache-2.0.
- **ONNX Runtime Web** by Microsoft — MIT. The deployed site redistributes its WASM binary (`ort-wasm-simd-threaded.wasm`).
