// Service worker 註冊：App 外殼離線快取、有新版本時自動更新。

import { registerSW } from 'virtual:pwa-register';

export interface PWAState {
  /** App 外殼已經快取好，可以離線開啟 */
  offlineReady: boolean;
  /** 是否從主畫面開啟（standalone） */
  standalone: boolean;
  online: boolean;
}

export const pwaState: PWAState = {
  offlineReady: false,
  standalone:
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true),
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
};

/** 在 App 啟動時呼叫一次。onChange 在離線可用、網路狀態改變時被呼叫 */
export function registerPWA(onChange?: (s: PWAState) => void) {
  const notify = () => onChange?.({ ...pwaState });
  registerSW({
    immediate: true,
    onOfflineReady() {
      pwaState.offlineReady = true;
      notify();
    },
  });
  window.addEventListener('online', () => {
    pwaState.online = true;
    notify();
  });
  window.addEventListener('offline', () => {
    pwaState.online = false;
    notify();
  });
}
