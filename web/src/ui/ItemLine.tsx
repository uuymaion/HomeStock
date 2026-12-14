// 位置頁面用的物品列（已經知道位置，所以副標顯示分類和狀態）與盒子列。

import type { Box, Item } from '../index';
import { go, PrivateLabel, StatusTags, store, Thumb } from './core';
import { Icon } from './icons';

export function ItemLine({ item }: { item: Item }) {
  const statuses = store.statuses(item);
  const cat = item.categoryId ? store.tag(item.categoryId)?.name : null;
  const qty = item.quantity != null ? `${item.quantity} 個` : null;
  return (
    <li class="list-row" onClick={() => go(`/item/${item.id}`)}>
      <Thumb item={item} />
      <div class="grow">
        <div class="title ellipsis">
          {item.name} {!item.shared && <PrivateLabel />}
        </div>
        <div class="sub ellipsis">{[cat ?? '未分類', qty].filter(Boolean).join('・')}</div>
      </div>
      {statuses.length > 0 ? <StatusTags statuses={statuses} /> : <Icon name="chevR" size="sm" class="chev" />}
    </li>
  );
}

export function BoxLine({ box }: { box: Box }) {
  const n = store.itemsInBox(box.id).length;
  return (
    <li class="list-row compact" onClick={() => go(`/box/${box.id}`)}>
      <span class="thumb">
        <Icon name="box" size="sm" />
      </span>
      <div class="grow">
        <div class="title ellipsis">{box.name}</div>
        <div class="sub">盒子・{n ? `${n} 個物品` : '空的'}</div>
      </div>
      <Icon name="chevR" size="sm" class="chev" />
    </li>
  );
}
