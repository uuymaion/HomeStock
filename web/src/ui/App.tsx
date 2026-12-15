// App 外框：啟動狀態、首次開啟、路由、導覽列（手機底部／桌面左側）。

import { useEffect } from 'preact/hooks';
import { ConfirmHost, go, store, toast, Toasts, useHome, useRoute, type Route } from './core';
import { FurnitureDefs } from './furnitureArt';
import { Icon } from './icons';
import { Home } from './screens/Home';
import { ItemDetail } from './screens/ItemDetail';
import { ItemForm } from './screens/ItemForm';
import { Welcome } from './screens/Welcome';
import { MapScreen } from './screens/MapScreen';
import { Locations, RoomDetail } from './screens/Locations';
import { CabinetScreen } from './screens/CabinetScreen';
import { BoxScreen } from './screens/BoxScreen';
import { FurnitureTemplates } from './screens/FurnitureTemplates';
import { Shopping } from './screens/Shopping';
import { Settings } from './screens/Settings';
import { TagManager } from './screens/TagManager';
import { FamilyScreen } from './screens/FamilyScreen';

let wired = false;
function wireStoreEvents() {
  if (wired) return;
  wired = true;
  store.onError((e) => toast(e.message, { error: true, ms: 6000 }));
  store.onRestockNeeded(({ item, quantity }) => {
    if (store.shoppingFor(item.id).length) return;
    toast(`「${item.name}」剩 ${quantity} 個，低於補貨門檻`, {
      ms: 8000,
      action: {
        label: '加入待採購',
        run: () => {
          store.addShopping({ itemId: item.id });
          toast('已加入待採購');
        },
      },
    });
  });
}

export function App() {
  const state = useHome();
  const route = useRoute();
  useEffect(() => {
    wireStoreEvents();
    store.start().catch(() => {});
  }, []);

  if (state.startError)
    return (
      <div class="welcome">
        <h1 class="logo">HomeStock</h1>
        <div class="notice" style={{ borderColor: 'var(--red)' }}>
          <Icon name="info" />
          <span>{state.startError}</span>
        </div>
        <p class="small muted">請確認網路連線後重新整理。</p>
        <button class="btn primary" onClick={() => location.reload()}>
          重新整理
        </button>
      </div>
    );

  if (!state.ready) return <Loading text="啟動中…" />;
  if (!state.familyId) return <Welcome />;
  if (!state.loaded) return <Loading text="讀取家裡的資料…" />;

  return (
    <div class="app">
      <FurnitureDefs />
      <Nav route={route} shoppingCount={state.shopping.length} />
      <main class="main">
        <Screen route={route} />
      </main>
      <Toasts />
      <ConfirmHost />
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div class="welcome">
      <h1 class="logo">
        Home<b style={{ color: 'var(--brand)' }}>Stock</b>
      </h1>
      <p class="muted">{text}</p>
      <Toasts />
    </div>
  );
}

const TABS = [
  { path: '/', label: '首頁', icon: 'home', match: (p: string) => p === '/' || p.startsWith('/item') },
  { path: '/map', label: '地圖', icon: 'map', match: (p: string) => /^\/(map|locations|cabinet|box|furniture)/.test(p) },
  { path: '/shopping', label: '待採購', icon: 'cart', match: (p: string) => p.startsWith('/shopping') },
  { path: '/settings', label: '設定', icon: 'settings', match: (p: string) => p.startsWith('/settings') },
] as const;

function Nav({ route, shoppingCount }: { route: Route; shoppingCount: number }) {
  return (
    <nav class="nav" aria-label="主選單">
      {TABS.map((t) => {
        const active = t.match(route.path);
        return (
          <a
            key={t.path}
            href={`#${t.path}`}
            class={active ? 'active' : ''}
            aria-current={active ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              if (route.path !== t.path || route.query.toString()) go(t.path);
            }}
          >
            <Icon name={t.icon} />
            {t.path === '/shopping' && shoppingCount > 0 && <span class="badge">{shoppingCount}</span>}
            <span>{t.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

function Screen({ route }: { route: Route }) {
  const [a, b, c] = route.parts;
  switch (a) {
    case undefined:
      return <Home />;
    case 'item':
      if (b === 'new') return <ItemForm key={'new' + route.query.toString()} query={route.query} />;
      if (b && c === 'edit') return <ItemForm key={b + !!store.item(b)} itemId={b} query={route.query} />;
      if (b) return <ItemDetail key={b} itemId={b} />;
      break;
    case 'map':
      return <MapScreen roomId={b ?? null} />;
    case 'locations':
      if (b === 'room' && c) return <RoomDetail key={c} roomId={c} />;
      return <Locations />;
    case 'cabinet':
      if (b) return <CabinetScreen key={b} cabinetId={b} query={route.query} />;
      break;
    case 'box':
      if (b) return <BoxScreen key={b} boxId={b} />;
      break;
    case 'furniture':
      return <FurnitureTemplates openNew={route.query.get('new') === '1'} />;
    case 'shopping':
      return <Shopping />;
    case 'settings':
      if (b === 'tags') return <TagManager />;
      if (b === 'family') return <FamilyScreen />;
      return <Settings />;
  }
  return <NotFound />;
}

function NotFound() {
  return (
    <div class="empty">
      <Icon name="info" />
      <div>找不到這個頁面，可能已經被刪除或你沒有權限看。</div>
      <button class="btn" onClick={() => go('/', true)}>
        回首頁
      </button>
    </div>
  );
}
