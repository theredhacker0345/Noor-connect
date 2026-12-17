import bundled from '@/data/nasheeds.json';
import { appAttest } from './app-attest';

export const NASHEED_CDN = 'https://noor-nasheed-cdn.arifubaid0345.workers.dev';
const CATALOG_URL = `${NASHEED_CDN}/api/v1/catalog`;
const TOKEN_KEY = 'noor-nasheed-client-token';
const TOKEN_EXPIRES_KEY = 'noor-nasheed-client-token-exp';

export interface CatalogTrack {
  id: string;
  title: string;
  artist: string;
  category: string;
  url: string;
}

export interface CatalogResult {
  tracks: CatalogTrack[];
  minAppVersion: string | null;
  enforced: boolean;
  verified: boolean;
  source: 'remote' | 'bundled';
  notice: string | null;
}

export function bundledTracks(): CatalogTrack[] {
  return bundled.tracks.map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    category: t.category,
    url: t.url.startsWith('http') ? t.url : `${NASHEED_CDN}${t.url}`,
  }));
}

function fallback(message: string | null = null): CatalogResult {
  return {
    tracks: bundledTracks(),
    minAppVersion: null,
    enforced: false,
    verified: false,
    source: 'bundled',
    notice: message,
  };
}

async function getClientToken(): Promise<string | null> {
  try {
    const cached = localStorage.getItem(TOKEN_KEY);
    const expires = Number(localStorage.getItem(TOKEN_EXPIRES_KEY) || 0);
    if (cached && expires > Date.now()) return cached;

    const nonceRes = await fetch(`${NASHEED_CDN}/api/v1/nonce`);
    if (!nonceRes.ok) return null;
    const { nonce } = await nonceRes.json();
    if (typeof nonce !== 'string') return null;

    const attestation = await appAttest.attest(nonce);
    if (!attestation?.chain?.length) return null;

    const res = await fetch(`${NASHEED_CDN}/api/v1/attest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chain: attestation.chain, nonce }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data.token !== 'string') return null;
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(TOKEN_EXPIRES_KEY, String(Date.now() + (data.expiresIn ?? 21600) * 1000 - 60000));
    return data.token;
  } catch (error) {
    console.warn('[nasheed-catalog] attestation unavailable', error);
    return null;
  }
}

/** Fetches the signed catalog; falls back to the bundled list when offline. */
export async function loadNasheedCatalog(): Promise<CatalogResult> {
  try {
    const token = await getClientToken();
    const url = token ? `${CATALOG_URL}?a=${encodeURIComponent(token)}` : CATALOG_URL;
    const res = await fetch(url, { headers: token ? { 'x-noor-client': token } : {} });

    if (!res.ok) {
      const body = await res.json().catch(() => ({} as { message?: string; error?: string }));
      const message = body.message ?? 'Nasheed verification is unavailable on this device.';
      if (res.status === 401 || res.status === 429 || res.status === 503) {
        // A 503 is a server-side configuration problem (e.g. a missing
        // Cloudflare secret) — never surface raw deploy details to users.
        const notice = res.status === 503 || body.error === 'server_misconfigured'
          ? 'Nasheed streaming is temporarily unavailable. Please try again later.'
          : message;
        return fallback(notice);
      }
      throw new Error(`catalog ${res.status}`);
    }

    const data = await res.json();
    const tracks: CatalogTrack[] = (data.tracks ?? []).map((t: {
      id: string; title: string; artist: string; variant?: string; stream: string;
    }) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      category: 'all',
      url: t.stream.startsWith('http') ? t.stream : `${NASHEED_CDN}${t.stream}`,
    }));
    if (!tracks.length) return fallback();
    return {
      tracks,
      minAppVersion: data.minAppVersion ?? null,
      enforced: Boolean(data.enforced),
      verified: Boolean(data.verified),
      source: 'remote',
      notice: null,
    };
  } catch (error) {
    console.warn('[nasheed-catalog] using bundled catalog', error);
    return fallback();
  }
}
