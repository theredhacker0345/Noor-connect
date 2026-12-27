/**
 * gzip-loader.ts
 * Loads gzip-compressed JSON assets from the local bundle (see clean-dist-data.js).
 *
 * At build time data is shipped as *.json.br (Brotli, ~33% smaller than gzip);
 * at runtime a small WASM decoder inflates it, with gzip and plain fallbacks.
 *
 * Heavy loads (the hadith collections are 15MB+ of JSON) are parsed inside a
 * Web Worker so the renderer main thread is never blocked for long stretches —
 * long synchronous work in the renderer is a common cause of WebView
 * renderer-process death on Android. If the worker can't be created or fails,
 * we transparently fall back to the original inline path.
 */

import JsonParseWorker from "./json-parse-worker?worker";
import { decodeBrotli } from "./brotli";

/** True when the runtime WebView supports DecompressionStream. */
export const isGzipSupported = (): boolean =>
  typeof DecompressionStream !== "undefined";

/**
 * Fetch a Brotli-compressed JSON file. Decompression happens here (WASM, fast)
 * and parsing still happens in the shared worker, so the renderer thread is
 * never blocked by a 15 MB JSON.parse.
 */
export async function loadBrotliJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  const body = new Uint8Array(await response.arrayBuffer());

  // Trust the bytes, not the header. Some CDNs (Vercel included) add
  // `Content-Encoding: br` to a pre-compressed *.br file while still serving
  // the raw Brotli body. Decoding first works in both cases: if the server
  // really did decompress it, brotli decoding throws and we use the body as-is.
  let plain = body;
  try {
    const decoded = await decodeBrotli(body);
    if (looksLikeJson(decoded)) plain = decoded;
  } catch {
    // Already decoded by the server, or the decoder is unavailable.
  }
  if (!looksLikeJson(plain)) {
    throw new Error(`${url} did not decode to JSON`);
  }

  const worker = getParseWorker();
  if (worker) {
    try {
      return await new Promise<T>((resolve, reject) => {
        const id = ++workerRequestSeq;
        pendingRequests.set(id, { resolve: resolve as (v: unknown) => void, reject });
        // Give the worker its own copy: transferring the buffer detaches it,
        // which would break the inline fallback below.
        const workerBytes = plain.slice();
        worker.postMessage({ id, url, bytes: workerBytes.buffer }, [workerBytes.buffer]);
      });
    } catch (error) {
      console.warn(`Brotli worker parse failed for ${url}, falling back inline:`, error);
    }
  }
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

/** Cheap check so compressed/garbage bytes are never handed to JSON.parse. */
function looksLikeJson(bytes: Uint8Array): boolean {
  let i = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  return bytes[i] === 0x7b || bytes[i] === 0x5b; // '{' or '['
}

/**
 * Load a data asset that ships pre-compressed in the APK. Brotli is tried
 * first (smallest), then gzip, then plain JSON (web/legacy builds).
 */
export async function loadPackagedJson<T>(url: string): Promise<T> {
  try {
    return await loadBrotliJson<T>(`${url}.br`);
  } catch (brotliError) {
    try {
      return await loadGzippedJson<T>(`${url}.gz`);
    } catch {
      const response = await fetch(url);
      if (!response.ok) throw brotliError;
      return (await response.json()) as T;
    }
  }
}

/** Read a response body with streaming progress toward its content-length. */
async function readBinaryWithProgress(
  response: Response,
  onProgress?: (pct: number) => void
): Promise<ArrayBuffer> {
  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body || !total) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(Math.min(99, Math.round((received / total) * 100)));
  }
  onProgress?.(100);
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out.buffer;
}

/**
 * Load a binary data asset that ships Brotli-compressed in the APK, falling
 * back to the plain file on web/legacy builds.
 */
