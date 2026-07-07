import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { WorkerResponse } from './types';

class MockWorker {
  static last: MockWorker;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  posted: any[] = [];
  constructor(_url: URL | string, _opts?: unknown) {
    MockWorker.last = this;
  }
  postMessage(msg: unknown, _transfer?: unknown[]) {
    this.posted.push(msg);
  }
  terminate() {}
}

function emit(msg: WorkerResponse) {
  MockWorker.last.onmessage!({ data: msg } as MessageEvent);
}

const bitmap = () => ({}) as ImageBitmap;

async function freshModule() {
  vi.resetModules();
  return import('./detect');
}

beforeEach(() => {
  vi.stubGlobal('Worker', MockWorker);
});

describe('initDetector', () => {
  it('resolves when the worker reports ready', async () => {
    const { initDetector } = await freshModule();
    const ready = initDetector();
    expect(MockWorker.last.posted[0]).toEqual({ type: 'init', modelId: undefined, dtype: undefined });
    emit({ type: 'ready' });
    await expect(ready).resolves.toBeUndefined();
  });

  it('forwards modelId and dtype to the worker', async () => {
    const { initDetector } = await freshModule();
    void initDetector('rfdetr_nano', 'q8').catch(() => {});
    expect(MockWorker.last.posted[0]).toEqual({ type: 'init', modelId: 'rfdetr_nano', dtype: 'q8' });
  });

  it('rejects on init-error', async () => {
    const { initDetector } = await freshModule();
    const ready = initDetector();
    emit({ type: 'init-error', message: 'no model' });
    await expect(ready).rejects.toThrow('no model');
  });

  it('forwards download progress to the handler', async () => {
    const { initDetector, setProgressHandler } = await freshModule();
    const pcts: number[] = [];
    setProgressHandler((pct) => pcts.push(pct));
    void initDetector().catch(() => {});
    emit({ type: 'progress', pct: 42 });
    expect(pcts).toEqual([42]);
  });
});

describe('detect', () => {
  async function readyModule() {
    const mod = await freshModule();
    const ready = mod.initDetector();
    emit({ type: 'ready' });
    await ready;
    return mod;
  }

  it('resolves with detections on result', async () => {
    const { detect } = await readyModule();
    const p = detect(bitmap(), 0.45);
    const sent = MockWorker.last.posted[1];
    expect(sent).toMatchObject({ type: 'detect', threshold: 0.45 });
    const dets = [{ label: 'person', score: 0.9, box: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 } }];
    emit({ type: 'result', id: sent.id, detections: dets, ms: 123 });
    await expect(p).resolves.toEqual({ detections: dets, ms: 123 });
  });

  it('rejects on detect-error', async () => {
    const { detect } = await readyModule();
    const p = detect(bitmap(), 0.45);
    const sent = MockWorker.last.posted[1];
    emit({ type: 'detect-error', id: sent.id, message: 'bad frame' });
    await expect(p).rejects.toThrow('bad frame');
  });

  it('rejects all pending detections when the worker crashes', async () => {
    const { detect } = await readyModule();
    const p1 = detect(bitmap(), 0.45);
    const p2 = detect(bitmap(), 0.45);
    MockWorker.last.onerror!({ message: 'segfault' });
    await expect(p1).rejects.toThrow('worker crashed: segfault');
    await expect(p2).rejects.toThrow('worker crashed: segfault');
  });

  it('times out after 20 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { detect } = await readyModule();
      const p = detect(bitmap(), 0.45);
      const rejection = expect(p).rejects.toThrow('timed out after 20s');
      vi.advanceTimersByTime(20000);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });
});
