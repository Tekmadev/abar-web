declare module 'heic-decode' {
  /** The first picture in a HEIC file, unpacked into red, green, blue and alpha. */
  export default function decode(file: {
    buffer: Uint8Array;
  }): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
}