export async function loadPackagedBinary(
  url: string,
  onProgress?: (pct: number) => void,
  expectedByteLength?: number
): Promise<ArrayBuffer> {
  const compressedResponse = await fetch(`${url}.br`);
  if (compressedResponse.ok && !compressedResponse.headers.get("content-type")?.includes("text/html")) {
    const bytes = new Uint8Array(await readBinaryWithProgress(compressedResponse, onProgress));
    // Some servers auto-decompress *.br, others serve raw Brotli bytes with a
    // Content-Encoding header. Try both and prefer the expected size when known
    // (e.g. the hadith MinHash index).
    const candidates: ArrayBuffer[] = [bytes.buffer];
    try {
      const decoded = await decodeBrotli(bytes);
      if (decoded.length) candidates.unshift(decoded.buffer);
    } catch {
      // Already decoded by the server, or the decoder is unavailable.
    }
    if (expectedByteLength) {
      const exact = candidates.find(c => c.byteLength === expectedByteLength);
      if (exact) return exact;
    }
    return candidates[0];
  }
  const plainResponse = await fetch(url);
  if (!plainResponse.ok) {
    throw new Error(`Failed to fetch ${url}: ${plainResponse.status}`);
  }
  return readBinaryWithProgress(plainResponse, onProgress);
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

let workerInstance: Worker | null = null;
let workerRequestSeq = 0;
let workerBroken = false;
const pendingRequests = new Map<number, PendingRequest>();

/** Get the shared parse worker, or null if workers are unavailable. */
function getParseWorker(): Worker | null {
  if (workerBroken) return null;
  if (workerInstance) return workerInstance;

  let instance: Worker;
  try {
    instance = new JsonParseWorker();
  } catch {
    workerBroken = true;
    return null;
  }

  instance.onmessage = (event: MessageEvent) => {
    const msg = event.data as {
      id?: number;
      ok?: boolean;
      data?: unknown;
      error?: string;
    };
    if (typeof msg?.id !== "number") return;
    const pending = pendingRequests.get(msg.id);
    if (!pending) return;
    pendingRequests.delete(msg.id);
    if (msg.ok) {
      pending.resolve(msg.data);
    } else {
      pending.reject(new Error(msg.error || "Worker failed to parse data"));
    }
  };

  instance.onerror = () => {
    // Worker crashed or failed to load — reject everything pending and stop
    // trying so callers fall back to the inline parse path.
    workerBroken = true;
    for (const pending of pendingRequests.values()) {
      pending.reject(new Error("Worker unavailable"));
    }
    pendingRequests.clear();
    if (workerInstance) {
      try {
        workerInstance.terminate();
      } catch {
        // ignore
      }
    }
    workerInstance = null;
  };

  workerInstance = instance;
  return instance;
}

/**
 * Fetch a gzipped JSON file and parse it.
 * Throws when the request fails or the payload is not valid JSON.
 */
export async function loadGzippedJson<T>(url: string): Promise<T> {
  const worker = getParseWorker();
  if (worker) {
    try {
      return await new Promise<T>((resolve, reject) => {
        const id = ++workerRequestSeq;
        pendingRequests.set(id, { resolve: resolve as (v: unknown) => void, reject });
        worker.postMessage({ id, url, gzipped: true });
      });
    } catch (error) {
      // Worker path failed (crash, timeout, unsupported) — fall through to the
      // inline implementation so loading still works everywhere.
      console.warn(`Worker parse failed for ${url}, falling back inline:`, error);
    }
  }

  return loadGzippedJsonInline<T>(url);
}

/** Inline (main-thread) implementation, used as a fallback. */
async function loadGzippedJsonInline<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  const text = await decodeResponseBody(response, true);
  return JSON.parse(text) as T;
}

/**
 * Read a (possibly gzipped) JSON payload out of a fetch Response.
 *
 * Some static servers (sirv — used by vite preview — and several CDNs) serve
 * pre-compressed .json.gz files with `Content-Encoding: gzip`, which makes the
 * BROWSER transparently decompress the body. Piping that already-decoded body
 * through DecompressionStream again errors, and Chromium surfaces the dead
 * body stream as the cryptic "TypeError: Failed to fetch" — which used to kill
 * the whole hadith/seerah/qisas load chain on those servers.
 *
 * Strategy: read the body ONCE into a buffer, then — if the payload might be
 * gzip (the response advertises an encoding, or the caller asked for gzip
 * because of the .gz URL) — try manual inflation and fall back to treating the
 * buffer as plain text. This is correct for every server behaviour:
 *   - header + auto-decoded body  → inflate attempt fails → plain text ✓
 *   - no header + raw gzip bytes  → inflate attempt succeeds ✓
 *   - plain JSON (no gzip at all) → inflate attempt fails → plain text ✓
 */
export async function decodeResponseBody(response: Response, maybeGzipped: boolean): Promise<string> {
  const encoding = response.headers.get("content-encoding");
  const buffer = await response.arrayBuffer();
  if ((encoding && encoding !== "identity" && encoding !== "") || maybeGzipped) {
    if (typeof DecompressionStream !== "undefined" && buffer.byteLength > 1) {
      try {
        const stream = new Response(buffer).body!.pipeThrough(new DecompressionStream("gzip"));
        return await new Response(stream).text();
      } catch {
        // Body was already decoded by the server, or the payload isn't gzip —
        // fall through and read it as plain text.
      }
    }
  }
  return new TextDecoder().decode(buffer);
}
