// 位置清單（從地圖頁上方切換進來）與單一房間的內容。

import { useState } from 'preact/hooks';
import { Empty, go, PageHead, PrivateLabel, store, useHome } from '../core';
import { Icon } from '../icons';
import { BoxLine, ItemLine } from '../ItemLine';
import { BoxSheet, CabinetSheet, RoomSheet } from '../sheets';
import { ViewToggle } from './MapScreen';

export function Locations() {
  const state = useHome();
  const [adding, setAdding] = useState(false);
  const uid = state.uid;
  return (
    <div>
      <div class="page-head">
        <h1 class="page-title grow">位置</h1>
        <ViewToggle current="list" />
      </div>
      {state.rooms.length === 0 ? (
        <Empty icon="room" text="還沒有房間。新增房間後，就能在裡面放櫃子、盒子和物品。">
          <button class="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            新增房間
          </button>
        </Empty>
      ) : (
        <>
          <ul class="list">
            {state.rooms.map((r) => {
              const cabs = store.cabinetsIn(r.id).length;
              const items = state.items.filter((i) => i.roomId === r.id).length;
              return (
                <li key={r.id} class="list-row" onClick={() => go(`/locations/room/${r.id}`)}>
                  <span class="thumb">
                    <Icon name="room" size="sm" />
                  </span>
                  <div class="grow">
                    <div class="title ellipsis">{r.name}</div>
                    <div class="sub">
                      {cabs} 個櫃子・{items} 個物品{!r.shared && r.ownerUid !== uid ? `・${store.memberName(r.ownerUid)}的` : ''}
                    </div>
                  </div>
                  {r.shared ? <span class="tag gray">共用</span> : <PrivateLabel />}
                  <Icon name="chevR" size="sm" class="chev" />
                </li>
              );
            })}
          </ul>
          <button class="btn" style={{ marginTop: '14px' }} onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            新增房間
          </button>
        </>
      )}
      {adding && <RoomSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

export function RoomDetail({ roomId }: { roomId: string }) {
  useHome();
  const room = store.room(roomId);
  const [sheet, setSheet] = useState<null | 'edit' | 'cabinet' | 'box'>(null);
  if (!room)
    return (
      <div>
        <PageHead title="房間" backTo="/locations" />
        <Empty icon="room" text="找不到這個房間，可能已經被刪除。" />
      </div>
    );
  const cabinets = store.cabinetsIn(room.id);
  const boxes = store.looseBoxesIn(room.id);
  const loose = store.looseItemsIn(room.id);
  return (
    <div>
      <PageHead title={room.name} backTo="/locations">
        <button class="btn ghost icon-only" aria-label="編輯房間" onClick={() => setSheet('edit')}>
          <Icon name="edit" />
        </button>
      </PageHead>
      <div class="row wrap" style={{ marginBottom: '14px' }}>
        {room.shared ? <span class="tag gray">全家共用</span> : <PrivateLabel />}
        <span class="small muted">
          {room.gridW} × {room.gridH} 格
        </span>
        <span class="grow" />
        <button class="btn small" onClick={() => go(`/map/${room.id}`)}>
          <Icon name="map" size="sm" />
          看地圖
        </button>
      </div>

      <section class="section">
        <div class="section-head">
          <h2>櫃子</h2>
          <span class="count">{cabinets.length}</span>
          <span class="grow" />
          <button class="btn small ghost" onClick={() => setSheet('cabinet')}>
            <Icon name="plus" size="sm" />
            新增櫃子
          </button>
        </div>
        {cabinets.length === 0 ? (
          <div class="empty-line">還沒有櫃子。</div>
        ) : (
          <ul class="list">
            {cabinets.map((c) => (
              <li key={c.id} class="list-row" onClick={() => go(`/cabinet/${c.id}`)}>
                <span class="thumb">
                  <Icon name="cabinet" size="sm" />
                </span>
                <div class="grow">
                  <div class="title ellipsis">{c.name}</div>
                  <div class="sub">
                    {c.shelfCols.length} 層・{store.itemCountInCabinet(c.id)} 個物品
                  </div>
                </div>
                <Icon name="chevR" size="sm" class="chev" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="section">
        <div class="section-head">
          <h2>放在地上</h2>
          <span class="count">{loose.length + boxes.length}</span>
          <span class="grow" />
          <button class="btn small ghost" onClick={() => setSheet('box')}>
            <Icon name="box" size="sm" />
            新增盒子
          </button>
          <button class="btn small ghost" onClick={() => go(`/item/new?room=${room.id}`)}>
            <Icon name="plus" size="sm" />
            新增物品
          </button>
        </div>
        {loose.length + boxes.length === 0 ? (
          <div class="empty-line">沒有直接放在房間裡的東西。</div>
        ) : (
          <ul class="list">
            {boxes.map((b) => (
              <BoxLine key={b.id} box={b} />
            ))}
            {loose.map((i) => (
              <ItemLine key={i.id} item={i} />
            ))}
          </ul>
        )}
      </section>

      {sheet === 'edit' && <RoomSheet room={room} onClose={() => setSheet(null)} />}
      {sheet === 'cabinet' && <CabinetSheet roomId={room.id} onClose={() => setSheet(null)} />}
      {sheet === 'box' && <BoxSheet placement={{ roomId: room.id }} onClose={() => setSheet(null)} />}
    </div>
  );
}
