import { Capacitor } from '@capacitor/core';

interface AppAttestStatus {
  supported: boolean;
  sdk: number;
  hasGms: boolean;
  packageName: string;
  signatureDigest: string;
}

interface AppAttestResult extends AppAttestStatus {
  chain: string[];
}

interface AppAttestPlugin {
  status(): Promise<AppAttestStatus>;
  attest(options: { challenge: string }): Promise<AppAttestResult>;
}

const Plugin = Capacitor.registerPlugin<AppAttestPlugin>('AppAttest');

/** Thin wrapper with safe defaults when running on web or older devices. */
export const appAttest = {
  isNative: () => Capacitor.isNativePlatform(),

  async status(): Promise<AppAttestStatus> {
    const fallback: AppAttestStatus = {
      supported: false, sdk: 0, hasGms: false,
      packageName: 'com.noorconnect.app', signatureDigest: '',
    };
    if (!Capacitor.isNativePlatform()) return fallback;
    try {
      return await Plugin.status();
    } catch (error) {
      console.warn('[app-attest] status unavailable', error);
      return fallback;
    }
  },

  async attest(challenge: string): Promise<AppAttestResult | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      return await Plugin.attest({ challenge });
    } catch (error) {
      console.warn('[app-attest] attestation unavailable', error);
      return null;
    }
  },
};
