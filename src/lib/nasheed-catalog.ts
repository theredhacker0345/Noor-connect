import bundled from '@/data/nasheeds.json';
import { appAttest } from './app-attest';

export const NASHEED_CDN = 'https://noor-nasheed-cdn.arifubaid0345.workers.dev';
const CATALOG_URL = `${NASHEED_CDN}/api/v1/catalog`;
const PROOF_KEY = 'noor-nasheed-proof';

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

interface AttestationProof {
  chain: string[];
  nonce: string;
  expiresAt: number;
}

/**
 * Get a reusable attestation proof. The Worker verifies the chain against the
 * public F-Droid signing certificate on each catalog/stream request, so no
 * server-side signing secret is involved.
 */
async function getAttestationProof(forceRefresh = false): Promise<AttestationProof | null> {
  try {
    const cached = forceRefresh ? null : localStorage.getItem(PROOF_KEY);
    if (cached) {
      const proof = JSON.parse(cached) as AttestationProof;
      if (proof.expiresAt > Date.now() && Array.isArray(proof.chain) && proof.chain.length && proof.nonce) return proof;
    }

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
    if (!Array.isArray(data.chain) || typeof data.nonce !== 'string') return null;
    const proof: AttestationProof = {
      chain: data.chain,
      nonce: data.nonce,
      expiresAt: Date.now() + (data.expiresIn ?? 21600) * 1000 - 60000,
    };
    localStorage.setItem(PROOF_KEY, JSON.stringify(proof));
    return proof;
  } catch (error) {
    console.warn('[nasheed-catalog] attestation unavailable', error);
    return null;
  }
}

/** Attach the proof to catalog/stream URLs (audio elements cannot send headers). */
function proofParams(proof: AttestationProof | null): URLSearchParams {
  const params = new URLSearchParams();
  if (proof) {
    params.set('c', btoa(JSON.stringify(proof.chain)));
    params.set('n', proof.nonce);
  }
  return params;
}

/** Force a fresh attestation proof — used when a persisted stream URL expires. */
export async function refreshNasheedProof(): Promise<URLSearchParams | null> {
  const proof = await getAttestationProof(true);
  return proof ? proofParams(proof) : null;
}

/** Fetches the signed catalog; falls back to the bundled list when offline. */
export async function loadNasheedCatalog(): Promise<CatalogResult> {
  try {
    const proof = await getAttestationProof();
    const params = proofParams(proof);
    const url = params.toString() ? `${CATALOG_URL}?${params}` : CATALOG_URL;
    const res = await fetch(url);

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
