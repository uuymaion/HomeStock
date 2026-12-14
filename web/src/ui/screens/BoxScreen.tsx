// 盒子：位置、裡面的物品、改名／移動／刪除。

import { useState } from 'preact/hooks';
import { Empty, go, PageHead, PrivateLabel, store, useHome } from '../core';
import { Icon } from '../icons';
import { ItemLine } from '../ItemLine';
import { BoxSheet, MoveBoxSheet } from '../sheets';

export function BoxScreen({ boxId }: { boxId: string }) {
  useHome();
  const box = store.box(boxId);
  const [sheet, setSheet] = useState<null | 'edit' | 'move'>(null);
  if (!box)
    return (
      <div>
        <PageHead title="盒子" backTo="/map" />
        <Empty icon="box" text="找不到這個盒子，可能已經被刪除。" />
      </div>
    );
  const items = store.itemsInBox(box.id);
  const where = store.placementText({ roomId: box.roomId, cabinetId: box.cabinetId, shelf: box.shelf, slot: box.slot });
  const backTo = box.cabinetId ? `/cabinet/${box.cabinetId}?shelf=${box.shelf}&slot=${box.slot}` : `/locations/room/${box.roomId}`;
  return (
    <div>
      <PageHead title={box.name} backTo={backTo}>
        <button class="btn ghost icon-only" aria-label="編輯盒子" onClick={() => setSheet('edit')}>
          <Icon name="edit" />
        </button>
      </PageHead>
      <div class="row wrap" style={{ marginBottom: '14px' }}>
        <button class="btn small ghost" onClick={() => go(backTo)}>
          <Icon name="room" size="sm" />
          {where ?? '—'}
        </button>
        {!box.shared && <PrivateLabel />}
        <span class="grow" />
        <button class="btn small" onClick={() => setSheet('move')}>
          <Icon name="move" size="sm" />
          移動盒子
        </button>
      </div>
      <section class="section">
        <div class="section-head">
          <h2>盒子裡的東西</h2>
          <span class="count">{items.length}</span>
          <span class="grow" />
          <button class="btn small primary" onClick={() => go(`/item/new?box=${box.id}`)}>
            <Icon name="plus" size="sm" />
            新增物品
          </button>
        </div>
        {items.length === 0 ? (
          <div class="empty-line">盒子是空的。</div>
        ) : (
          <ul class="list">
            {items.map((i) => (
              <ItemLine key={i.id} item={i} />
            ))}
          </ul>
        )}
      </section>
      {sheet === 'edit' && <BoxSheet box={box} onClose={() => setSheet(null)} />}
      {sheet === 'move' && <MoveBoxSheet box={box} onClose={() => setSheet(null)} />}
    </div>
  );
}
