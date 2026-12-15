// 傢俱的層 × 格：逐層顯示，每層格數可以不同；層名可以自訂（沒取名就是「第 N 層」）。

import { shelfLabel, type Cabinet } from '../index';
import { store } from './core';

export function SlotGrid(props: {
  cabinet: Cabinet;
  selected?: { shelf: number; slot: number } | null;
  onSlot: (shelf: number, slot: number) => void;
  /** 每格顯示的內容摘要 */
  detail?: boolean;
}) {
  const c = props.cabinet;
  return (
    <div class="slot-grid">
      {c.shelfCols.map((cols, shelf) => (
        <div class="shelf" key={shelf}>
          <div class="shelf-label">{shelfLabel(c, shelf)}</div>
          {Array.from({ length: cols }, (_, slot) => {
            const boxes = store.boxesAt(c.id, shelf, slot);
            const count = store.itemCountInCabinet(c.id, shelf, slot);
            const on = props.selected?.shelf === shelf && props.selected?.slot === slot;
            const empty = count === 0 && boxes.length === 0;
            const items = props.detail ? store.itemsAt(c.id, shelf, slot) : [];
            return (
              <button type="button" key={slot} class={`slot ${empty ? 'empty' : ''} ${on ? 'on' : ''}`} onClick={() => props.onSlot(shelf, slot)}>
                <span>{cols > 1 ? `第 ${slot + 1} 格` : '整層'}</span>
                {empty ? (
                  <span class="n">空</span>
                ) : (
                  <span class="n">
                    {count} 個{boxes.length ? `・${boxes.length} 盒` : ''}
                  </span>
                )}
                {props.detail && (items.length > 0 || boxes.length > 0) && (
                  <span class="n ellipsis" style={{ maxWidth: '100%' }}>
                    {[...boxes.map((b) => `▢ ${b.name}`), ...items.map((i) => i.name)].slice(0, 3).join('、')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
