import { grabFrames } from './camera';
import { detect } from './detect';
import type { Detection } from './types';

const MAX_FPS = 15;

export class DetectionLoop {
  private running = false;
  private inFlight = false;
  private lastStart = 0;

  constructor(
    private video: HTMLVideoElement,
    private modelSide: number,
    private getThreshold: () => number,
    // `frame` is the native-resolution bitmap the detection ran on; the callback
    // owns it and must close() it when done (see main.ts).
    private onResult: (detections: Detection[], ms: number, frame: ImageBitmap) => void,
    private onError: (e: Error) => void,
  ) {}

  start() {
    if (this.running) return;
    this.running = true;
    requestAnimationFrame(this.tick);
  }

  stop() {
    this.running = false;
  }

  private tick = () => {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    const now = performance.now();
    if (this.inFlight || now - this.lastStart < 1000 / MAX_FPS) return;
    this.lastStart = now;
    this.inFlight = true;
    void this.runOnce();
  };

  private async runOnce() {
    let display: ImageBitmap | null = null;
    try {
      const frames = await grabFrames(this.video, this.modelSide);
      display = frames.display;
      // detect() transfers `model` to the worker, neutering it here
      const { detections, ms } = await detect(frames.model, this.getThreshold());
      this.onResult(detections, ms, display); // callback takes ownership of display
      display = null;
    } catch (e) {
      display?.close(); // never handed off — release it
      this.onError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      this.inFlight = false;
    }
  }
}
