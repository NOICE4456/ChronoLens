declare module 'pngjs' {
  export class PNG {
    width: number;
    height: number;
    data: Buffer;
    static sync: {
      read(buffer: Buffer): PNG;
      write(png: PNG): Buffer;
    };
  }
}

declare module 'jpeg-js' {
  export function decode(
    data: Buffer | Uint8Array,
    options?: {
      useTArray?: boolean;
      formatAsRGBA?: boolean;
      colorTransform?: boolean;
    },
  ): { width: number; height: number; data: Uint8Array };
}

declare module 'wasm-feature-detect' {
  export function simd(): Promise<boolean>;
}

declare module '@jsquash/webp/encode.js' {
  export default function encode(
    data: { data: Uint8ClampedArray; width: number; height: number },
    options?: { quality?: number },
  ): Promise<ArrayBuffer>;
  export function init(options?: { wasmBinary?: Uint8Array | ArrayBuffer }): Promise<unknown>;
}
