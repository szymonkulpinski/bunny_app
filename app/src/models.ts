// Detection models are loaded by transformers.js. By default they come from the
// Hugging Face CDN (its default host), which serves them with permissive CORS so
// the download survives the page's COEP `require-corp` isolation.
//
// Self-hosting (e.g. a Cloudflare R2 public bucket) is supported but dormant: set
// a model's optional `host` and the worker points transformers.js there instead
// of HF (see detector.worker.ts). We stay on HF for now because enabling R2 needs
// a payment method on Cloudflare; the model runs sandboxed in WASM so the
// third-party-host risk is low. To flip to R2 later: give the entry a `host`, add
// that host to the CSP `connect-src` in public/_headers, and provision the bucket
// (see docs/deployment.md).
//
// This registry also means a second model is just one more entry (and a future
// in-app picker has something to enumerate).

export type Dtype = 'fp16' | 'fp32' | 'q8';

export interface ModelInfo {
  /** transformers.js model id. With no `host`, this is the HF repo id. */
  id: string;
  /** Human label for the (future) model picker. */
  label: string;
  /** ONNX precision to load; selects the onnx file (fp32 → onnx/model.onnx). */
  dtype: Dtype;
  /**
   * Square input side the model's image processor resizes to (its
   * preprocessor_config `size`). We pre-resize the camera frame to this on the
   * main thread so the worker's getImageData readback is small and the
   * processor's own resize is a no-op. RF-DETR Nano squashes to 384×384.
   */
  inputSize: number;
  /**
   * Optional self-host base URL (e.g. an R2 public URL). When set, the worker
   * fetches from `<host>/<id>/...` instead of the HF CDN. Omit to use HF.
   */
  host?: string;
}

export const MODELS: readonly ModelInfo[] = [
  {
    id: 'onnx-community/rfdetr_nano-ONNX',
    label: 'RF-DETR Nano',
    // fp32 is the validated baseline: fp16/q4f16 exports give zero detections,
    // and on the phone fp32 WASM measured slightly faster than q8.
    dtype: 'fp32',
    inputSize: 384,
  },
  // Future R2-hosted model (dormant example):
  // {
  //   id: 'rfdetr_nano',
  //   label: 'RF-DETR Nano (R2)',
  //   dtype: 'fp32',
  //   host: 'https://pub-<hash>.r2.dev', // → fetches https://pub-<hash>.r2.dev/rfdetr_nano/...
  // },
];

export const DEFAULT_MODEL_ID = MODELS[0].id;

export function findModel(id: string): ModelInfo {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}
