// 地圖頁：上方切換「地圖／位置清單」；房間分頁；檢視／編輯。
// 編輯工具：移動（拖曳、調大小、旋轉、刪除）、畫牆、畫門。目前模式用顏色條明確標示。

import { useEffect, useState } from 'preact/hooks';
import { footprint, hasStorage, type Cabinet, type Room, type Rotation } from '../../index';
import { attempt, confirmDialog, Empty, go, PrivateLabel, store, toast, useHome } from '../core';
import { Icon } from '../icons';
import { FurnitureThumb } from '../furnitureArt';
import { RoomMap, type MapTool, type PieceRef } from '../RoomMap';
import { AddFurnitureSheet, FurnitureSheet, RoomSheet, RoomSizeSheet } from '../sheets';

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
  move: '移動模式：拖曳傢俱，會自動對齊格子；點一下可以改名稱、收納、大小、旋轉或刪除。',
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
  const [sheet, setSheet] = useState<null | 'room' | 'editRoom' | 'furniture' | 'size' | { cabinet: Cabinet }>(null);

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

  // 鍵盤：Q 逆時針轉 90°、R 順時針轉 90°；W A S D 往上、左、下、右移一格
  useEffect(() => {
    if (!editing || tool !== 'move' || !selected || sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const key = e.key.toLowerCase();
      const moves: Record<string, [number, number]> = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0] };
      if (key === 'q' || key === 'r') {
        e.preventDefault();
        attempt(() => store.rotateCabinet(selected.id, key === 'r' ? 1 : -1));
      } else if (moves[key]) {
        e.preventDefault();
        attempt(() => store.nudgeCabinet(selected.id, ...moves[key]));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, tool, selected?.id, sheet]);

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
        <Empty icon="room" text="還沒有房間。先新增一個房間，再把傢俱擺上去。">
          <button class="btn primary" onClick={() => setSheet('room')}>
            <Icon name="plus" size="sm" />
            新增房間
          </button>
        </Empty>
        {sheet === 'room' && <RoomSheet onClose={() => setSheet(null)} onSaved={(id) => go(`/map/${id}`, true)} />}
      </div>
    );

  const pieces = store.cabinetsIn(room.id);
  const isEmpty = pieces.length === 0 && store.edgesIn(room.id).length === 0;
  const selPiece = selected ? store.cabinet(selected.id) : undefined;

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
            {/* 手機和窄螢幕：側邊面板在地圖下面，新增傢俱放到上面比較好找 */}
            <button class="btn narrow-only" onClick={() => setSheet('furniture')}>
              <Icon name="plus" size="sm" />
              傢俱
            </button>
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
          {tool === 'move' && <span class="mouse-only" style={{ display: 'inline' }}>鍵盤：選好傢俱後按 Q／R 轉 90°，W A S D 移一格。</span>}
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
              地圖是空的。{editing ? '用「新增傢俱」把櫃子、床、桌子擺上去，或切到「畫牆」把牆畫出來。' : '按「編輯地圖」開始擺放傢俱。'}
            </p>
          )}
        </div>

        <aside class="side-panel stack">
          {editing && selPiece ? (
            <PieceEditor key={selPiece.id} room={room} piece={selPiece} onDone={() => setSelected(null)} onEdit={() => setSheet({ cabinet: selPiece })} />
          ) : editing ? (
            <>
              <div class="section-head" style={{ padding: 0 }}>
                <h2>新增到 {room.name}</h2>
              </div>
              <button class="btn block primary" onClick={() => setSheet('furniture')}>
                <Icon name="plus" size="sm" />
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
              <p class="small muted">櫃子、層架和打開「可以放東西」的傢俱可以放物品，右上角的數字是裡面有幾個；其他的只是擺設。</p>
            </>
          ) : (
            <RoomSummary room={room} />
          )}
        </aside>
      </div>

      {sheet === 'room' && <RoomSheet onClose={() => setSheet(null)} onSaved={(id) => go(`/map/${id}`, true)} />}
      {sheet === 'editRoom' && <RoomSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'size' && <RoomSizeSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'furniture' && <AddFurnitureSheet roomId={room.id} onClose={() => setSheet(null)} onAdded={(id) => (setTool('move'), setSelected({ id }))} />}
      {sheet && typeof sheet === 'object' && <FurnitureSheet cabinet={sheet.cabinet} onClose={() => setSheet(null)} />}
    </div>
  );
}

