// 共用的彈出視窗：房間、櫃子（層格）、盒子、地板大小、新增傢俱、移動。

import { useState } from 'preact/hooks';
import { BUILTIN_FURNITURE, type Box, type Cabinet, type Placement, type Room } from '../index';
import { attempt, confirmDialog, go, NumInput, Sheet, store, useHome } from './core';
import { Icon } from './icons';
import { SlotGrid } from './SlotGrid';

// ───────── 房間 ─────────

export function RoomSheet(props: { room?: Room; onClose: () => void; onSaved?: (id: string) => void }) {
  const r = props.room;
  const uid = store.getState().uid;
  const [name, setName] = useState(r?.name ?? '');
  const [shared, setShared] = useState(r?.shared ?? true);
  const [err, setErr] = useState('');
  const isOwner = !r || r.ownerUid === uid;

  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入房間名稱');
    const ok = attempt(() => {
      if (r) store.updateRoom(r.id, { name, shared });
      else props.onSaved?.(store.addRoom({ name, shared }));
    }, r ? '已儲存' : `已新增「${name.trim()}」`);
    if (ok) props.onClose();
  };
  const remove = async () => {
    if (!r) return;
    const ok = await confirmDialog(`刪除「${r.name}」？`, {
      message: '房間裡的櫃子、盒子、傢俱、牆和門會一起刪除；物品會保留，但變成「未指定位置」。',
      ok: '刪除房間',
      danger: true,
    });
    if (ok && attempt(() => store.deleteRoom(r.id), '已刪除房間')) {
      props.onClose();
      go('/locations', true);
    }
  };

  return (
    <Sheet title={r ? '編輯房間' : '新增房間'} onClose={props.onClose}>
      <form onSubmit={save} class="stack">
        <div class="field">
          <label for="room-name">房間名稱</label>
          <input id="room-name" class={`input ${err ? 'invalid' : ''}`} value={name} autoFocus placeholder="例如：浴室" maxLength={50} onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="field">
          <span class="field-label">誰看得到</span>
          <div class="seg">
            <button type="button" class={shared ? 'on' : ''} onClick={() => isOwner && setShared(true)} disabled={!isOwner}>
              <Icon name="users" size="sm" />
              全家共用
            </button>
            <button type="button" class={!shared ? 'on' : ''} onClick={() => isOwner && setShared(false)} disabled={!isOwner}>
              <Icon name="lock" size="sm" />
              私人
            </button>
          </div>
          <span class="hint">
            {!isOwner ? '只有建立這個房間的人可以切換共用或私人。' : shared ? '全家都看得到這個房間和裡面的東西。' : '只有你看得到這個房間和裡面的東西。'}
          </span>
        </div>
        <div class="sheet-actions">
          {r && (
            <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>
              <Icon name="trash" size="sm" />
              刪除
            </button>
          )}
          <button type="button" class="btn" onClick={props.onClose}>
            取消
          </button>
          <button class="btn primary" type="submit">
            {r ? '儲存' : '新增'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function RoomSizeSheet(props: { room: Room; onClose: () => void }) {
  const min = store.minRoomSize(props.room.id);
  const [w, setW] = useState<number | null>(props.room.gridW);
  const [h, setH] = useState<number | null>(props.room.gridH);
  const bad = (v: number | null, m: number) => v == null || v < m || v > 50;
  const save = () => {
    if (bad(w, min.w) || bad(h, min.h)) return;
    if (attempt(() => store.updateRoom(props.room.id, { gridW: w!, gridH: h! }), '已調整地板大小')) props.onClose();
  };
  return (
    <Sheet title="地板大小" onClose={props.onClose}>
      <div class="row wrap">
        <span>寬</span>
        <NumInput value={w} min={1} onChange={setW} invalid={bad(w, min.w)} />
        <span>×</span>
        <span>長</span>
        <NumInput value={h} min={1} onChange={setH} invalid={bad(h, min.h)} />
        <span class="muted">格</span>
      </div>
      <p class="small muted">
        最小 {min.w} × {min.h}（不能把已經擺好的東西擠出去），最大 50 × 50。
      </p>
      <div class="sheet-actions">
        <button class="btn" onClick={props.onClose}>
          取消
        </button>
        <button class="btn primary" onClick={save} disabled={bad(w, min.w) || bad(h, min.h)}>
          儲存
        </button>
      </div>
    </Sheet>
  );
}

// ───────── 櫃子（每層格數可以不同） ─────────

export function ShelfEditor(props: { value: number[]; onChange: (v: number[]) => void }) {
  const v = props.value;
  const setAt = (i: number, n: number) => props.onChange(v.map((x, j) => (j === i ? Math.max(1, Math.min(20, n)) : x)));
  return (
    <div class="stack" style={{ gap: '6px' }}>
      {v.map((n, i) => (
        <div class="row" key={i}>
          <span style={{ width: '64px' }} class="muted">
            第 {i + 1} 層
          </span>
          <div class="stepper">
            <button type="button" aria-label={`第 ${i + 1} 層減少一格`} onClick={() => setAt(i, n - 1)} disabled={n <= 1}>
              <Icon name="minus" size="sm" />
            </button>
            <span class="val">{n}</span>
            <button type="button" aria-label={`第 ${i + 1} 層增加一格`} onClick={() => setAt(i, n + 1)}>
              <Icon name="plus" size="sm" />
            </button>
          </div>
          <span class="muted">格</span>
        </div>
      ))}
      <div class="row">
        <button type="button" class="btn small" onClick={() => props.onChange([...v, v[v.length - 1] ?? 1])} disabled={v.length >= 20}>
          <Icon name="plus" size="sm" />
          加一層
        </button>
        <button type="button" class="btn small ghost" onClick={() => props.onChange(v.slice(0, -1))} disabled={v.length <= 1}>
          <Icon name="minus" size="sm" />
          移除最後一層
        </button>
      </div>
    </div>
  );
}

export function CabinetSheet(props: { roomId?: string; cabinet?: Cabinet; onClose: () => void }) {
  const c = props.cabinet;
  const state = useHome();
  const [name, setName] = useState(c?.name ?? '');
  const [cols, setCols] = useState<number[]>(c?.shelfCols ?? [2, 2, 2]);
  const [roomId, setRoomId] = useState(c?.roomId ?? props.roomId ?? state.rooms[0]?.id ?? '');
  const [err, setErr] = useState('');
  const shrinking = c && (cols.length < c.shelfCols.length || cols.some((n, i) => n < (c.shelfCols[i] ?? 0)));

  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入櫃子名稱');
    const ok = attempt(() => {
      if (c) {
        store.updateCabinet(c.id, { name, shelfCols: cols });
        if (roomId !== c.roomId) store.moveCabinet(c.id, roomId);
      } else store.addCabinet({ roomId, name, shelfCols: cols });
    }, c ? '已儲存' : `已新增「${name.trim()}」`);
    if (ok) props.onClose();
  };
  const remove = async () => {
    if (!c) return;
    const ok = await confirmDialog(`刪除「${c.name}」？`, { message: '裡面的盒子和物品會留在同一個房間的地上。', ok: '刪除櫃子', danger: true });
    if (ok && attempt(() => store.deleteCabinet(c.id), '已刪除櫃子')) {
      props.onClose();
      go(`/locations/room/${c.roomId}`, true);
    }
  };

  return (
    <Sheet title={c ? '編輯櫃子' : '新增櫃子'} onClose={props.onClose}>
      <form onSubmit={save} class="stack">
        <div class="field">
          <label for="cab-name">櫃子名稱</label>
          <input id="cab-name" class={`input ${err ? 'invalid' : ''}`} value={name} autoFocus={!c} placeholder="例如：鏡櫃" maxLength={50} onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="field">
          <label for="cab-room">房間</label>
          <select id="cab-room" class="input" value={roomId} onChange={(e) => setRoomId((e.target as HTMLSelectElement).value)}>
            {state.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.shared ? '' : '（私人）'}
              </option>
            ))}
          </select>
          {c && roomId !== c.roomId && <span class="hint">搬到另一個房間時，裡面的盒子和物品會跟著走。</span>}
        </div>
        <div class="field">
          <span class="field-label">層和格（每層格數可以不同）</span>
          <ShelfEditor value={cols} onChange={setCols} />
          {shrinking && <span class="hint" style={{ color: 'var(--orange)' }}>格子變少時，多出來那幾格的東西會移到最接近的格子。</span>}
        </div>
        <div class="sheet-actions">
          {c && (
            <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>
              <Icon name="trash" size="sm" />
              刪除
            </button>
          )}
          <button type="button" class="btn" onClick={props.onClose}>
            取消
          </button>
          <button class="btn primary" type="submit" disabled={!roomId}>
            {c ? '儲存' : '新增'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

// ───────── 盒子 ─────────

export function BoxSheet(props: { box?: Box; placement?: Partial<Placement>; onClose: () => void }) {
  const b = props.box;
  const [name, setName] = useState(b?.name ?? '');
  const [err, setErr] = useState('');
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入盒子名稱');
    const ok = attempt(() => (b ? store.renameBox(b.id, name) : store.addBox({ name, placement: props.placement ?? {} })), b ? '已儲存' : `已新增盒子「${name.trim()}」`);
    if (ok) props.onClose();
  };
  const remove = async () => {
    if (!b) return;
    const ok = await confirmDialog(`刪除盒子「${b.name}」？`, { message: '盒子裡的物品會改成放在盒子原本的位置。', ok: '刪除盒子', danger: true });
    if (ok && attempt(() => store.deleteBox(b.id), '已刪除盒子')) props.onClose();
  };
  return (
    <Sheet title={b ? '編輯盒子' : '新增盒子'} onClose={props.onClose}>
      <form onSubmit={save} class="stack">
        {!b && <span class="small muted">放在：{store.placementText(props.placement ?? {}) ?? '—'}</span>}
        <div class="field">
          <label for="box-name">盒子名稱</label>
          <input id="box-name" class={`input ${err ? 'invalid' : ''}`} value={name} autoFocus placeholder="例如：藥盒" maxLength={50} onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="sheet-actions">
          {b && (
            <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>
              <Icon name="trash" size="sm" />
              刪除
            </button>
          )}
          <button type="button" class="btn" onClick={props.onClose}>
            取消
          </button>
          <button class="btn primary" type="submit">
            {b ? '儲存' : '新增'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/** 移動盒子：選房間（放地上）或櫃子的某一格；裡面的物品跟著走 */
export function MoveBoxSheet(props: { box: Box; onClose: () => void }) {
  const state = useHome();
  const [roomId, setRoomId] = useState(props.box.roomId);
  const [cabId, setCabId] = useState<string | null>(props.box.cabinetId);
  const cab = cabId ? store.cabinet(cabId) : null;
  const move = (p: Partial<Placement>) => {
    if (attempt(() => store.moveBox(props.box.id, p), '已移動盒子，裡面的東西也跟著移過去了')) props.onClose();
  };
  return (
    <Sheet title={`移動「${props.box.name}」`} onClose={props.onClose}>
      <div class="stack">
        <div class="field">
          <span class="field-label">房間</span>
          <div class="chips wrap">
            {state.rooms.map((r) => (
              <button key={r.id} class={`chip ${roomId === r.id ? 'on' : ''}`} onClick={() => (setRoomId(r.id), setCabId(null))}>
                {r.name}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label">櫃子</span>
          <div class="chips wrap">
            <button class={`chip ${!cabId ? 'on' : ''}`} onClick={() => setCabId(null)}>
              直接放在地上
            </button>
            {store.cabinetsIn(roomId).map((c) => (
              <button key={c.id} class={`chip ${cabId === c.id ? 'on' : ''}`} onClick={() => setCabId(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
        {cab ? (
          <div class="field">
            <span class="field-label">點格子移過去</span>
            <SlotGrid cabinet={cab} onSlot={(shelf, slot) => move({ cabinetId: cab.id, shelf, slot })} />
          </div>
        ) : (
          <div class="sheet-actions">
            <button class="btn primary" onClick={() => move({ roomId })}>
              移到{store.room(roomId)?.name}的地上
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ───────── 傢俱 ─────────

export function AddFurnitureSheet(props: { roomId: string; onClose: () => void; onAdded?: (id: string) => void }) {
  const state = useHome();
  const add = (kind: 'table' | 'bed' | 'chair' | { templateId: string }) => {
    let id = '';
    if (attempt(() => (id = store.addFurniture(props.roomId, kind)), '已放上地圖，拖曳可以移動')) {
      props.onAdded?.(id);
      props.onClose();
    }
  };
  const builtinIcon = { table: 'table', bed: 'bed', chair: 'chair' } as const;
  return (
    <Sheet title="新增傢俱" onClose={props.onClose}>
      <div class="stack">
        <div class="field">
          <span class="field-label">內建</span>
          <div class="chips wrap">
            {(Object.keys(BUILTIN_FURNITURE) as ('table' | 'bed' | 'chair')[]).map((k) => (
              <button key={k} class="chip" onClick={() => add(k)}>
                <Icon name={builtinIcon[k]} size="sm" />
                {BUILTIN_FURNITURE[k].name}
                <span class="small">
                  {BUILTIN_FURNITURE[k].w}×{BUILTIN_FURNITURE[k].h}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label">自訂（全家共用的樣板）</span>
          {state.furnitureTemplates.length === 0 ? (
            <span class="small muted">還沒有自訂傢俱。</span>
          ) : (
            <div class="chips wrap">
              {state.furnitureTemplates.map((t) => (
                <button key={t.id} class="chip" onClick={() => add({ templateId: t.id })}>
                  <Icon name={t.icon} size="sm" />
                  {t.name}
                  <span class="small">
                    {t.w}×{t.h}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div class="sheet-actions">
        <button class="btn" onClick={() => (props.onClose(), go('/furniture'))}>
          <Icon name="settings" size="sm" />
          管理自訂傢俱
        </button>
        <button class="btn primary" onClick={() => (props.onClose(), go('/furniture?new=1'))}>
          <Icon name="plus" size="sm" />
          新增自訂傢俱
        </button>
      </div>
    </Sheet>
  );
}
