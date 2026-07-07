export interface Detection {
  label: string;
  score: number;
  // normalized 0..1 relative to the source frame
  box: { xmin: number; ymin: number; xmax: number; ymax: number };
}

export type WorkerRequest =
  | { type: 'init'; modelId?: string; dtype?: string }
  | { type: 'detect'; id: number; bitmap: ImageBitmap; threshold: number };

export type WorkerResponse =
  | { type: 'progress'; pct: number }
  | { type: 'ready' }
  | { type: 'init-error'; message: string }
  | { type: 'result'; id: number; detections: Detection[]; ms: number }
  | { type: 'detect-error'; id: number; message: string };
