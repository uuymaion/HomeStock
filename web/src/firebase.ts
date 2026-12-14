// Firebase 初始化。設定值從 .env.local 讀（見 .env.example）。

import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const env = import.meta.env;

export const firebaseConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** .env.local 還沒填 Firebase 設定時為 false */
export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export type DataMode = 'demo' | 'firebase';

/**
 * 資料模式：
 * - demo：示範模式，假資料存在這台電腦的瀏覽器，不連網路
 * - firebase：正式模式，資料存在 Firebase，全家同步
 * 由 .env.local 的 VITE_DATA_MODE 決定；沒寫時，有填 Firebase 設定（或用模擬器）就用 firebase，否則用 demo。
 */
export const dataMode: DataMode = (() => {
  const v = env.VITE_DATA_MODE;
  if (v === 'demo' || v === 'firebase') return v;
  return isFirebaseConfigured || env.VITE_USE_EMULATOR === 'true' ? 'firebase' : 'demo';
})();

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: FirebaseHandles | null = null;

/**
 * 取得 Firebase。第一次呼叫時初始化：
 * - Firestore 開啟本機離線快取（IndexedDB），多個分頁共用；沒網路照常讀寫，連線後自動同步
 * - VITE_USE_EMULATOR=true 時連到本機模擬器（開發測試用）
 */
export function getFirebase(): FirebaseHandles {
  if (handles) return handles;
  const useEmulator = env.VITE_USE_EMULATOR === 'true';
  if (!isFirebaseConfigured && !useEmulator) {
    throw new Error('尚未設定 Firebase：請把 .env.example 複製成 .env.local 並填入 firebaseConfig');
  }
  const app = initializeApp(useEmulator && !isFirebaseConfigured ? { apiKey: 'demo', projectId: 'demo-homestock' } : firebaseConfig);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  handles = { app, auth, db };
  return handles;
}
