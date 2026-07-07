import type { Detection, WorkerRequest, WorkerResponse } from './types';

export interface DetectResult {
  detections: Detection[];
  ms: number;
}

type Pending = { resolve: (r: DetectResult) => void; reject: (e: Error) => void };

const DETECT_TIMEOUT_MS = 20000;

let onProgress: (pct: number) => void = () => {};
export function setProgressHandler(fn: (pct: number) => void) {
  onProgress = fn;
}

let worker: Worker | null = null;
const pending = new Map<number, Pending>();
let nextId = 0;

export function initDetector(modelId?: string, dtype?: string): Promise<void> {
  return new Promise((resolveReady, rejectReady) => {
    const w = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
    worker = w;
    w.onerror = (e) => {
      const err = new Error(`worker crashed: ${e.message || 'unknown'}`);
      rejectReady(err);
      for (const p of pending.values()) p.reject(err);
      pending.clear();
    };
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      switch (msg.type) {
        case 'progress':
          onProgress(msg.pct);
          break;
        case 'ready':
          resolveReady();
          break;
        case 'init-error':
          rejectReady(new Error(msg.message));
          break;
        case 'result':
          pending.get(msg.id)?.resolve({ detections: msg.detections, ms: msg.ms });
          pending.delete(msg.id);
          break;
        case 'detect-error':
          pending.get(msg.id)?.reject(new Error(msg.message));
          pending.delete(msg.id);
          break;
      }
    };
    const msg: WorkerRequest = { type: 'init', modelId, dtype };
    w.postMessage(msg);
  });
}

export function detect(bitmap: ImageBitmap, threshold: number): Promise<DetectResult> {
  const id = nextId++;
  return new Promise<DetectResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`inference timed out after ${DETECT_TIMEOUT_MS / 1000}s`));
    }, DETECT_TIMEOUT_MS);
    pending.set(id, {
      resolve: (r) => {
        clearTimeout(timer);
        resolve(r);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    const msg: WorkerRequest = { type: 'detect', id, bitmap, threshold };
    worker!.postMessage(msg, [bitmap]);
  });
}
