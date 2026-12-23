import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const appDir = join(root, "android", "app");
if (!existsSync(appDir)) { console.error("android/ غير موجود — شغّل npx cap add android أولًا"); process.exit(1); }
const versionName = process.env.KONTROL_VERSION_NAME || "1.0.0";
const versionCode = Number(process.env.KONTROL_VERSION_CODE || 1);

// --- build.gradle: version + biometric dependency + signing from env ---
const gradlePath = join(appDir, "build.gradle");
let gradle = readFileSync(gradlePath, "utf8");
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
               .replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
if (!gradle.includes("androidx.biometric")) {
  gradle = gradle.replace(/dependencies\s*\{/, `dependencies {\n    implementation "androidx.biometric:biometric:1.1.0"`);
}
if (!gradle.includes("kontrolRelease")) {
  gradle = gradle.replace(/android\s*\{/, `android {
    signingConfigs {
        kontrolRelease {
            def ksPath = System.getenv("KONTROL_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("KONTROL_KEYSTORE_PASSWORD")
                keyAlias System.getenv("KONTROL_KEY_ALIAS")
                keyPassword System.getenv("KONTROL_KEY_PASSWORD")
            }
        }
    }`);
  gradle = gradle.replace(/(release\s*\{[^}]*?)(\n\s*\})/s, (m, a, b) =>
    a.includes("signingConfig") ? m : `${a}\n            if (System.getenv("KONTROL_KEYSTORE_PATH")) signingConfig signingConfigs.kontrolRelease${b}`);
}

// --- google-services: إلزامي للإشعارات ودخول Google — يُفرض صراحة لا اعتماداً على القالب ---
{
  const rootGradlePath = join(root, "android", "build.gradle");
  if (existsSync(rootGradlePath)) {
    let rootGradle = readFileSync(rootGradlePath, "utf8");
    if (!rootGradle.includes("com.google.gms:google-services")) {
      rootGradle = rootGradle.replace(/dependencies\s*\{/, `dependencies {\n        classpath 'com.google.gms:google-services:4.4.2'`);
      writeFileSync(rootGradlePath, rootGradle);
    }
  }
  const hasGoogleServices = existsSync(join(appDir, "google-services.json"));
  if (hasGoogleServices && !gradle.includes("com.google.gms.google-services")) {
    gradle += "\napply plugin: 'com.google.gms.google-services'\n";
  }
  if (!hasGoogleServices) {
    console.warn("تحذير: google-services.json غير موجود — إشعارات FCM ودخول Google لن يعملا في هذه النسخة");
  }
}
writeFileSync(gradlePath, gradle);

// --- AndroidManifest: permissions + deep links ---
const manifestPath = join(appDir, "src", "main", "AndroidManifest.xml");
let manifest = readFileSync(manifestPath, "utf8");
for (const perm of ["android.permission.INTERNET","android.permission.ACCESS_NETWORK_STATE","android.permission.USE_BIOMETRIC","android.permission.USE_FINGERPRINT","android.permission.POST_NOTIFICATIONS","android.permission.VIBRATE","android.permission.CAMERA"]) {
  if (!manifest.includes(perm)) manifest = manifest.replace(/<application/, `<uses-permission android:name="${perm}" />\n    <application`);
}
if (!manifest.includes("kontrol.safaqatkitabiya.com")) {
  manifest = manifest.replace(/<\/activity>/, `            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="kontrol.safaqatkitabiya.com" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="safaqatkontrol" />
            </intent-filter>
        </activity>`);
}
writeFileSync(manifestPath, manifest);

// --- Native plugin: biometric lock, info, external open, share, wipe ---
const pkgDir = join(appDir, "src", "main", "java", "com", "safaqatkitabiya", "kontrol");
mkdirSync(pkgDir, { recursive: true });
writeFileSync(join(pkgDir, "KontrolNativePlugin.java"), `package com.safaqatkitabiya.kontrol;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "KontrolNative")
public class KontrolNativePlugin extends Plugin {
    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("kontrol_native", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("platform", "android");
        ret.put("versionName", "${versionName}");
        ret.put("versionCode", ${versionCode});
        ret.put("biometricLockEnabled", prefs().getBoolean("biometric_lock", false));
        call.resolve(ret);
    }

    @PluginMethod
    public void biometricAvailable(PluginCall call) {
        int r = BiometricManager.from(getContext()).canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        JSObject ret = new JSObject();
        ret.put("available", r == BiometricManager.BIOMETRIC_SUCCESS);
        ret.put("code", r);
        call.resolve(ret);
    }

    @PluginMethod
    public void biometricAuthenticate(PluginCall call) {
        FragmentActivity activity = (FragmentActivity) getActivity();
        Executor executor = ContextCompat.getMainExecutor(getContext());
        BiometricPrompt prompt = new BiometricPrompt(activity, executor,
            new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    JSObject ret = new JSObject(); ret.put("verified", true); call.resolve(ret);
                }
                @Override public void onAuthenticationError(int code, CharSequence msg) {
                    call.reject(msg == null ? "تعذر التحقق بالسمات الحيوية" : msg.toString());
                }
                @Override public void onAuthenticationFailed() { /* يبقى الحوار مفتوحًا لمحاولة أخرى */ }
            });
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("صفقات كنترول")
            .setSubtitle("تحقق بالسمات الحيوية للمتابعة")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
            .build();
        activity.runOnUiThread(() -> prompt.authenticate(info));
    }

    @PluginMethod
    public void setBiometricLock(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        prefs().edit().putBoolean("biometric_lock", enabled).apply();
        JSObject ret = new JSObject(); ret.put("enabled", enabled); call.resolve(ret);
    }

    @PluginMethod
    public void wipeLocal(PluginCall call) {
        // تسجيل الخروج ينهي البصمة وكل البيانات المحلية الأصلية
        prefs().edit().clear().apply();
        try { getContext().getCacheDir().delete(); } catch (Exception ignored) {}
        JSObject ret = new JSObject(); ret.put("wiped", true); call.resolve(ret);
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url", "https://safaqatkitabiya.com");
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        Intent chooser = Intent.createChooser(intent, "مشاركة");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(chooser);
        call.resolve();
    }
}
`);

const mainPath = join(pkgDir, "MainActivity.java");
if (existsSync(mainPath)) {
  let main = readFileSync(mainPath, "utf8");
  if (!main.includes("KontrolNativePlugin")) {
    main = main.replace(/import com\.getcapacitor\.BridgeActivity;/,
      "import com.getcapacitor.BridgeActivity;\nimport android.os.Bundle;");
    main = main.replace(/public class MainActivity extends BridgeActivity \{[^}]*\}/s,
`public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KontrolNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}`);
    writeFileSync(mainPath, main);
  }
}
console.log("kontrol android configured", versionName, versionCode);