function RoomSummary({ room }: { room: Room }) {
  const cabinets = store.storageIn(room.id);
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
        <span class="small muted">這個房間還沒有可以放東西的傢俱。</span>
      ) : (
        <ul class="list">
          {cabinets.map((c) => (
            <li key={c.id} class="list-row compact" onClick={() => go(`/cabinet/${c.id}`)}>
              <FurnitureThumb kind={c.kind} w={c.w} h={c.h} />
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
      <p class="small muted">點地圖上有數字的傢俱可以看裡面放了什麼。</p>
    </>
  );
}

/** 選到的傢俱：名稱與收納、大小、旋轉、刪除 */
function PieceEditor(props: { room: Room; piece: Cabinet; onDone: () => void; onEdit: () => void }) {
  const { room, piece } = props;
  const name = piece.name;
  const storage = hasStorage(piece);
  const apply = (next: { w: number; h: number; rotation: Rotation }) => {
    const layout = { x: piece.x, y: piece.y, ...next };
    if (next.w < 1 || next.h < 1 || next.w > 50 || next.h > 50) return;
    if (!store.canPlace(room.id, footprint(layout), piece.id)) {
      toast('這樣會超出地板或和其他東西重疊', { error: true });
      return;
    }
    attempt(() => store.updateCabinetLayout(piece.id, layout));
  };
  const remove = async () => {
    const inside = store.itemCountInCabinet(piece.id) + store.getState().boxes.filter((b) => b.cabinetId === piece.id).length;
    if (inside > 0) {
      const ok = await confirmDialog(`刪除「${name}」？`, { message: '裡面的盒子和物品會留在同一個房間的地上。', ok: '刪除', danger: true });
      if (!ok) return;
    }
    if (attempt(() => store.deleteCabinet(piece.id), `已移除「${name}」`)) props.onDone();
  };
  const fp = footprint(piece);
  const Dim = (p: { label: string; k: 'w' | 'h' }) => (
    <div class="row">
      <span style={{ width: '28px' }} class="muted">
        {p.label}
      </span>
      <div class="stepper">
        <button aria-label={`${p.label}減少`} onClick={() => apply({ w: piece.w - (p.k === 'w' ? 1 : 0), h: piece.h - (p.k === 'h' ? 1 : 0), rotation: piece.rotation })} disabled={piece[p.k] <= 1}>
          <Icon name="minus" size="sm" />
        </button>
        <span class="val">{piece[p.k]}</span>
        <button aria-label={`${p.label}增加`} onClick={() => apply({ w: piece.w + (p.k === 'w' ? 1 : 0), h: piece.h + (p.k === 'h' ? 1 : 0), rotation: piece.rotation })}>
          <Icon name="plus" size="sm" />
        </button>
      </div>
      <span class="muted small">格</span>
    </div>
  );
  return (
    <>
      <div class="row">
        <FurnitureThumb kind={piece.kind} w={piece.w} h={piece.h} size={28} />
        <h2 class="grow ellipsis" style={{ fontSize: '16px', margin: 0 }}>
          {name}
        </h2>
        <button class="btn ghost icon-only small" onClick={props.onDone} aria-label="取消選取">
          <Icon name="x" size="sm" />
        </button>
      </div>
      <span class="small muted">
        {storage ? `可以放東西・${piece.shelfCols.length} 層` : '擺設'}・位置 ({piece.x}, {piece.y})・佔地 {fp.w} × {fp.h} 格{piece.rotation ? `・轉了 ${piece.rotation}°` : ''}
      </span>
      <Dim label="寬" k="w" />
      <Dim label="長" k="h" />
      <div class="row">
        <button class="btn grow" onClick={() => attempt(() => store.rotateCabinet(piece.id, -1))} aria-label="逆時針轉 90°">
          <Icon name="rotate" size="sm" class="flip-x" />
          逆時針<span class="mouse-only kbd">Q</span>
        </button>
        <button class="btn grow" onClick={() => attempt(() => store.rotateCabinet(piece.id, 1))} aria-label="順時針轉 90°">
          <Icon name="rotate" size="sm" />
          順時針<span class="mouse-only kbd">R</span>
        </button>
      </div>
      <span class="small muted mouse-only">W A S D：往上、左、下、右移一格</span>
      <button class="btn block" onClick={props.onEdit}>
        <Icon name="edit" size="sm" />
        名稱與收納
      </button>
      {storage && (
        <button class="btn block ghost" onClick={() => go(`/cabinet/${piece.id}`)}>
          <Icon name="box" size="sm" />
          看裡面的東西
        </button>
      )}
      <button class="btn block danger" onClick={remove}>
        <Icon name="trash" size="sm" />
        從地圖移除
      </button>
    </>
  );
}
