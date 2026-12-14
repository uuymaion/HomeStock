// 待採購：上方單行新增；手機右滑＝買好了（開編輯或新增表單）、左滑＝刪除（可復原）；
// 桌面（有滑鼠）直接顯示「買好了／刪除」按鈕。

import { useRef, useState } from 'preact/hooks';
import { normalizeName, type ShoppingEntry } from '../../index';
import { attempt, Empty, go, PageHead, PrivateLabel, Sheet, store, Thumb, toast, useHome } from '../core';
import { Icon } from '../icons';

const SWIPE = 84;

function bought(e: ShoppingEntry) {
  if (e.itemId && store.item(e.itemId)) go(`/item/${e.itemId}/edit?shopping=${e.id}`);
  else go(`/item/new?name=${encodeURIComponent(e.name)}&shopping=${e.id}`);
}

function remove(e: ShoppingEntry) {
  if (!attempt(() => store.deleteShopping(e.id))) return;
  toast(`已刪除「${e.name}」`, {
    action: { label: '復原', run: () => attempt(() => store.addShopping({ name: e.name, itemId: e.itemId && store.item(e.itemId) ? e.itemId : null, note: e.note })) },
  });
}

export function Shopping() {
  const state = useHome();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<ShoppingEntry | null>(null);
  const suggestions = store.restockSuggestions();

  const add = (ev: Event) => {
    ev.preventDefault();
    const name = text.trim();
    if (!name) return;
    const key = normalizeName(name).toLowerCase();
    const match = state.items.find((i) => normalizeName(i.name).toLowerCase() === key);
    if (match && store.shoppingFor(match.id).length) {
      toast(`「${match.name}」已經在清單裡了`);
      setText('');
      return;
    }
    if (attempt(() => store.addShopping(match ? { itemId: match.id } : { name }), match ? `已加入（對應家裡的「${match.name}」）` : undefined)) setText('');
  };

  return (
    <div>
      <PageHead title="待採購" />
      <form class="search" onSubmit={add} style={{ marginBottom: '14px' }}>
        <Icon name="plus" size="sm" />
        <input class="grow" value={text} maxLength={100} placeholder="新增要買的東西，按 Enter" aria-label="新增要買的東西" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        {text.trim() && (
          <button class="btn small primary" type="submit">
            加入
          </button>
        )}
      </form>

      {suggestions.length > 0 && (
        <div class="notice orange stack" style={{ alignItems: 'stretch', gap: '6px', marginBottom: '16px' }}>
          <span class="small">這些物品低於補貨門檻，要加入清單嗎？</span>
          {suggestions.map((i) => (
            <div class="row" key={i.id}>
              <span class="grow ellipsis">
                {i.name}
                <span class="muted small">
                  {' '}
                  剩 {i.quantity}・門檻 {i.restockThreshold}
                </span>
              </span>
              <button class="btn small" onClick={() => attempt(() => store.addShopping({ itemId: i.id }), '已加入待採購')}>
                <Icon name="plus" size="sm" />
                加入
              </button>
            </div>
          ))}
        </div>
      )}

      {state.shopping.length === 0 ? (
        <Empty icon="cart" text="待採購清單是空的。在上面輸入要買的東西，或在物品頁按「加入待採購」。" />
      ) : (
        <>
          <ul class="list">
            {state.shopping.map((e) => (
              <SwipeRow key={e.id} entry={e} onOpen={() => setEditing(e)} />
            ))}
          </ul>
          <p class="small muted touch-only">往右滑＝買好了（接著更新物品資料），往左滑＝刪除。</p>
        </>
      )}
      {editing && <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SwipeRow({ entry, onOpen }: { entry: ShoppingEntry; onOpen: () => void }) {
  const item = entry.itemId ? store.item(entry.itemId) : undefined;
  const [dx, setDx] = useState(0);
  const [moving, setMoving] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; locked: boolean | null } | null>(null);

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: null };
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (s.locked === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
      s.locked = Math.abs(mx) > Math.abs(my);
      if (s.locked) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (s.locked) {
      setMoving(true);
      setDx(mx);
    }
  };
  const up = () => {
    const s = start.current;
    start.current = null;
    setMoving(false);
    if (!s?.locked) return;
    if (dx > SWIPE) {
      setDx(0);
      bought(entry);
    } else if (dx < -SWIPE) {
      setDx(-window.innerWidth);
      setTimeout(() => remove(entry), 160);
    } else setDx(0);
  };

  return (
    <li class="swipe">
      {dx > 0 && (
        <div class="under left">
          <span class="row" style={{ gap: '6px' }}>
            <Icon name="check" size="sm" />
            {dx > SWIPE ? '放開：買好了' : '買好了'}
          </span>
        </div>
      )}
      {dx < 0 && (
        <div class="under right">
          <span class="row" style={{ gap: '6px' }}>
            {dx < -SWIPE ? '放開：刪除' : '刪除'}
            <Icon name="trash" size="sm" />
          </span>
        </div>
      )}
      <div
        class={`front ${moving ? 'moving' : ''}`}
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <Thumb item={item} size={34} />
        <button class="grow plain" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => !moving && dx === 0 && onOpen()}>
          <div class="title ellipsis" style={{ fontSize: '14.5px' }}>
            {entry.name} {!entry.shared && <PrivateLabel />}
          </div>
          <div class="sub ellipsis small muted">{entry.note ?? (item ? store.placementText(item) ?? '家裡有，未指定位置' : '家裡還沒有')}</div>
        </button>
        <div class="row mouse-only" style={{ gap: '6px' }}>
          <button class="btn small" onClick={() => bought(entry)}>
            <Icon name="check" size="sm" />
            買好了
          </button>
          <button class="btn small ghost icon-only" aria-label={`刪除${entry.name}`} onClick={() => remove(entry)}>
            <Icon name="trash" size="sm" />
          </button>
        </div>
      </div>
    </li>
  );
}

function EditEntrySheet({ entry, onClose }: { entry: ShoppingEntry; onClose: () => void }) {
  const [name, setName] = useState(entry.name);
  const [note, setNote] = useState(entry.note ?? '');
  const save = (e: Event) => {
    e.preventDefault();
    if (attempt(() => store.updateShopping(entry.id, { name, note: note || null }))) onClose();
  };
  return (
    <Sheet title="待採購項目" onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="sh-name">名稱</label>
          <input id="sh-name" class="input" value={name} maxLength={100} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="sh-note">備註</label>
          <input id="sh-note" class="input" value={note} maxLength={100} placeholder="例如：買大包裝、全聯比較便宜" onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
        </div>
        {entry.itemId && store.item(entry.itemId) && (
          <button type="button" class="btn ghost" onClick={() => (onClose(), go(`/item/${entry.itemId}`))}>
            <Icon name="box" size="sm" />
            看家裡的這個物品
          </button>
        )}
        <div class="sheet-actions">
          <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={() => (onClose(), remove(entry))}>
            <Icon name="trash" size="sm" />
            刪除
          </button>
          <button type="button" class="btn" onClick={() => (onClose(), bought(entry))}>
            <Icon name="check" size="sm" />
            買好了
          </button>
          <button class="btn primary" type="submit">
            儲存
          </button>
        </div>
      </form>
    </Sheet>
  );
}
