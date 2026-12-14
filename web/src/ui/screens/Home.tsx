// 查詢主頁：極簡細線列表。「需要處理」直接展開，「全部物品」在下面（桌面兩欄）。

import { useState } from 'preact/hooks';
import { statusText, type Item, type SearchOptions } from '../../index';
import { attempt, Empty, go, PrivateLabel, Sheet, StatusTags, store, SyncIndicator, Thumb, useHome } from '../core';
import { Icon } from '../icons';

type Sort = NonNullable<SearchOptions['sort']>;

/** 篩選條件留在記憶體，從詳情頁回來時還在 */
let saved: { text: string; categoryId: string; tagIds: string[]; brandId: string; roomId: string; sort: Sort } = {
  text: '',
  categoryId: '',
  tagIds: [],
  brandId: '',
  roomId: '',
  sort: 'newest',
};

export function Home() {
  const state = useHome();
  const [q, setQ] = useState(saved);
  const [filterOpen, setFilterOpen] = useState(false);
  const [allOpen, setAllOpen] = useState(true);
  const [needOpen, setNeedOpen] = useState(true);
  const update = (patch: Partial<typeof q>) => {
    const next = { ...q, ...patch };
    saved = next;
    setQ(next);
  };

  const opts: SearchOptions = {
    text: q.text,
    categoryId: q.categoryId || undefined,
    tagIds: q.tagIds,
    brandId: q.brandId || undefined,
    roomId: q.roomId || undefined,
    sort: q.sort,
  };
  const items = store.searchItems(opts);
  const needs = store.searchItems({ ...opts, attentionOnly: true, sort: 'urgent' });
  const categories = store.tagsOfKind('category');
  const extraFilters = q.tagIds.length + (q.brandId ? 1 : 0) + (q.roomId ? 1 : 0) + (q.sort !== 'newest' ? 1 : 0);
  const anyFilter = !!(q.categoryId || q.tagIds.length || q.brandId || q.roomId);
  const suggestions = store.restockSuggestions();
  const total = state.items.length;

  const filterSummary = [
    q.categoryId === 'uncategorized' ? '未分類' : store.tag(q.categoryId)?.name,
    ...q.tagIds.map((t) => store.tag(t)?.name),
    store.tag(q.brandId)?.name,
    store.room(q.roomId)?.name,
  ]
    .filter(Boolean)
    .join('、');
  const clearFilters = () => update({ categoryId: '', tagIds: [], brandId: '', roomId: '' });

  return (
    <div>
      <div class="page-head">
        <span class="brand-text grow">
          Home<b>Stock</b>
        </span>
        <SyncIndicator state={state} />
        <button class="btn ghost small" onClick={() => go('/settings/family')} title="家庭與成員">
          <Icon name="users" size="sm" />
          <span class="ellipsis" style={{ maxWidth: '8em' }}>
            {state.family?.name ?? '家庭'}
          </span>
        </button>
      </div>

      <div class="row" style={{ marginBottom: '10px' }}>
        <label class="search">
          <Icon name="search" size="sm" class="muted" />
          <input
            type="search"
            placeholder="搜尋物品、標籤或位置…"
            value={q.text}
            onInput={(e) => update({ text: (e.target as HTMLInputElement).value })}
            aria-label="搜尋"
          />
          {q.text && (
            <button class="btn ghost small icon-only" onClick={() => update({ text: '' })} aria-label="清除搜尋">
              <Icon name="x" size="sm" />
            </button>
          )}
        </label>
        <button class={`btn icon-only ${extraFilters ? 'primary' : ''}`} onClick={() => setFilterOpen(true)} aria-label="篩選與排序" title="篩選與排序">
          <Icon name="filter" />
        </button>
        <button class="btn primary" onClick={() => go('/item/new')}>
          <Icon name="plus" size="sm" />
          <span>新增</span>
        </button>
      </div>

      <div class="chips" style={{ marginBottom: '12px' }} role="tablist" aria-label="大分類">
        <button class={`chip ${!q.categoryId ? 'on' : ''}`} onClick={() => update({ categoryId: '' })}>
          全部
        </button>
        {categories.map((c) => (
          <button key={c.id} class={`chip ${q.categoryId === c.id ? 'on' : ''}`} onClick={() => update({ categoryId: q.categoryId === c.id ? '' : c.id })}>
            {c.name}
          </button>
        ))}
        <button class={`chip ${q.categoryId === 'uncategorized' ? 'on' : ''}`} onClick={() => update({ categoryId: q.categoryId === 'uncategorized' ? '' : 'uncategorized' })}>
          未分類
        </button>
      </div>

      {anyFilter && (
        <div class="row small" style={{ marginBottom: '12px' }}>
          <span class="muted grow ellipsis">篩選：{filterSummary}</span>
          <button class="btn small ghost" onClick={clearFilters}>
            <Icon name="x" size="sm" />
            清除篩選
          </button>
        </div>
      )}

      {suggestions.length > 0 && (
        <div class="notice orange">
          <Icon name="cart" size="sm" />
          <span class="grow">
            {suggestions.length === 1 ? `「${suggestions[0].name}」` : `${suggestions.length} 項物品`}數量不足，要加進待採購嗎？
          </span>
          <button
            class="btn small primary"
            onClick={() =>
              attempt(() => suggestions.forEach((i) => store.addShopping({ itemId: i.id })), suggestions.length === 1 ? '已加進待採購' : `已加進待採購（${suggestions.length} 項）`)
            }
          >
            加入
          </button>
        </div>
      )}

      {total === 0 && state.loaded ? (
        <Empty icon="box" text="還沒有任何物品。記下第一個東西放在哪裡吧。">
          <button class="btn primary" onClick={() => go('/item/new')}>
            <Icon name="plus" size="sm" />
            新增第一個物品
          </button>
        </Empty>
      ) : (
        <div class="home-cols">
          <section class="section">
            <button class={`section-head ${needOpen ? '' : 'collapsed'}`} onClick={() => setNeedOpen(!needOpen)} aria-expanded={needOpen}>
              <h2>需要處理</h2>
              <span class="count">{needs.length}</span>
              <Icon name="chevD" size="sm" class="chev" />
            </button>
            {needOpen &&
              (needs.length === 0 ? (
                <div class="empty-line">目前沒有需要處理的物品</div>
              ) : (
                <ul class="list">
                  {needs.map((i) => (
                    <NeedRow key={i.id} item={i} />
                  ))}
                </ul>
              ))}
          </section>

          <section class="section">
            <button class={`section-head ${allOpen ? '' : 'collapsed'}`} onClick={() => setAllOpen(!allOpen)} aria-expanded={allOpen}>
              <h2>全部物品</h2>
              <span class="count">{items.length === total ? total : `${items.length} / ${total}`}</span>
              <Icon name="chevD" size="sm" class="chev" />
            </button>
            {allOpen &&
              (items.length === 0 ? (
                <div class="empty">
                  <Icon name="search" />
                  {q.text ? <div>找不到符合「{q.text}」的物品</div> : <div>沒有符合篩選條件的物品{filterSummary && `（${filterSummary}）`}</div>}
                  <button
                    class="btn small"
                    onClick={() => {
                      update({ text: '' });
                      clearFilters();
                    }}
                  >
                    清除{q.text ? '搜尋' : '篩選'}
                  </button>
                </div>
              ) : (
                <ul class="list">
                  {items.map((i) => (
                    <ItemRow key={i.id} item={i} />
                  ))}
                </ul>
              ))}
          </section>
        </div>
      )}

      {filterOpen && <FilterSheet q={q} update={update} onClose={() => setFilterOpen(false)} />}
    </div>
  );
}

