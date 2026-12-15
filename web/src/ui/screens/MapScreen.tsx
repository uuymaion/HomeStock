// 地圖頁：上方切換「地圖／位置清單」；房間分頁；檢視／編輯。
// 編輯工具：移動（拖曳、調大小、旋轉、刪除）、畫牆、畫門。目前模式用顏色條明確標示。

import { useEffect, useState } from 'preact/hooks';
import { footprint, type Cabinet, type Furniture, type Room } from '../../index';
import { attempt, confirmDialog, Empty, go, PrivateLabel, store, toast, useHome } from '../core';
import { Icon } from '../icons';
import { furnitureLabel, RoomMap, type MapTool, type PieceRef } from '../RoomMap';
import { AddFurnitureSheet, CabinetSheet, RoomSheet, RoomSizeSheet } from '../sheets';

const LAST_ROOM_KEY = 'homestock.map.room';

export function ViewToggle({ current }: { current: 'map' | 'list' }) {
  return (
    <div class="seg" role="tablist" aria-label="檢視方式">
      <button role="tab" aria-selected={current === 'map'} class={current === 'map' ? 'on' : ''} onClick={() => current !== 'map' && go('/map', true)}>
        <Icon name="map" size="sm" />
        地圖
      </button>
      <button role="tab" aria-selected={current === 'list'} class={current === 'list' ? 'on' : ''} onClick={() => current !== 'list' && go('/locations', true)}>
        <Icon name="list" size="sm" />
        位置清單
      </button>
    </div>
  );
}

const TOOL_HINT: Record<MapTool, string> = {
  move: '移動模式：拖曳櫃子或傢俱，會自動對齊格子；點一下可以調整大小、旋轉或刪除。',
  wall: '畫牆模式：在格線交叉點之間拖曳，會自動拉直。點一下已經有的牆可以刪除。',
  door: '畫門模式：和畫牆一樣在交叉點之間拖曳（橘色）；畫在牆上會把那一段牆換成門。點一下已經有的門可以刪除。',
};

