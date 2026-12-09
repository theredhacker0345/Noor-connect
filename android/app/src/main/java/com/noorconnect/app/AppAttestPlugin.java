package com.noorconnect.app;

import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.Certificate;

/**
 * Produces an Android Key Attestation certificate chain that proves the request
 * came from the official, F-Droid-signed Noor Connect APK.
 *
 * No Google Play Services dependency: this uses only the platform Keystore.
 * The server decides whether the chain is trustworthy; if it cannot be
 * verified (for example on a device without Google attestation keys) the app
 * shows the explanatory fallback dialog.
 */
@CapacitorPlugin(name = "AppAttest")
public class AppAttestPlugin extends Plugin {

    private static final String TAG = "AppAttest";
    private static final String ALIAS = "noor_app_attest_v1";

    @PluginMethod
    public void status(PluginCall call) {
        JSObject out = new JSObject();
        out.put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.N);
        out.put("sdk", Build.VERSION.SDK_INT);
        out.put("hasGms", hasGooglePlayServices());
        out.put("packageName", getContext().getPackageName());
        out.put("signatureDigest", signatureDigest());
        call.resolve(out);
    }

    @PluginMethod
    public void attest(PluginCall call) {
        String challenge = call.getString("challenge");
        if (challenge == null || challenge.isEmpty()) {
            call.reject("challenge is required");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            call.reject("Key attestation requires Android 7.0 or newer");
            return;
        }

        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    ALIAS,
                    KeyProperties.PURPOSE_SIGN)
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .setAttestationChallenge(challenge.getBytes(StandardCharsets.UTF_8))
                    .build();
            generator.initialize(spec);
            generator.generateKeyPair();

            KeyStore keystore = KeyStore.getInstance("AndroidKeyStore");
            keystore.load(null);
            Certificate[] chain = keystore.getCertificateChain(ALIAS);
            if (chain == null || chain.length == 0) {
                call.reject("No attestation certificate chain available on this device");
                return;
            }

            JSArray encoded = new JSArray();
            for (Certificate cert : chain) {
                encoded.put(Base64.encodeToString(cert.getEncoded(), Base64.NO_WRAP));
            }

            JSObject out = new JSObject();
            out.put("chain", encoded);
            out.put("packageName", getContext().getPackageName());
            out.put("signatureDigest", signatureDigest());
            out.put("hasGms", hasGooglePlayServices());
            call.resolve(out);
        } catch (Exception e) {
            Log.e(TAG, "Attestation failed", e);
            call.reject("Attestation failed: " + e.getMessage());
        }
    }

    private boolean hasGooglePlayServices() {
        try {
            getContext().getPackageManager().getPackageInfo("com.google.android.gms", 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private String signatureDigest() {
        try {
            PackageManager pm = getContext().getPackageManager();
            byte[] certBytes;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(getContext().getPackageName(),
                        PackageManager.GET_SIGNING_CERTIFICATES);
                certBytes = info.signingInfo.getSigningCertificateHistory()[0].toByteArray();
            } else {
                PackageInfo info = pm.getPackageInfo(getContext().getPackageName(),
                        PackageManager.GET_SIGNATURES);
                Signature[] signatures = info.signatures;
                certBytes = signatures[0].toByteArray();
            }
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(certBytes);
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            Log.w(TAG, "Cannot read signing certificate", e);
            return "";
        }
    }
}
