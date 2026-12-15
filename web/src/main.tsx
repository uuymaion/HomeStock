import { render } from 'preact';
import './ui/styles.css';
import { registerPWA } from './index';
import { App } from './ui/App';

// 有些環境（例如被嵌在別的網頁裡預覽）不能用 localStorage：改用只存在記憶體的版本，至少能操作
try {
  localStorage.setItem('homestock.probe', '1');
  localStorage.removeItem('homestock.probe');
} catch {
  const mem = new Map<string, string>();
  const fallback: Storage = {
    get length() {
      return mem.size;
    },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, String(v)),
    removeItem: (k) => void mem.delete(k),
    clear: () => mem.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fallback, configurable: true });
}

// 被嵌在別的網頁裡時不註冊 service worker（不允許，也用不到）
if (window.top === window) registerPWA();
render(<App />, document.getElementById('app')!);