export function MapScreen({ roomId }: { roomId: string | null }) {
  const state = useHome();
  const rooms = state.rooms;
  const savedId = localStorage.getItem(LAST_ROOM_KEY);
  const room = rooms.find((r) => r.id === roomId) ?? rooms.find((r) => r.id === savedId) ?? rooms[0] ?? null;
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<MapTool>('move');
  const [selected, setSelected] = useState<PieceRef | null>(null);
  const [sheet, setSheet] = useState<null | 'room' | 'editRoom' | 'cabinet' | 'furniture' | 'size' | { cabinet: Cabinet }>(null);

  useEffect(() => {
    if (room) localStorage.setItem(LAST_ROOM_KEY, room.id);
    setSelected(null);
  }, [room?.id]);
  useEffect(() => {
    if (!editing) {
      setSelected(null);
      setTool('move');
    }
  }, [editing]);

  const header = (
    <div class="page-head">
      <h1 class="page-title grow">地圖</h1>
      <ViewToggle current="map" />
    </div>
  );

  if (!room)
    return (
      <div>
        {header}
        <Empty icon="room" text="還沒有房間。先新增一個房間，再把櫃子和傢俱擺上去。">
          <button class="btn primary" onClick={() => setSheet('room')}>
            <Icon name="plus" size="sm" />
            新增房間
          </button>
        </Empty>
        {sheet === 'room' && <RoomSheet onClose={() => setSheet(null)} onSaved={(id) => go(`/map/${id}`, true)} />}
      </div>
    );

  const cabinets = store.cabinetsIn(room.id);
  const furniture = store.furnitureIn(room.id);
  const isEmpty = cabinets.length === 0 && furniture.length === 0 && store.edgesIn(room.id).length === 0;
  const selCabinet = selected?.type === 'cabinet' ? store.cabinet(selected.id) : undefined;
  const selFurniture = selected?.type === 'furniture' ? state.furniture.find((f) => f.id === selected.id) : undefined;

  return (
    <div>
      {header}

      <div class="room-tabs" role="tablist" aria-label="房間">
        {rooms.map((r) => (
          <button key={r.id} role="tab" aria-selected={r.id === room.id} class={`chip ${r.id === room.id ? 'on' : ''}`} onClick={() => go(`/map/${r.id}`, true)}>
            {r.name}
            {!r.shared && <Icon name="lock" size="sm" />}
          </button>
        ))}
        <button class="chip" onClick={() => setSheet('room')} aria-label="新增房間">
          <Icon name="plus" size="sm" />
          房間
        </button>
      </div>

      <div class="map-toolbar">
        {editing ? (
          <>
            <div class="seg" role="radiogroup" aria-label="編輯工具">
              {(
                [
                  ['move', 'move', '移動'],
                  ['wall', 'wall', '畫牆'],
                  ['door', 'door', '畫門'],
                ] as const
              ).map(([t, icon, label]) => (
                <button key={t} role="radio" aria-checked={tool === t} class={tool === t ? 'on' : ''} onClick={() => (setTool(t), setSelected(null))}>
                  <Icon name={icon} size="sm" />
                  {label}
                </button>
              ))}
            </div>
            <span class="grow" />
            <button class="btn primary" onClick={() => setEditing(false)}>
              <Icon name="check" size="sm" />
              完成
            </button>
          </>
        ) : (
          <>
            <span class="muted small grow">
              {room.gridW} × {room.gridH} 格{!room.shared && <> ・<PrivateLabel /></>}
            </span>
            <button class="btn" onClick={() => setEditing(true)}>
              <Icon name="edit" size="sm" />
              編輯地圖
            </button>
          </>
        )}
      </div>

      {editing && (
        <div class="mode-hint" role="status" style={tool !== 'move' ? { borderColor: 'var(--brand)', background: 'var(--brand-bg)' } : undefined}>
          <b>{tool === 'move' ? '移動' : tool === 'wall' ? '畫牆中' : '畫門中'}</b>　{TOOL_HINT[tool]}
        </div>
      )}

      <div class="map-layout">
        <div>
          <RoomMap
            room={room}
            mode={editing ? 'edit' : 'view'}
            tool={tool}
            selected={selected}
            onSelect={setSelected}
            onCabinet={(c) => go(`/cabinet/${c.id}`)}
          />
          {isEmpty && (
            <p class="small muted" style={{ marginTop: '8px' }}>
              地圖是空的。{editing ? '用下方按鈕新增櫃子或傢俱，或切到「畫牆」把牆畫出來。' : '按「編輯地圖」開始擺放櫃子和傢俱。'}
            </p>
          )}
        </div>

        <aside class="side-panel stack">
          {editing && selCabinet ? (
            <PieceEditor key={selCabinet.id} room={room} piece={selCabinet} type="cabinet" onDone={() => setSelected(null)} onEditCabinet={() => setSheet({ cabinet: selCabinet })} />
          ) : editing && selFurniture ? (
            <PieceEditor key={selFurniture.id} room={room} piece={selFurniture} type="furniture" onDone={() => setSelected(null)} />
          ) : editing ? (
            <>
              <div class="section-head" style={{ padding: 0 }}>
                <h2>新增到 {room.name}</h2>
              </div>
              <button class="btn block" onClick={() => setSheet('cabinet')}>
                <Icon name="cabinet" size="sm" />
                新增櫃子
              </button>
              <button class="btn block" onClick={() => setSheet('furniture')}>
                <Icon name="sofa" size="sm" />
                新增傢俱
              </button>
              <button class="btn block ghost" onClick={() => setSheet('size')}>
                <Icon name="resize" size="sm" />
                地板大小（{room.gridW} × {room.gridH}）
              </button>
              <button class="btn block ghost" onClick={() => setSheet('editRoom')}>
                <Icon name="settings" size="sm" />
                房間名稱與共用
              </button>
              <p class="small muted">傢俱只是地圖上的擺設，不能放物品；物品要放在櫃子裡或房間地上。</p>
            </>
          ) : (
            <RoomSummary room={room} cabinets={cabinets} />
          )}
        </aside>
      </div>

      {sheet === 'room' && <RoomSheet onClose={() => setSheet(null)} onSaved={(id) => go(`/map/${id}`, true)} />}
      {sheet === 'editRoom' && <RoomSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'size' && <RoomSizeSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'cabinet' && <CabinetSheet roomId={room.id} onClose={() => setSheet(null)} />}
      {sheet === 'furniture' && <AddFurnitureSheet roomId={room.id} onClose={() => setSheet(null)} onAdded={(id) => (setTool('move'), setSelected({ type: 'furniture', id }))} />}
      {sheet && typeof sheet === 'object' && <CabinetSheet cabinet={sheet.cabinet} onClose={() => setSheet(null)} />}
    </div>
  );
}

