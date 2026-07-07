import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DetectionLoop } from './loop';
import { grabFrames } from './camera';
import { detect } from './detect';

vi.mock('./camera', () => ({ grabFrames: vi.fn() }));
vi.mock('./detect', () => ({ detect: vi.fn() }));

const grabFramesMock = vi.mocked(grabFrames);
const detectMock = vi.mocked(detect);

const video = {} as HTMLVideoElement;
const flush = () => new Promise((r) => setTimeout(r, 0));

const frames = () => ({
  model: {} as ImageBitmap,
  display: { close: vi.fn() } as unknown as ImageBitmap,
});

let rafQueue: FrameRequestCallback[] = [];
let now = 0;

function step(advanceMs: number) {
  now += advanceMs;
  const batch = rafQueue;
  rafQueue = [];
  for (const cb of batch) cb(now);
}

beforeEach(() => {
  rafQueue = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  grabFramesMock.mockReset().mockResolvedValue(frames());
  detectMock.mockReset().mockResolvedValue({ detections: [], ms: 5 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DetectionLoop', () => {
  it('runs an inference and reports the result with the frame', async () => {
    const onResult = vi.fn();
    const loop = new DetectionLoop(video, 384, () => 0.45, onResult, vi.fn());
    loop.start();
    step(100);
    await flush();
    expect(detectMock).toHaveBeenCalledWith(expect.anything(), 0.45);
    expect(onResult).toHaveBeenCalledWith([], 5, expect.anything());
    loop.stop();
  });

  it('skips frames while an inference is in flight', async () => {
    detectMock.mockReturnValue(new Promise(() => {})); // never resolves
    const loop = new DetectionLoop(video, 384, () => 0.45, vi.fn(), vi.fn());
    loop.start();
    step(100);
    await flush();
    step(100);
    step(100);
    await flush();
    expect(grabFramesMock).toHaveBeenCalledTimes(1);
    loop.stop();
  });

  it('respects the max-FPS cap', async () => {
    const loop = new DetectionLoop(video, 384, () => 0.45, vi.fn(), vi.fn());
    loop.start();
    step(100); // runs
    await flush();
    step(10); // 10 ms since last start -> capped
    await flush();
    expect(grabFramesMock).toHaveBeenCalledTimes(1);
    step(100); // past the cap -> runs
    await flush();
    expect(grabFramesMock).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it('stop() halts the loop', async () => {
    const loop = new DetectionLoop(video, 384, () => 0.45, vi.fn(), vi.fn());
    loop.start();
    loop.stop();
    step(100);
    await flush();
    expect(grabFramesMock).not.toHaveBeenCalled();
  });

  it('reports errors and keeps going', async () => {
    grabFramesMock.mockRejectedValueOnce(new Error('camera gone'));
    const onError = vi.fn();
    const loop = new DetectionLoop(video, 384, () => 0.45, vi.fn(), onError);
    loop.start();
    step(100);
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error('camera gone'));
    step(100); // recovers on the next tick
    await flush();
    expect(grabFramesMock).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it('releases the frame when detection fails after the grab', async () => {
    const f = frames();
    grabFramesMock.mockResolvedValueOnce(f);
    detectMock.mockRejectedValueOnce(new Error('inference boom'));
    const onError = vi.fn();
    const loop = new DetectionLoop(video, 384, () => 0.45, vi.fn(), onError);
    loop.start();
    step(100);
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error('inference boom'));
    expect(f.display.close).toHaveBeenCalledTimes(1);
    loop.stop();
  });
});
