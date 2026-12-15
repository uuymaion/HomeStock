// 共用的彈出視窗：房間、傢俱（名稱、可以放東西、層格和層名）、盒子、地板大小、新增傢俱、移動。

import { useRef, useState } from 'preact/hooks';
import { BUILTIN_FURNITURE, FURNITURE_KINDS, hasStorage, type Box, type Cabinet, type FurnitureKind, type Placement, type Room } from '../index';
import { attempt, confirmDialog, go, NumInput, Sheet, store, Switch, useHome } from './core';
import { FurnitureThumb } from './furnitureArt';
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
      message: '房間裡的傢俱、盒子、牆和門會一起刪除；物品會保留，但變成「未指定位置」。',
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

// ───────── 傢俱：可以放東西（每層格數可以不同、層可以取名字） ─────────

export interface StorageValue {
  /** 每層幾格；空陣列＝不能放東西 */
  cols: number[];
  /** 每層名稱；null 或空白＝「第 N 層」 */
  names: (string | null)[];
}

const DEFAULT_STORAGE: StorageValue = { cols: [2, 2, 2], names: [null, null, null] };

/** 「可以放東西」開關＋層和格（含層名） */
export function StorageEditor(props: { value: StorageValue; onChange: (v: StorageValue) => void }) {
  const { cols, names } = props.value;
  const on = cols.length > 0;
  // 關掉再打開時，回到剛才的設定
  const last = useRef<StorageValue>(on ? props.value : DEFAULT_STORAGE);
  if (on) last.current = props.value;
  const set = (c: number[], n: (string | null)[]) => props.onChange({ cols: c, names: n });
  const setAt = (i: number, k: number) => set(cols.map((x, j) => (j === i ? Math.max(1, Math.min(20, k)) : x)), names);
  const nameAt = (i: number, v: string) => set(cols, cols.map((_, j) => (j === i ? v : (names[j] ?? null))));
  return (
    <div class="stack" style={{ gap: '8px' }}>
      <Switch checked={on} label="可以放東西" onChange={(v) => (v ? props.onChange(last.current) : set([], []))} />
      {on && (
        <div class="field">
          <span class="field-label">層和格（層名可以自己取，空白就是「第 N 層」）</span>
          <div class="stack" style={{ gap: '6px' }}>
            {cols.map((n, i) => (
              <div class="row shelf-row" key={i}>
                <input
                  class="input grow"
                  value={names[i] ?? ''}
                  placeholder={`第 ${i + 1} 層`}
                  maxLength={20}
                  aria-label={`第 ${i + 1} 層的名稱`}
                  onInput={(e) => nameAt(i, (e.target as HTMLInputElement).value)}
                />
                <div class="stepper">
                  <button type="button" aria-label={`第 ${i + 1} 層減少一格`} onClick={() => setAt(i, n - 1)} disabled={n <= 1}>
                    <Icon name="minus" size="sm" />
                  </button>
                  <span class="val">{n}</span>
                  <button type="button" aria-label={`第 ${i + 1} 層增加一格`} onClick={() => setAt(i, n + 1)}>
                    <Icon name="plus" size="sm" />
                  </button>
                </div>
                <span class="muted small">格</span>
              </div>
            ))}
            <div class="row">
              <button type="button" class="btn small" onClick={() => set([...cols, cols[cols.length - 1] ?? 1], [...names, null])} disabled={cols.length >= 20}>
                <Icon name="plus" size="sm" />
                加一層
              </button>
              <button type="button" class="btn small ghost" onClick={() => set(cols.slice(0, -1), names.slice(0, cols.length - 1))} disabled={cols.length <= 1}>
                <Icon name="minus" size="sm" />
                移除最後一層
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 選外觀：每種傢俱的小圖 */
export function KindPicker(props: { value: FurnitureKind; onChange: (k: FurnitureKind) => void }) {
  return (
    <div class="kind-grid" role="radiogroup" aria-label="外觀">
      {FURNITURE_KINDS.map((k) => (
        <button type="button" key={k} role="radio" aria-checked={props.value === k} class={props.value === k ? 'on' : ''} onClick={() => props.onChange(k)}>
          <FurnitureThumb kind={k} w={BUILTIN_FURNITURE[k].w} h={BUILTIN_FURNITURE[k].h} size={30} />
          <span>{BUILTIN_FURNITURE[k].name}</span>
        </button>
      ))}
    </div>
  );
}

/** 編輯一件傢俱：名稱、外觀、房間、可以放東西 */
export function FurnitureSheet(props: { cabinet: Cabinet; onClose: () => void }) {
  const c = props.cabinet;
  const state = useHome();
  const [name, setName] = useState(c.name);
  const [kind, setKind] = useState<FurnitureKind>(c.kind);
  const [storage, setStorage] = useState<StorageValue>({ cols: c.shelfCols, names: c.shelfNames });
  const [roomId, setRoomId] = useState(c.roomId);
  const [err, setErr] = useState('');
  const cols = storage.cols;
  const inside = store.itemCountInCabinet(c.id) + state.boxes.filter((b) => b.cabinetId === c.id).length;
  const turningOff = hasStorage(c) && cols.length === 0;
  const shrinking = !turningOff && hasStorage(c) && (cols.length < c.shelfCols.length || cols.some((n, i) => n < (c.shelfCols[i] ?? 0)));

  const save = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入名稱');
    if (turningOff && inside > 0) {
      const ok = await confirmDialog(`「${c.name}」不再放東西？`, { message: `裡面的 ${inside} 樣東西會移到同一個房間的地上。`, ok: '確定' });
      if (!ok) return;
    }
    const ok = attempt(() => {
      store.updateCabinet(c.id, { name, kind, shelfCols: cols, shelfNames: storage.names });
      if (roomId !== c.roomId) store.moveCabinet(c.id, roomId);
    }, '已儲存');
    if (ok) props.onClose();
  };
  const remove = async () => {
    if (inside > 0) {
      const ok = await confirmDialog(`刪除「${c.name}」？`, { message: '裡面的盒子和物品會留在同一個房間的地上。', ok: '刪除', danger: true });
      if (!ok) return;
    }
    if (attempt(() => store.deleteCabinet(c.id), `已移除「${c.name}」`)) {
      props.onClose();
      if (location.hash.startsWith('#/cabinet/')) go(`/map/${c.roomId}`, true);
    }
  };

  return (
    <Sheet title="編輯傢俱" onClose={props.onClose}>
      <form onSubmit={save} class="stack">
        <div class="field">
          <label for="cab-name">名稱</label>
          <input id="cab-name" class={`input ${err ? 'invalid' : ''}`} value={name} placeholder={`例如：媽媽的${BUILTIN_FURNITURE[kind].name}`} maxLength={50} onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
          <span class="hint">
            種類：{BUILTIN_FURNITURE[c.kind].name}（{c.w} × {c.h} 格）
          </span>
        </div>
        <StorageEditor value={storage} onChange={setStorage} />
        {turningOff && inside > 0 && <span class="hint" style={{ color: 'var(--orange)' }}>關掉後，裡面的 {inside} 樣東西會移到房間地上。</span>}
        {shrinking && <span class="hint" style={{ color: 'var(--orange)' }}>格子變少時，多出來那幾格的東西會移到最接近的格子。</span>}
        <details class="more">
          <summary>外觀和房間</summary>
          <div class="stack" style={{ marginTop: '10px' }}>
            <div class="field">
              <span class="field-label">外觀</span>
              <KindPicker value={kind} onChange={setKind} />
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
              {roomId !== c.roomId && <span class="hint">搬到另一個房間時，裡面的盒子和物品會跟著走。</span>}
            </div>
          </div>
        </details>
        <div class="sheet-actions">
          <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>
            <Icon name="trash" size="sm" />
            刪除
          </button>
          <button type="button" class="btn" onClick={props.onClose}>
            取消
          </button>
          <button class="btn primary" type="submit">
            儲存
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

/** 移動盒子：選房間（放地上）或傢俱的某一格；裡面的物品跟著走 */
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
          <span class="field-label">放進哪件傢俱</span>
          <div class="chips wrap">
            <button class={`chip ${!cabId ? 'on' : ''}`} onClick={() => setCabId(null)}>
              直接放在地上
            </button>
            {store.storageIn(roomId).map((c) => (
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
  const add = (kind: FurnitureKind | { templateId: string }) => {
    let id = '';
    if (attempt(() => (id = store.addFurniture(props.roomId, kind)), '已放上地圖，拖曳可以移動；點一下可以改名稱和收納')) {
      props.onAdded?.(id);
      props.onClose();
    }
  };
  return (
    <Sheet title="新增傢俱" onClose={props.onClose}>
      <div class="stack">
        <div class="field">
          <span class="field-label">內建（綠點＝可以放東西）</span>
          <div class="kind-grid">
            {FURNITURE_KINDS.map((k) => {
              const b = BUILTIN_FURNITURE[k];
              return (
                <button type="button" key={k} onClick={() => add(k)}>
                  <FurnitureThumb kind={k} w={b.w} h={b.h} size={30} />
                  <span>
                    {b.name}
                    {b.shelfCols.length > 0 && <i class="dot" aria-label="可以放東西" />}
                  </span>
                  <span class="small muted">
                    {b.w}×{b.h}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div class="field">
          <span class="field-label">自訂（全家共用的樣板）</span>
          {state.furnitureTemplates.length === 0 ? (
            <span class="small muted">還沒有自訂傢俱。</span>
          ) : (
            <div class="kind-grid">
              {state.furnitureTemplates.map((t) => (
                <button type="button" key={t.id} onClick={() => add({ templateId: t.id })}>
                  <FurnitureThumb kind={t.kind} w={t.w} h={t.h} size={30} />
                  <span class="ellipsis" style={{ maxWidth: '100%' }}>
                    {t.name}
                    {t.shelfCols.length > 0 && <i class="dot" aria-label="可以放東西" />}
                  </span>
                  <span class="small muted">
                    {t.w}×{t.h}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <span class="small muted">放上地圖後點一下，可以改名稱（例如「媽媽的床」）、打開或關掉「可以放東西」。</span>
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
