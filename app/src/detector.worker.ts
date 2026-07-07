import { pipeline, RawImage, env, type ObjectDetectionPipeline } from '@huggingface/transformers';
import type { Detection, WorkerRequest, WorkerResponse } from './types';
import { DEFAULT_MODEL_ID, findModel } from './models';

// copied from node_modules/onnxruntime-web/dist (see scripts/copy-ort.sh)
const plainWasmUrl = '/ort/ort-wasm-simd-threaded.wasm';
const plainMjsUrl = new URL('/ort/ort-wasm-simd-threaded.mjs', self.location.origin).href;

let detector: ObjectDetectionPipeline | null = null;

function post(msg: WorkerResponse) {
  self.postMessage(msg);
}

async function init(modelId?: string, dtype?: string) {
  // WebKit bug 304810: the asyncify WASM build leaks memory per inference on
  // iOS/macOS Safari 26.2+ until the tab crashes. The plain (non-asyncify,
  // non-JSEP) build avoids it and suffices for CPU-only inference.
  (env.backends.onnx as any).wasm.wasmPaths = { wasm: plainWasmUrl, mjs: plainMjsUrl };

  env.allowLocalModels = false;

  const model = findModel(modelId ?? DEFAULT_MODEL_ID);

  // Default: load from the HF CDN (transformers.js defaults). If a model declares
  // a self-host `host` (e.g. R2), point there instead — remotePathTemplate drops
  // HF's `{model}/resolve/{revision}/` so paths are just `<host>/<id>/...`.
  if (model.host) {
    env.remoteHost = model.host;
    env.remotePathTemplate = '{model}/';
  }

  try {
    detector = await pipeline('object-detection', model.id, {
      device: 'wasm',
      // dtype defaults to the model's registered precision (fp32 for RF-DETR
      // Nano); ?dtype= can override it for experiments.
      dtype: (dtype ?? model.dtype) as 'fp16' | 'fp32' | 'q8',
      progress_callback: (p: any) => {
        if (p.status === 'progress' && typeof p.progress === 'number' && p.file?.endsWith('.onnx')) {
          post({ type: 'progress', pct: p.progress });
        }
      },
    });
    post({ type: 'ready' });
  } catch (e) {
    post({ type: 'init-error', message: String(e) });
  }
}

async function detect(id: number, bitmap: ImageBitmap, threshold: number) {
  if (!detector) {
    post({ type: 'detect-error', id, message: 'detector not initialized' });
    return;
  }
  try {
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const imageData = ctx.getImageData(0, 0, width, height);
    const image = new RawImage(imageData.data, width, height, 4);

    const t0 = performance.now();
    const output = (await detector(image, { threshold, percentage: true })) as Array<{
      label: string;
      score: number;
      box: { xmin: number; ymin: number; xmax: number; ymax: number };
    }>;
    const ms = performance.now() - t0;

    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const detections: Detection[] = output.map((d) => ({
      label: d.label,
      score: d.score,
      box: {
        xmin: clamp(d.box.xmin),
        ymin: clamp(d.box.ymin),
        xmax: clamp(d.box.xmax),
        ymax: clamp(d.box.ymax),
      },
    }));
    post({ type: 'result', id, detections, ms });
  } catch (e) {
    post({ type: 'detect-error', id, message: String(e) });
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'init') void init(msg.modelId, msg.dtype);
  else if (msg.type === 'detect') void detect(msg.id, msg.bitmap, msg.threshold);
};
