// 物品詳情：封面可左右滑看全部照片；所有欄位；已使用、數量 +/−；編輯、刪除（二次確認）。

import { useEffect, useState } from 'preact/hooks';
import { daysUntilExpiry, nextUseDate, photoUrl, usageText, type Item } from '../../index';
import { attempt, back, confirmDialog, formatDate, go, PageHead, PrivateLabel, StatusTags, store, toast, useHome } from '../core';
import { Icon } from '../icons';

export function ItemDetail({ itemId }: { itemId: string }) {
  const state = useHome();
  const item = store.item(itemId);
  if (!item) {
    return (
      <div>
        <PageHead title="物品" backTo="/" />
        <p class="muted">{state.loaded ? '找不到這個物品，可能已經被刪除，或在別人的私人房間裡。' : '載入中…'}</p>
      </div>
    );
  }
  return <Detail item={item} defaultDays={state.family?.settings.defaultExpiryNotifyDays ?? 7} />;
}

function Detail({ item, defaultDays }: { item: Item; defaultDays: number }) {
  const statuses = store.statuses(item);
  const category = store.tag(item.categoryId);
  const tags = item.tagIds.map((t) => store.tag(t)).filter(Boolean);
  const brand = store.tag(item.brandId);
  const where = store.placementText(item);
  const days = daysUntilExpiry(item);
  const next = nextUseDate(item);
  const inShopping = store.shoppingFor(item.id).length > 0;
  const restock = statuses.some((s) => s.kind === 'restock');

  const remove = async () => {
    if (!(await confirmDialog(`刪除「${item.name}」？`, { message: '刪除後無法復原，照片也會一起刪除。', ok: '刪除', danger: true }))) return;
    if (attempt(() => store.deleteItem(item.id), '已刪除')) back('/');
  };

  const openLocation = () => {
    const box = store.box(item.boxId);
    const cabinetId = item.cabinetId ?? box?.cabinetId;
    if (cabinetId) go(`/cabinet/${cabinetId}`);
    else if (item.roomId) go(`/locations/room/${item.roomId}`);
  };

  return (
    <div class="detail">
      <PageHead title="" backTo="/">
        <button class="btn small" onClick={() => go(`/item/${item.id}/edit`)}>
          <Icon name="edit" size="sm" />
          編輯
        </button>
      </PageHead>

      <Photos item={item} />

      <div style={{ marginTop: '14px' }}>
        <h1 class="page-title" style={{ marginBottom: '6px' }}>
          {item.name}
        </h1>
        <div class="row wrap" style={{ gap: '6px', marginBottom: '8px' }}>
          <span class="tag gray">{category?.name ?? '未分類'}</span>
          {tags.map((t) => (
            <span key={t!.id} class="tag gray">
              {t!.name}
            </span>
          ))}
          {brand && <span class="tag gray">品牌：{brand.name}</span>}
          {!item.shared && <PrivateLabel />}
        </div>
        <button class="btn ghost small" style={{ marginLeft: '-10px', maxWidth: '100%' }} onClick={openLocation} disabled={!where}>
          <Icon name="map" size="sm" />
          <span class="ellipsis">{where ?? '未指定位置'}</span>
        </button>
        {statuses.length > 0 && (
          <div style={{ marginTop: '8px' }}>
            <StatusTags statuses={statuses} />
          </div>
        )}
      </div>

      {item.expiryDate && (
        <div class="detail-block">
          <div class="row">
            <Icon name="calendar" size="sm" class="muted" />
            <strong class="grow">有效日期</strong>
          </div>
          <dl class="kv" style={{ marginTop: '10px' }}>
            <dt>到期日</dt>
            <dd>
              {formatDate(item.expiryDate.toDate())}
              {days != null && <span class="muted">（{days < 0 ? `已過期 ${-days} 天` : days === 0 ? '今天' : `還有 ${days} 天`}）</span>}
            </dd>
            <dt>提醒</dt>
            <dd>
              到期前 {item.expiryNotifyDays ?? defaultDays} 天{item.expiryNotifyDays == null && <span class="muted">（預設）</span>}
            </dd>
          </dl>
        </div>
      )}

      {item.usageEvery && (
        <div class="detail-block">
          <div class="row">
            <Icon name="cycle" size="sm" class="muted" />
            <strong class="grow">使用週期</strong>
            <button class="btn small primary" onClick={() => attempt(() => store.markUsed(item.id), '已記錄使用，重新計時')}>
              <Icon name="check" size="sm" />
              已使用
            </button>
          </div>
          <dl class="kv" style={{ marginTop: '10px' }}>
            <dt>週期</dt>
            <dd>{usageText(item)}</dd>
            <dt>上次使用</dt>
            <dd>{item.lastUsedAt ? formatDate(item.lastUsedAt.toDate()) : <span class="muted">還沒記錄（從登錄日開始算）</span>}</dd>
            {next && (
              <>
                <dt>下次</dt>
                <dd>{formatDate(next)}</dd>
              </>
            )}
          </dl>
        </div>
      )}

      <div class="detail-block">
        <div class="row" style={{ marginBottom: '10px' }}>
          <Icon name="stack" size="sm" class="muted" />
          <strong class="grow">數量</strong>
          {item.restockThreshold != null && <span class="small muted">剩 {item.restockThreshold} 個以下提醒補貨</span>}
        </div>
        <div class="row wrap">
          <div class="stepper">
            <button aria-label="減少" onClick={() => attempt(() => store.changeQuantity(item.id, -1))} disabled={!item.quantity}>
              <Icon name="minus" size="sm" />
            </button>
            <span class="val">{item.quantity ?? '—'}</span>
            <button aria-label="增加" onClick={() => attempt(() => store.changeQuantity(item.id, 1))}>
              <Icon name="plus" size="sm" />
            </button>
          </div>
          {restock &&
            (inShopping ? (
              <span class="small muted">已在待採購清單</span>
            ) : (
              <button class="btn small" onClick={() => attempt(() => store.addShopping({ itemId: item.id }), '已加進待採購')}>
                <Icon name="cart" size="sm" />
                加入待採購
              </button>
            ))}
        </div>
      </div>

      <div class="detail-block row wrap">
        <span class="small muted grow">
          {store.memberName(item.createdBy)} 登錄於 {item.createdAt ? formatDate(item.createdAt.toDate()) : ''}
        </span>
        <button class="btn small" onClick={() => go(`/item/${item.id}/edit`)}>
          <Icon name="edit" size="sm" />
          編輯
        </button>
        <button class="btn small danger" onClick={remove}>
          <Icon name="trash" size="sm" />
          刪除
        </button>
      </div>
    </div>
  );
}

