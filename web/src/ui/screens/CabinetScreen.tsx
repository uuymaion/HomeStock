// 傢俱內部（可以放東西的傢俱）：名稱固定在上方；逐層顯示格子（空格低對比、層名可以自訂）；點格子看裡面的盒子和物品。

import { useState } from 'preact/hooks';
import { cellName, hasStorage } from '../../index';
import { Empty, go, PageHead, PrivateLabel, store, useHome } from '../core';
import { Icon } from '../icons';
import { BoxLine, ItemLine } from '../ItemLine';
import { FurnitureThumb } from '../furnitureArt';
import { BoxSheet, FurnitureSheet } from '../sheets';
import { SlotGrid } from '../SlotGrid';

export function CabinetScreen({ cabinetId, query }: { cabinetId: string; query: URLSearchParams }) {
  useHome();
  const cabinet = store.cabinet(cabinetId);
  const initShelf = query.get('shelf');
  const initSlot = query.get('slot');
  const [sel, setSel] = useState<{ shelf: number; slot: number } | null>(
    initShelf != null && initSlot != null ? { shelf: Number(initShelf), slot: Number(initSlot) } : null,
  );
  const [sheet, setSheet] = useState<null | 'edit' | 'box'>(null);

  if (!cabinet)
    return (
      <div>
        <PageHead title="傢俱" backTo="/map" />
        <Empty icon="cabinet" text="找不到這件傢俱，可能已經被刪除。" />
      </div>
    );
  const room = store.room(cabinet.roomId);
  const valid = sel && sel.shelf < cabinet.shelfCols.length && sel.slot < cabinet.shelfCols[sel.shelf];
  const cur = valid ? sel : null;
  const boxes = cur ? store.boxesAt(cabinet.id, cur.shelf, cur.slot) : [];
  const items = cur ? store.itemsAt(cabinet.id, cur.shelf, cur.slot) : [];
  const total = store.itemCountInCabinet(cabinet.id);

  return (
    <div>
      <div class="sticky-head">
        <PageHead title={cabinet.name} backTo={room ? `/map/${room.id}` : '/map'}>
          <button class="btn ghost icon-only" aria-label="編輯傢俱" onClick={() => setSheet('edit')}>
            <Icon name="edit" />
          </button>
        </PageHead>
        <div class="row small muted" style={{ marginTop: '-8px', marginBottom: '8px' }}>
          <FurnitureThumb kind={cabinet.kind} w={cabinet.w} h={cabinet.h} size={20} />
          <span class="grow ellipsis">
            {room?.name ?? '—'}・{hasStorage(cabinet) ? `${cabinet.shelfCols.length} 層・共 ${total} 個物品` : '只當擺設'}
          </span>
          {!cabinet.shared && <PrivateLabel />}
        </div>
      </div>

      {!hasStorage(cabinet) ? (
        <Empty icon="cabinet" text="這件傢俱沒有打開「可以放東西」。打開後就能像櫃子一樣分層分格放物品。">
          <button class="btn primary" onClick={() => setSheet('edit')}>
            <Icon name="edit" size="sm" />
            編輯傢俱
          </button>
        </Empty>
      ) : (
        <SlotGrid cabinet={cabinet} selected={cur} onSlot={(shelf, slot) => setSel(cur?.shelf === shelf && cur.slot === slot ? null : { shelf, slot })} detail />
      )}

      {!hasStorage(cabinet) ? null : !cur ? (
        <p class="small muted" style={{ marginTop: '14px' }}>
          點一格看裡面放了什麼。層名可以在右上角「編輯」改。
        </p>
      ) : (
        <section class="section" style={{ marginTop: '18px' }}>
          <div class="section-head">
            <h2>{cellName(cabinet, cur.shelf, cur.slot)}</h2>
            <span class="count">{items.length + boxes.length}</span>
          </div>
          {items.length + boxes.length === 0 ? (
            <div class="empty-line">這一格是空的。</div>
          ) : (
            <ul class="list">
              {boxes.map((b) => (
                <BoxLine key={b.id} box={b} />
              ))}
              {items.map((i) => (
                <ItemLine key={i.id} item={i} />
              ))}
            </ul>
          )}
          <div class="row wrap" style={{ marginTop: '12px' }}>
            <button class="btn primary" onClick={() => go(`/item/new?cabinet=${cabinet.id}&shelf=${cur.shelf}&slot=${cur.slot}`)}>
              <Icon name="plus" size="sm" />
              新增物品到這格
            </button>
            <button class="btn" onClick={() => setSheet('box')}>
              <Icon name="box" size="sm" />
              新增盒子
            </button>
          </div>
        </section>
      )}

      {sheet === 'edit' && <FurnitureSheet cabinet={cabinet} onClose={() => setSheet(null)} />}
      {sheet === 'box' && cur && <BoxSheet placement={{ cabinetId: cabinet.id, shelf: cur.shelf, slot: cur.slot }} onClose={() => setSheet(null)} />}
    </div>
  );
}
