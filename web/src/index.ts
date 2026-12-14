// UI 端只要從這裡 import。
//
//   import { createHomeStore } from './src';
//   const store = createHomeStore();
//   await store.start();
//   store.subscribe((state) => render(state));

import { getFirebase } from './firebase';
import { HomeStore, type KeyValueStorage } from './store';

export * from './types';
export * from './logic';
export { HomeStore, HomeError } from './store';
export type { HomeState, HomeErrorCode, SearchOptions, RestockEvent, Rect, KeyValueStorage, HomeStoreOptions } from './store';
export { compressPhoto, photoUrl, bytesToBlob, MAX_PHOTOS_PER_ITEM, type CompressedPhoto } from './photos';
export { isFirebaseConfigured } from './firebase';
export { registerPWA, pwaState, type PWAState } from './pwa';

let shared: HomeStore | null = null;

/** 建立（或取得）整個 App 共用的 HomeStore */
export function createHomeStore(storage?: KeyValueStorage): HomeStore {
  if (!shared) {
    const { auth, db } = getFirebase();
    shared = new HomeStore({ auth, db, storage });
  }
  return shared;
}
