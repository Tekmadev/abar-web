import { afterEach, describe, expect, it, vi } from 'vitest';

import { createQrReader } from './read-qr';

const jsQR = vi.hoisted(() => vi.fn());
vi.mock('jsqr', () => ({ default: jsQR }));

/** A camera's picture: jsdom draws nothing, so the canvas is a stand-in. */
const drawImage = vi.fn();
function stubCanvas() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
  } as unknown as CanvasRenderingContext2D & GPUCanvasContext);
}
function video(width: number, height: number) {
  const element = document.createElement('video');
  Object.defineProperty(element, 'videoWidth', { value: width });
  Object.defineProperty(element, 'videoHeight', { value: height });
  return element;
}

function stubDetector(formats: string[], codes: { rawValue: string }[]) {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = () => Promise.resolve(formats);
      detect = () => Promise.resolve(codes);
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  jsQR.mockReset();
  drawImage.mockReset();
});

describe('createQrReader', () => {
  it("uses the browser's own reader where it reads QR codes", async () => {
    stubDetector(['qr_code'], [{ rawValue: 'abar://redeem/K7M4XP' }]);
    const read = await createQrReader();
    await expect(read(video(1280, 720))).resolves.toBe('abar://redeem/K7M4XP');
    stubDetector(['qr_code'], []);
    await expect((await createQrReader())(video(1280, 720))).resolves.toBeNull();
    expect(jsQR).not.toHaveBeenCalled();
  });

  it('reads with jsQR elsewhere, from a smaller picture', async () => {
    stubCanvas();
    stubDetector(['ean_13'], []);
    jsQR.mockReturnValueOnce({ data: 'abar://redeem/K7M4XP' }).mockReturnValueOnce(null);
    const read = await createQrReader();
    const picture = video(1280, 720);
    await expect(read(picture)).resolves.toBe('abar://redeem/K7M4XP');
    expect(drawImage).toHaveBeenCalledWith(picture, 0, 0, 640, 360);
    expect(jsQR).toHaveBeenCalledWith(expect.any(Uint8ClampedArray), 640, 360, expect.anything());
    await expect(read(picture)).resolves.toBeNull();
  });

  it('sees nothing before the camera has a picture', async () => {
    stubCanvas();
    await expect((await createQrReader())(video(0, 0))).resolves.toBeNull();
    expect(jsQR).not.toHaveBeenCalled();
  });
});