function subline(item: Item): string {
  const where = store.placementText(item);
  const cat = store.tag(item.categoryId)?.name ?? '未分類';
  return [where ?? '未指定位置', cat].join('・');
}

function NeedRow({ item }: { item: Item }) {
  const statuses = store.statuses(item);
  const right =
    item.expiryDate && statuses.some((s) => s.kind === 'expired' || s.kind === 'expiringSoon')
      ? item.expiryDate.toDate().toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' })
      : item.quantity != null && statuses.some((s) => s.kind === 'restock')
        ? `剩 ${item.quantity}`
        : null;
  return (
    <li class="list-row" onClick={() => go(`/item/${item.id}`)}>
      <Thumb item={item} />
      <div class="grow">
        <div class="title ellipsis">
          {item.name} {!item.shared && <PrivateLabel />}
        </div>
        <div class="sub ellipsis">{store.placementText(item) ?? '未指定位置'}</div>
      </div>
      <div class="end">
        <StatusTags statuses={statuses} />
        {right && <span class="small muted">{right}</span>}
      </div>
    </li>
  );
}

function ItemRow({ item }: { item: Item }) {
  const statuses = store.statuses(item);
  return (
    <li class="list-row" onClick={() => go(`/item/${item.id}`)}>
      <Thumb item={item} />
      <div class="grow">
        <div class="title ellipsis">
          {item.name} {!item.shared && <PrivateLabel />}
        </div>
        <div class="sub ellipsis">
          {subline(item)}
          {statuses.length > 0 && <span style={{ color: 'var(--orange)' }}>・{statuses.map(statusText).join('、')}</span>}
        </div>
      </div>
      <Icon name="chevR" size="sm" class="chev" />
    </li>
  );
}

