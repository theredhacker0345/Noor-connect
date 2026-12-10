/**
 * Lazy Brotli decoder for the pre-compressed offline data assets.
 *
 * The Web Compression Streams API only supports gzip/deflate, so Brotli needs
 * a small WASM decoder. It is loaded on first use and kept for the session;
 * callers always retain a gzip/plain fallback for older WebViews.
 */

type BrotliModule = { decompress: (buf: Uint8Array) => Uint8Array };

let modulePromise: Promise<BrotliModule> | null = null;

export function getBrotli(): Promise<BrotliModule> {
  if (!modulePromise) {
    modulePromise = import('brotli-dec-wasm').then((mod) => mod.default as unknown as BrotliModule);
  }
  return modulePromise;
}

export async function decodeBrotli(bytes: Uint8Array): Promise<Uint8Array> {
  const brotli = await getBrotli();
  return brotli.decompress(bytes);
}

/** Best-effort Brotli support probe used by loaders that need a fallback. */
export async function isBrotliSupported(): Promise<boolean> {
  try {
    await getBrotli();
    return true;
  } catch {
    return false;
  }
}
