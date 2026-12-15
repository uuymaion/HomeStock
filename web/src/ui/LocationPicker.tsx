// 選位置：同一個畫面完成，不跳頁。
// 房間列表（最近用過的在最上面）→ 點房間原地展開網格地圖（一次一個）→ 點可以放東西的傢俱展開層格 → 點格子；
// 格子裡有盒子時一起列出可選；直接放房間時點空地板。

import { useState } from 'preact/hooks';
import type { Cabinet, Placement } from '../index';
import { PrivateLabel, store } from './core';
import { FurnitureThumb } from './furnitureArt';
import { Icon } from './icons';
import { RoomMap } from './RoomMap';
import { SlotGrid } from './SlotGrid';

export function LocationPicker(props: { value: Partial<Placement>; onChange: (p: Partial<Placement>) => void }) {
  const v = props.value;
  const [open, setOpen] = useState(false);
  const text = store.placementText(v);
  const currentRoom = v.boxId ? store.box(v.boxId)?.roomId : v.roomId;
  const [roomId, setRoomId] = useState<string | null>(currentRoom ?? null);
  const [cabinetId, setCabinetId] = useState<string | null>(v.cabinetId ?? (v.boxId ? (store.box(v.boxId)?.cabinetId ?? null) : null));
  const [slot, setSlot] = useState<{ shelf: number; slot: number } | null>(v.cabinetId && v.shelf != null && v.slot != null ? { shelf: v.shelf, slot: v.slot } : null);
  const [floor, setFloor] = useState<{ x: number; y: number } | null>(null);

  const rooms = store.roomsByRecent();
  const done = (p: Partial<Placement>) => {
    props.onChange(p);
    setOpen(false);
  };

  const pickSlot = (cab: Cabinet, shelf: number, s: number) => {
    setSlot({ shelf, slot: s });
    const boxes = store.boxesAt(cab.id, shelf, s);
    if (boxes.length === 0) done({ cabinetId: cab.id, shelf, slot: s });
    else props.onChange({ cabinetId: cab.id, shelf, slot: s });
  };

  return (
    <div class="stack" style={{ gap: '8px' }}>
      <button type="button" class={`picked ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="map" size="sm" />
        <span class={`grow ellipsis ${text ? '' : 'muted'}`}>{text ?? '未指定位置'}</span>
        <Icon name={open ? 'chevD' : 'chevR'} size="sm" />
      </button>

      {open && (
        <div class="picker">
          {rooms.length === 0 && (
            <div class="empty-line" style={{ padding: '14px 12px', borderBottom: 0 }}>
              還沒有房間。先到 <a href="#/locations" style={{ color: 'var(--brand)' }}>地圖 › 位置清單</a> 新增房間。
            </div>
          )}
          {rooms.map((room) => {
            const isOpen = roomId === room.id;
            const cab = isOpen && cabinetId ? store.cabinet(cabinetId) : null;
            const loose = isOpen ? store.looseBoxesIn(room.id) : [];
            const slotBoxes = cab && slot ? store.boxesAt(cab.id, slot.shelf, slot.slot) : [];
            return (
              <div class={`picker-room ${isOpen ? 'open' : ''}`} key={room.id}>
                <button
                  type="button"
                  onClick={() => {
                    setRoomId(isOpen ? null : room.id);
                    setCabinetId(null);
                    setSlot(null);
                    setFloor(null);
                  }}
                >
                  <Icon name="room" size="sm" />
                  <span class="grow">{room.name}</span>
                  {!room.shared && <PrivateLabel />}
                  <Icon name={isOpen ? 'chevD' : 'chevR'} size="sm" />
                </button>
                {isOpen && (
                  <div class="picker-body stack" style={{ gap: '10px' }}>
                    <div class="small muted">點有數字的傢俱選格子；東西直接放在房間裡就點空地板。</div>
                    <RoomMap
                      room={room}
                      mode="pick"
                      compact
                      pickedCabinetId={cabinetId}
                      pickedFloor={floor}
                      onCabinet={(c) => {
                        setCabinetId(c.id === cabinetId ? null : c.id);
                        setSlot(null);
                        setFloor(null);
                      }}
                      onFloor={(x, y) => {
                        setFloor({ x, y });
                        setCabinetId(null);
                        done({ roomId: room.id });
                      }}
                    />
                    {cab && (
                      <div class="stack" style={{ gap: '8px' }}>
                        <div class="row">
                          <FurnitureThumb kind={cab.kind} w={cab.w} h={cab.h} />
                          <strong class="grow">{cab.name}</strong>
                          <span class="small muted">點格子選好</span>
                        </div>
                        <SlotGrid cabinet={cab} selected={slot} onSlot={(s, c) => pickSlot(cab, s, c)} />
                        {slotBoxes.length > 0 && (
                          <div class="stack" style={{ gap: '6px' }}>
                            <div class="small muted">這一格有盒子，可以直接選盒子：</div>
                            <div class="chips wrap">
                              {slotBoxes.map((b) => (
                                <button type="button" key={b.id} class={`chip ${v.boxId === b.id ? 'on' : ''}`} onClick={() => done({ boxId: b.id })}>
                                  <Icon name="box" size="sm" />
                                  {b.name}
                                </button>
                              ))}
                              <button type="button" class="chip on" onClick={() => setOpen(false)}>
                                <Icon name="check" size="sm" />
                                放在格子裡就好
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {loose.length > 0 && (
                      <div class="stack" style={{ gap: '6px' }}>
                        <div class="small muted">房間裡的盒子：</div>
                        <div class="chips wrap">
                          {loose.map((b) => (
                            <button type="button" key={b.id} class={`chip ${v.boxId === b.id ? 'on' : ''}`} onClick={() => done({ boxId: b.id })}>
                              <Icon name="box" size="sm" />
                              {b.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div class="row wrap">
                      <button type="button" class="btn small" onClick={() => done({ roomId: room.id })}>
                        直接放在{room.name}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {text && (
            <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line-weak)' }}>
              <button type="button" class="btn small ghost" onClick={() => done({})}>
                <Icon name="x" size="sm" />
                清除位置
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
