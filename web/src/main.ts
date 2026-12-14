// 暫時的入口：還沒有 UI，只顯示連線狀態，並在開發時把 store 掛到 window.homestock 方便從主控台測試。
// UI 設計好之後，把這裡換成真正的畫面。

import { createHomeStore, isFirebaseConfigured, registerPWA, type HomeState } from './index';

const app = document.getElementById('app')!;
app.style.cssText = 'font: 15px/1.6 system-ui, sans-serif; color: #e6e8ee; padding: 24px; white-space: pre-wrap';
document.body.style.cssText = 'margin: 0; background: #111318; min-height: 100vh';

registerPWA();

function show(text: string) {
  app.textContent = text;
}

if (!isFirebaseConfigured && import.meta.env.VITE_USE_EMULATOR !== 'true') {
  show('HomeStock\n\n尚未設定 Firebase：請把 web/.env.example 複製成 .env.local 並填入 firebaseConfig。');
} else {
  const store = createHomeStore();
  if (import.meta.env.DEV) (window as unknown as { homestock: typeof store }).homestock = store;
  const render = (s: HomeState) =>
    show(
      [
        'HomeStock（UI 設計中）',
        '',
        `登入：${s.ready ? s.uid : s.startError ?? '連線中…'}`,
        `家庭：${s.familyId ? `${s.family?.name ?? ''}（${s.familyId}）` : '尚未加入'}`,
        s.familyId ? `成員 ${s.members.length}・房間 ${s.rooms.length}・櫃子 ${s.cabinets.length}・盒子 ${s.boxes.length}・物品 ${s.items.length}` : '',
        s.hasPendingWrites ? '有資料尚未同步' : '',
      ].join('\n'),
    );
  store.subscribe(render);
  store.onError((e) => console.error(e));
  render(store.getState());
  store.start().catch(() => {});
}