function RoomSummary({ room, cabinets }: { room: Room; cabinets: Cabinet[] }) {
  const loose = store.looseItemsIn(room.id);
  const boxes = store.looseBoxesIn(room.id);
  return (
    <>
      <div class="row">
        <h2 class="grow" style={{ fontSize: '16px', margin: 0 }}>
          {room.name}
        </h2>
        {!room.shared && <PrivateLabel />}
      </div>
      {cabinets.length === 0 ? (
        <span class="small muted">這個房間還沒有櫃子。</span>
      ) : (
        <ul class="list">
          {cabinets.map((c) => (
            <li key={c.id} class="list-row compact" onClick={() => go(`/cabinet/${c.id}`)}>
              <Icon name="cabinet" size="sm" />
              <div class="grow ellipsis">{c.name}</div>
              <span class="small muted">{store.itemCountInCabinet(c.id)} 個</span>
              <Icon name="chevR" size="sm" class="chev" />
            </li>
          ))}
        </ul>
      )}
      <button class="btn block ghost" onClick={() => go(`/locations/room/${room.id}`)}>
        <Icon name="list" size="sm" />
        房間內容{loose.length + boxes.length ? `（地上 ${loose.length} 個${boxes.length ? `、${boxes.length} 盒` : ''}）` : ''}
      </button>
      <p class="small muted">點地圖上的櫃子可以看裡面放了什麼。</p>
    </>
  );
}

/** 選到的櫃子或傢俱：大小、旋轉、刪除 */
function PieceEditor(props: { room: Room; piece: Cabinet | Furniture; type: 'cabinet' | 'furniture'; onDone: () => void; onEditCabinet?: () => void }) {
  const { room, piece, type } = props;
  const name = type === 'cabinet' ? (piece as Cabinet).name : furnitureLabel(piece as Furniture);
  const apply = (next: { w: number; h: number; rotated: boolean }) => {
    const layout = { x: piece.x, y: piece.y, ...next };
    if (next.w < 1 || next.h < 1 || next.w > 50 || next.h > 50) return;
    if (!store.canPlace(room.id, footprint(layout), piece.id)) {
      toast('這樣會超出地板或和其他東西重疊', { error: true });
      return;
    }
    attempt(() => (type === 'cabinet' ? store.updateCabinetLayout(piece.id, layout) : store.updateFurnitureLayout(piece.id, layout)));
  };
  const remove = async () => {
    if (type === 'furniture') {
      if (attempt(() => store.deleteFurniture(piece.id), `已移除「${name}」`)) props.onDone();
      return;
    }
    const ok = await confirmDialog(`刪除櫃子「${name}」？`, { message: '裡面的盒子和物品會留在同一個房間的地上。', ok: '刪除櫃子', danger: true });
    if (ok && attempt(() => store.deleteCabinet(piece.id), '已刪除櫃子')) props.onDone();
  };
  const fp = footprint(piece);
  const Dim = (p: { label: string; k: 'w' | 'h' }) => (
    <div class="row">
      <span style={{ width: '28px' }} class="muted">
        {p.label}
      </span>
      <div class="stepper">
        <button aria-label={`${p.label}減少`} onClick={() => apply({ w: piece.w - (p.k === 'w' ? 1 : 0), h: piece.h - (p.k === 'h' ? 1 : 0), rotated: piece.rotated })} disabled={piece[p.k] <= 1}>
          <Icon name="minus" size="sm" />
        </button>
        <span class="val">{piece[p.k]}</span>
        <button aria-label={`${p.label}增加`} onClick={() => apply({ w: piece.w + (p.k === 'w' ? 1 : 0), h: piece.h + (p.k === 'h' ? 1 : 0), rotated: piece.rotated })}>
          <Icon name="plus" size="sm" />
        </button>
      </div>
      <span class="muted small">格</span>
    </div>
  );
  return (
    <>
      <div class="row">
        <Icon name={type === 'cabinet' ? 'cabinet' : ((piece as Furniture).icon ?? (piece as Furniture).kind)} size="sm" />
        <h2 class="grow ellipsis" style={{ fontSize: '16px', margin: 0 }}>
          {name}
        </h2>
        <button class="btn ghost icon-only small" onClick={props.onDone} aria-label="取消選取">
          <Icon name="x" size="sm" />
        </button>
      </div>
      <span class="small muted">
        位置 ({piece.x}, {piece.y})・佔地 {fp.w} × {fp.h} 格{piece.rotated ? '・已旋轉' : ''}
      </span>
      <Dim label="寬" k="w" />
      <Dim label="長" k="h" />
      <button class="btn block" onClick={() => apply({ w: piece.w, h: piece.h, rotated: !piece.rotated })}>
        <Icon name="rotate" size="sm" />
        旋轉 90°
      </button>
      {type === 'cabinet' && (
        <>
          <button class="btn block" onClick={props.onEditCabinet}>
            <Icon name="edit" size="sm" />
            名稱與層格
          </button>
          <button class="btn block ghost" onClick={() => go(`/cabinet/${piece.id}`)}>
            <Icon name="box" size="sm" />
            看裡面的東西
          </button>
        </>
      )}
      <button class="btn block danger" onClick={remove}>
        <Icon name="trash" size="sm" />
        {type === 'cabinet' ? '刪除櫃子' : '從地圖移除'}
      </button>
    </>
  );
}
