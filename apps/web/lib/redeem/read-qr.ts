/**
 * Reading a QR code from a camera's picture: the browser's own `BarcodeDetector` where there is
 * one, else jsQR, loaded only then (Safari, and Chrome on some systems).
 */

/** Reads the QR code in the video's current picture; null when there is none. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

interface Detector {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}
interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
}

/** jsQR reads a picture this size well and quickly; a phone held to the camera fills it. */
const PICTURE_PX = 640;

async function browserReader(): Promise<QrReader | null> {
  const { BarcodeDetector } = window as unknown as { BarcodeDetector?: DetectorClass };
  if (BarcodeDetector === undefined) return null;
  try {
    if (!(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return null;
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  } catch {
    return null;
  }
}

async function jsQrReader(): Promise<QrReader> {
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return (video) => {
    const scale = Math.min(1, PICTURE_PX / Math.max(video.videoWidth, video.videoHeight, 1));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (context === null || width === 0 || height === 0) return Promise.resolve(null);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    // Abar draws its codes dark on light, so the slower inverted try is left out.
    const found = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
    return Promise.resolve(found === null || found.data === '' ? null : found.data);
  };
}

export async function createQrReader(): Promise<QrReader> {
  return (await browserReader()) ?? (await jsQrReader());
}
