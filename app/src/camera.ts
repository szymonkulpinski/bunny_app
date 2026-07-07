export async function startCamera(video: HTMLVideoElement): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  if (video.videoWidth === 0) {
    await new Promise<void>((res) => video.addEventListener('loadedmetadata', () => res(), { once: true }));
  }
}

/**
 * Grab one video frame as two bitmaps from a single read, so they're guaranteed
 * to be the same instant:
 *  - `display`: the full native frame, kept on the main thread for the freeze
 *    screen (native is the sharpness floor — the freeze canvas is the full phone
 *    screen, taller than the camera, and drawn object-fit: cover / scaled up).
 *  - `model`: the native frame squashed to the model's square input in a single
 *    downscale, transferred to the worker. The model's processor squashes to this
 *    size anyway, so doing it here keeps the worker's getImageData readback small
 *    and makes the processor's own resize a no-op. Normalized box coords are
 *    invariant to the squash, so overlay mapping is unaffected.
 */
export async function grabFrames(
  video: HTMLVideoElement,
  modelSide: number,
): Promise<{ model: ImageBitmap; display: ImageBitmap }> {
  const display = await createImageBitmap(video);
  const model = await createImageBitmap(display, {
    resizeWidth: modelSide,
    resizeHeight: modelSide,
    resizeQuality: 'high',
  });
  return { model, display };
}