function Photos({ item }: { item: Item }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const key = item.photoIds.join(',');
  useEffect(() => {
    let alive = true;
    let made: string[] = [];
    if (item.photoIds.length) {
      store
        .getPhotos(item.id)
        .then((list) => {
          if (!alive) return;
          made = list.map((p) => photoUrl(p.data));
          setUrls(made);
        })
        .catch(() => toast('照片載入失敗', { error: true }));
    } else setUrls([]);
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [key]);

  if (!item.photoIds.length) {
    return (
      <div class="carousel">
        <div class="ph" style={{ aspectRatio: '16 / 7', maxWidth: '100%' }}>
          <Icon name="image" />
        </div>
      </div>
    );
  }
  return (
    <div>
      <div
        class="carousel"
        onScroll={(e) => {
          const el = e.currentTarget as HTMLElement;
          setIndex(Math.round(el.scrollLeft / Math.max(1, (el.firstElementChild as HTMLElement)?.clientWidth + 8)));
        }}
      >
        {urls.length ? urls.map((u, i) => <img key={u} src={u} alt={`${item.name} 照片 ${i + 1}`} />) : <div class="ph">載入中…</div>}
      </div>
      {item.photoIds.length > 1 && (
        <div class="dots">
          {item.photoIds.map((p, i) => (
            <span key={p} class={i === index ? 'on' : ''} />
          ))}
        </div>
      )}
    </div>
  );
}
