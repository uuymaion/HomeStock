// 網格地圖：木質俯視 2D 地板。地圖頁和「選位置」共用。
//
// 模式：
// - view：點櫃子 → onCabinet
// - pick：選位置用；點櫃子 → onCabinet，點空地板 → onFloor
// - edit：依工具 —— move：拖曳櫃子和傢俱（對齊格子、不能重疊），點一下選取；
//         wall／door：從格線交叉點拖到另一點畫（自動拉直），點一下已有的刪除。
//         門就是另一種顏色（橘色）的牆；畫在牆上時，那一段牆會換成門

import { useEffect, useRef, useState } from 'preact/hooks';
import { BUILTIN_FURNITURE, footprint, type Cabinet, type Furniture, type Rect, type Room } from '../index';
import { attempt, store } from './core';
import { Icon } from './icons';

export type MapTool = 'move' | 'wall' | 'door';
export type PieceRef = { type: 'cabinet' | 'furniture'; id: string };

interface Props {
  room: Room;
  mode: 'view' | 'edit' | 'pick';
  tool?: MapTool;
  selected?: PieceRef | null;
  onSelect?: (p: PieceRef | null) => void;
  onCabinet?: (c: Cabinet) => void;
  onFloor?: (x: number, y: number) => void;
  /** pick 模式：目前選到的櫃子或地板格 */
  pickedCabinetId?: string | null;
  pickedFloor?: { x: number; y: number } | null;
  compact?: boolean;
}

interface Drag {
  id: string;
  type: 'cabinet' | 'furniture';
  startX: number;
  startY: number;
  orig: Rect;
  rect: Rect;
  valid: boolean;
  moved: boolean;
}

interface WallDraft {
  x: number;
  y: number;
  horizontal: boolean;
  length: number;
}

const WALL_COLOR = '#e3dccf';
const DOOR_COLOR = '#d9a052';

const FURNITURE_ICON: Record<string, string> = { table: 'table', bed: 'bed', chair: 'chair' };

export function furnitureLabel(f: Furniture): string {
  return f.kind === 'custom' ? (f.name ?? '傢俱') : BUILTIN_FURNITURE[f.kind].name;
}

