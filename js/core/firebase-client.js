import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  onSnapshot,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  writeBatch,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  increment,
  arrayUnion,
  arrayRemove,
  Timestamp,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAI6_5EC1Z5dRZ0TKAhOv038KrvmjQyogI",
  authDomain: "safaqat-kitabiya.firebaseapp.com",
  projectId: "safaqat-kitabiya",
  storageBucket: "safaqat-kitabiya.firebasestorage.app",
  messagingSenderId: "326175045522",
  appId: "1:326175045522:web:8e457f9fac5024d1a5734b",
  measurementId: "G-MHJP7BNF37"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/* خطأ عودة دخول Google (redirect) لا يُبتلع: يُحفظ ويُبثّ لشاشة الدخول
   حتى يعرف المستخدم لماذا لم يكتمل دخوله بدل صمت محيّر. */
getRedirectResult(auth).catch((err) => {
  const msg = err?.message || "تعذر إتمام تسجيل الدخول عبر Google.";
  try { window.__kontrolRedirectError = msg; } catch (_) {}
  try { window.dispatchEvent(new CustomEvent("kontrol-auth-redirect-error", { detail: { message: msg } })); } catch (_) {}
});

export async function loginWithGoogle() {
  const nativeAuth = window.Capacitor?.Plugins?.FirebaseAuthentication;
  if (window.Capacitor?.isNativePlatform?.() && nativeAuth?.signInWithGoogle) {
    const result = await nativeAuth.signInWithGoogle();
    const idToken = result?.credential?.idToken;
    if (!idToken) throw new Error("تعذر إتمام دخول Google في التطبيق.");
    const { signInWithCredential } = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js");
    const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    return cred.user;
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (e) {
    if (["auth/popup-closed-by-user","auth/popup-blocked","auth/cancelled-popup-request","auth/operation-not-supported-in-this-environment"].includes(e?.code)) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw e;
  }
}

export async function logoutUser() {
  // إلغاء تسجيل جهاز الإشعارات أولاً والجلسة ما تزال صالحة،
  // فلا يصل تنبيه لهذا الجهاز بعد الخروج أبداً
  try {
    const { unregisterKontrolDevice } = await import("../kontrol-alerts.js");
    await unregisterKontrolDevice();
  } catch {}
  try { await window.Capacitor?.Plugins?.FirebaseAuthentication?.signOut?.(); } catch {}
  await signOut(auth);
  // الخروج ينهي البصمة وكل البيانات المحلية — حساب جديد يبدأ نظيفًا
  try {
    const { wipeLocalOnLogout } = await import("../kontrol-native.js");
    await wipeLocalOnLogout();
  } catch {}
}

export async function getFreshIdToken(forceRefresh = false) {
  if (!auth.currentUser) return null;
  return await auth.currentUser.getIdToken(forceRefresh === true);
}

export {
  getCountFromServer,
  onAuthStateChanged,
  onSnapshot,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  writeBatch,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  increment,
  arrayUnion,
  arrayRemove,
  Timestamp,
  serverTimestamp
};