function FilterSheet(props: { q: typeof saved; update: (p: Partial<typeof saved>) => void; onClose: () => void }) {
  const { q, update } = props;
  const tags = store.tagsOfKind('tag');
  const brands = store.tagsOfKind('brand');
  const rooms = store.getState().rooms;
  return (
    <Sheet title="篩選與排序" onClose={props.onClose}>
      <div class="stack">
        <div class="field">
          <span class="field-label">排序</span>
          <div class="seg">
            {(
              [
                ['newest', '最新登錄'],
                ['name', '名稱'],
                ['urgent', '最緊急'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} class={q.sort === k ? 'on' : ''} onClick={() => update({ sort: k })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label">小標籤（要全部符合）</span>
          {tags.length === 0 ? (
            <span class="small muted">還沒有小標籤</span>
          ) : (
            <div class="chips wrap">
              {tags.map((t) => {
                const on = q.tagIds.includes(t.id);
                return (
                  <button key={t.id} class={`chip ${on ? 'on' : ''}`} onClick={() => update({ tagIds: on ? q.tagIds.filter((x) => x !== t.id) : [...q.tagIds, t.id] })}>
                    {t.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div class="field">
          <span class="field-label">品牌</span>
          {brands.length === 0 ? (
            <span class="small muted">還沒有品牌</span>
          ) : (
            <div class="chips wrap">
              {brands.map((t) => (
                <button key={t.id} class={`chip ${q.brandId === t.id ? 'on' : ''}`} onClick={() => update({ brandId: q.brandId === t.id ? '' : t.id })}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div class="field">
          <span class="field-label">房間</span>
          <div class="chips wrap">
            {rooms.map((r) => (
              <button key={r.id} class={`chip ${q.roomId === r.id ? 'on' : ''}`} onClick={() => update({ roomId: q.roomId === r.id ? '' : r.id })}>
                {r.name}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div class="sheet-actions">
        <button class="btn" onClick={() => update({ tagIds: [], brandId: '', roomId: '', sort: 'newest' })}>
          全部清除
        </button>
        <button class="btn primary" onClick={props.onClose}>
          完成
        </button>
      </div>
    </Sheet>
  );
}
