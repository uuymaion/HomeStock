// UI 端只要從這裡 import。
//
//   import { createHomeStore } from './src';
//   const store = createHomeStore();
//   await store.start();
//   store.subscribe((state) => render(state));

import { FakeAuth, FakeDb } from './fake/fakeDb';
import { seedDemoFamily } from './fake/seed';
import { dataMode, getFirebase } from './firebase';
import { HomeStore, type KeyValueStorage } from './store';

export * from './types';
export * from './logic';
export { HomeStore, HomeError } from './store';
export type { HomeState, HomeErrorCode, SearchOptions, RestockEvent, Rect, KeyValueStorage, HomeStoreOptions } from './store';
export { compressPhoto, photoUrl, bytesToBlob, MAX_PHOTOS_PER_ITEM, type CompressedPhoto } from './photos';
export { isFirebaseConfigured, dataMode, type DataMode } from './firebase';
export { DEMO_CODE, DEMO_PASSWORD } from './fake/seed';
export { BUILTIN_FURNITURE, FURNITURE_KINDS, footprint, toRotation } from './store';
export { registerPWA, pwaState, type PWAState } from './pwa';

let shared: HomeStore | null = null;
let demoDb: FakeDb | null = null;

/**
 * 建立（或取得）整個 App 共用的 HomeStore。
 * 示範模式（dataMode === 'demo'）用存在瀏覽器的假資料；正式模式連 Firebase。
 */
export function createHomeStore(storage?: KeyValueStorage): HomeStore {
  if (!shared) {
    if (dataMode === 'demo') {
      demoDb = new FakeDb();
      shared = new HomeStore({ auth: new FakeAuth(), db: demoDb, storage });
      void seedDemoFamily(demoDb);
    } else {
      const { auth, db } = getFirebase();
      shared = new HomeStore({ auth, db, storage });
    }
  }
  return shared;
}

/** 示範模式：清掉所有假資料，回到第一次開啟的狀態 */
export function resetDemoData() {
  if (!demoDb) return;
  shared?.stop();
  demoDb.reset();
  localStorage.clear();
  location.reload();
}