export function RoomMap(props: Props) {
  const { room, mode } = props;
  const tool = mode === 'edit' ? (props.tool ?? 'move') : null;
  const wrapRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState(40);
  const [userZoomed, setUserZoomed] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pending, setPending] = useState<Record<string, Rect>>({});
  const [draft, setDraft] = useState<WallDraft | null>(null);
  const wallStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // 依容器寬度自動調整格子大小（使用者按過縮放後就不再自動）
  useEffect(() => {
    const el = wrapRef.current;
    if (userZoomed || !el) return;
    const fit = () => {
      const w = el.clientWidth - 30;
      const max = props.compact ? 52 : 64;
      setCell(Math.max(30, Math.min(max, Math.floor(w / room.gridW))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [room.gridW, userZoomed, props.compact]);

  // 存檔後雲端還沒回來前，先顯示新位置
  const cabinets = store.cabinetsIn(room.id);
  const furniture = store.furnitureIn(room.id);
  const edges = store.edgesIn(room.id);
  useEffect(() => {
    if (!Object.keys(pending).length) return;
    const t = setTimeout(() => setPending({}), 1500);
    return () => clearTimeout(t);
  }, [pending]);

  const rectOf = (p: { id: string; x: number; y: number; w: number; h: number; rotated: boolean }) =>
    drag?.id === p.id ? drag.rect : (pending[p.id] ?? footprint(p));

  const local = (e: PointerEvent | MouseEvent) => {
    const r = boardRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / cell, y: (e.clientY - r.top) / cell };
  };

  // ── 拖曳櫃子／傢俱 ──
  const onPieceDown = (e: PointerEvent, type: 'cabinet' | 'furniture', p: Cabinet | Furniture) => {
    if (tool !== 'move') return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const orig = footprint(p);
    setDrag({ id: p.id, type, startX: e.clientX, startY: e.clientY, orig, rect: orig, valid: true, moved: false });
  };
  const onPieceMove = (e: PointerEvent) => {
    if (!drag) return;
    const dx = Math.round((e.clientX - drag.startX) / cell);
    const dy = Math.round((e.clientY - drag.startY) / cell);
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5;
    const rect = { ...drag.orig, x: drag.orig.x + dx, y: drag.orig.y + dy };
    setDrag({ ...drag, rect, moved, valid: store.canPlace(room.id, rect, drag.id) });
  };
  const onPieceUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) {
      props.onSelect?.({ type: d.type, id: d.id });
      return;
    }
    if (!d.valid || (d.rect.x === d.orig.x && d.rect.y === d.orig.y)) return;
    const src = d.type === 'cabinet' ? store.cabinet(d.id) : store.getState().furniture.find((f) => f.id === d.id);
    if (!src) return;
    const layout = { x: d.rect.x, y: d.rect.y, w: src.w, h: src.h, rotated: src.rotated };
    const ok = attempt(() => (d.type === 'cabinet' ? store.updateCabinetLayout(d.id, layout) : store.updateFurnitureLayout(d.id, layout)));
    if (ok) setPending({ ...pending, [d.id]: d.rect });
    props.onSelect?.({ type: d.type, id: d.id });
  };

  // ── 畫牆 ──
  const nearestPoint = (x: number, y: number) => ({
    x: Math.max(0, Math.min(room.gridW, Math.round(x))),
    y: Math.max(0, Math.min(room.gridH, Math.round(y))),
  });
  /** 離點最近的那一段格線（長 1 格） */
  const nearestSegment = (x: number, y: number) => {
    const toV = Math.abs(x - Math.round(x));
    const toH = Math.abs(y - Math.round(y));
    if (toV <= toH) {
      return { x: Math.max(0, Math.min(room.gridW, Math.round(x))), y: Math.max(0, Math.min(room.gridH - 1, Math.floor(y))), horizontal: false };
    }
    return { x: Math.max(0, Math.min(room.gridW - 1, Math.floor(x))), y: Math.max(0, Math.min(room.gridH, Math.round(y))), horizontal: true };
  };

  const onBoardDown = (e: PointerEvent) => {
    if (tool !== 'wall' && tool !== 'door') return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    const s = nearestPoint(p.x, p.y);
    wallStart.current = { ...s, px: e.clientX, py: e.clientY };
  };
  const onBoardMove = (e: PointerEvent) => {
    if ((tool !== 'wall' && tool !== 'door') || !wallStart.current) return;
    const s = wallStart.current;
    const p = local(e);
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const ex = Math.max(0, Math.min(room.gridW, s.x + Math.round(dx)));
      setDraft(ex === s.x ? null : { x: Math.min(s.x, ex), y: s.y, horizontal: true, length: Math.abs(ex - s.x) });
    } else {
      const ey = Math.max(0, Math.min(room.gridH, s.y + Math.round(dy)));
      setDraft(ey === s.y ? null : { x: s.x, y: Math.min(s.y, ey), horizontal: false, length: Math.abs(ey - s.y) });
    }
  };
  const onBoardUp = (e: PointerEvent) => {
    if ((tool !== 'wall' && tool !== 'door') || !wallStart.current) return;
    const s = wallStart.current;
    wallStart.current = null;
    const tapped = Math.hypot(e.clientX - s.px, e.clientY - s.py) < 6;
    if (draft && !tapped) {
      attempt(() => (tool === 'door' ? store.addDoor(room.id, draft) : store.addWall(room.id, draft)));
    } else if (tapped) {
      const p = local(e);
      const seg = nearestSegment(p.x, p.y);
      const edge = store.edgeAt(room.id, tool, seg);
      if (edge) attempt(() => store.deleteEdge(edge.id), tool === 'door' ? '已刪除這扇門' : '已刪除這道牆');
    }
    setDraft(null);
  };

  // ── 點擊：點地板 ──
  const onBoardClick = (e: MouseEvent) => {
    const p = local(e);
    if (tool === 'wall' || tool === 'door') return;
    if (tool === 'move') {
      props.onSelect?.(null);
      return;
    }
    if ((mode === 'pick' || mode === 'view') && props.onFloor) {
      const x = Math.floor(p.x);
      const y = Math.floor(p.y);
      if (x < 0 || y < 0 || x >= room.gridW || y >= room.gridH) return;
      props.onFloor(x, y);
    }
  };

  const zoom = (f: number) => {
    setUserZoomed(true);
    setCell((c) => Math.max(20, Math.min(110, Math.round(c * f))));
  };

  const W = room.gridW * cell;
  const H = room.gridH * cell;
  const editing = mode === 'edit';
  const drawing = tool === 'wall' || tool === 'door';
  const sel = props.selected;

  const pieceStyle = (r: Rect) => ({
    left: `${r.x * cell + 2}px`,
    top: `${r.y * cell + 2}px`,
    width: `${r.w * cell - 4}px`,
    height: `${r.h * cell - 4}px`,
  });

  return (
    <div class={`map-wrap ${props.compact ? 'picker-map' : ''}`} ref={wrapRef}>
      <div class="map-zoom">
        <button type="button" onClick={() => zoom(1.25)} aria-label="放大">
          <Icon name="zoomIn" size="sm" />
        </button>
        <button type="button" onClick={() => zoom(0.8)} aria-label="縮小">
          <Icon name="zoomOut" size="sm" />
        </button>
      </div>
      <div
        ref={boardRef}
        class={`map-board ${drawing ? 'drawing' : ''}`}
        style={{ width: `${W}px`, height: `${H}px`, '--cell': `${cell}px` }}
        onPointerDown={onBoardDown as never}
        onPointerMove={onBoardMove as never}
        onPointerUp={onBoardUp as never}
        onClick={onBoardClick as never}
      >
        {props.pickedFloor && (
          <div
            class="floor-hit"
            style={{ left: `${props.pickedFloor.x * cell}px`, top: `${props.pickedFloor.y * cell}px`, width: `${cell}px`, height: `${cell}px` }}
          />
        )}

        {furniture.map((f) => {
          const r = rectOf(f);
          const isDrag = drag?.id === f.id;
          const invalid = isDrag ? !drag!.valid : !store.canPlace(room.id, footprint(f), f.id);
          const icon = f.kind === 'custom' ? (f.icon ?? 'cube') : FURNITURE_ICON[f.kind];
          const big = r.w * r.h > 1 && cell * Math.max(r.w, r.h) >= 70;
          return (
            <div
              key={f.id}
              class={`piece furniture ${editing && tool === 'move' ? 'editing' : ''} ${sel?.id === f.id ? 'selected' : ''} ${isDrag ? 'dragging' : ''} ${invalid && editing ? 'invalid' : ''}`}
              style={{ ...pieceStyle(r), pointerEvents: drawing ? 'none' : undefined }}
              title={furnitureLabel(f)}
              onPointerDown={(e) => onPieceDown(e as PointerEvent, 'furniture', f)}
              onPointerMove={onPieceMove as never}
              onPointerUp={onPieceUp}
              onClick={(e) => e.stopPropagation()}
            >
              <Icon name={icon} size={cell < 36 ? 'sm' : undefined} />
              {big && <span class="label">{furnitureLabel(f)}</span>}
            </div>
          );
        })}

        {cabinets.map((c) => {
          const r = rectOf(c);
          const isDrag = drag?.id === c.id;
          const invalid = isDrag ? !drag!.valid : !store.canPlace(room.id, footprint(c), c.id);
          const count = store.itemCountInCabinet(c.id);
          const showMeta = r.h * cell >= 52 || r.w * cell >= 120;
          return (
            <div
              key={c.id}
              class={`piece cabinet ${editing && tool === 'move' ? 'editing' : ''} ${sel?.id === c.id ? 'selected' : ''} ${isDrag ? 'dragging' : ''} ${invalid && editing ? 'invalid' : ''} ${props.pickedCabinetId === c.id ? 'pick-on' : ''}`}
              style={{ ...pieceStyle(r), pointerEvents: drawing ? 'none' : undefined }}
              title={`${c.name}（${count} 個）`}
              onPointerDown={(e) => onPieceDown(e as PointerEvent, 'cabinet', c)}
              onPointerMove={onPieceMove as never}
              onPointerUp={onPieceUp}
              onClick={(e) => {
                e.stopPropagation();
                if (!editing) props.onCabinet?.(c);
              }}
            >
              <span class="label">{c.name}</span>
              {showMeta && <span class="meta">{count} 個</span>}
            </div>
          );
        })}

        <svg class="map-edges" width={W} height={H}>
          {[...edges.filter((e) => e.kind === 'wall'), ...edges.filter((e) => e.kind === 'door')].map((e) => (
            <line
              key={e.id}
              x1={e.x * cell}
              y1={e.y * cell}
              x2={(e.horizontal ? e.x + e.length : e.x) * cell}
              y2={(e.horizontal ? e.y : e.y + e.length) * cell}
              stroke={e.kind === 'door' ? DOOR_COLOR : WALL_COLOR}
              stroke-width={Math.max(5, cell / 7)}
              stroke-linecap={e.kind === 'door' ? 'butt' : 'square'}
            />
          ))}
          {draft && (
            <line
              x1={draft.x * cell}
              y1={draft.y * cell}
              x2={(draft.horizontal ? draft.x + draft.length : draft.x) * cell}
              y2={(draft.horizontal ? draft.y : draft.y + draft.length) * cell}
              stroke={tool === 'door' ? DOOR_COLOR : '#91b99a'}
              stroke-width={Math.max(5, cell / 7)}
              stroke-linecap="square"
              opacity={0.8}
            />
          )}
        </svg>
      </div>
    </div>
  );
}
