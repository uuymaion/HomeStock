// 新增／編輯物品。順序：照片 → 名稱 → 大分類 → 小標籤 → 品牌 → 位置 → 有效日期 → 使用週期 → 數量。
// 只有名稱必填。新增後保留剛才選的位置，方便連續登錄同一個地方的東西。

import { useEffect, useRef, useState } from 'preact/hooks';
import { compressPhoto, MAX_PHOTOS_PER_ITEM, photoUrl, type CompressedPhoto, type Item, type Placement, type TagKind, type UsageUnit } from '../../index';
import { attempt, back, fromDateInput, go, NumInput, PageHead, store, toast, toDateInput, useHome, useOnce } from '../core';
import { Icon } from '../icons';
import { LocationPicker } from '../LocationPicker';

type PhotoEntry = { key: string; url: string; existing?: string; fresh?: CompressedPhoto };

interface FormState {
  name: string;
  categoryId: string | null;
  tagIds: string[];
  brandId: string | null;
  placement: Partial<Placement>;
  expiry: string;
  notifyDays: number | null;
  usageEvery: number | null;
  usageUnit: UsageUnit;
  quantity: number | null;
  threshold: number | null;
}

function fromItem(item: Item | undefined, query: URLSearchParams, lastPlacement: Partial<Placement>): FormState {
  if (item) {
    return {
      name: item.name,
      categoryId: item.categoryId,
      tagIds: [...item.tagIds],
      brandId: item.brandId,
      placement: item.boxId ? { boxId: item.boxId } : { roomId: item.roomId, cabinetId: item.cabinetId, shelf: item.shelf, slot: item.slot },
      expiry: toDateInput(item.expiryDate?.toDate()),
      notifyDays: item.expiryNotifyDays,
      usageEvery: item.usageEvery,
      usageUnit: item.usageUnit ?? 'day',
      quantity: item.quantity,
      threshold: item.restockThreshold,
    };
  }
  const num = (k: string) => (query.get(k) != null ? Number(query.get(k)) : null);
  const fromQuery: Partial<Placement> | null = query.get('box')
    ? { boxId: query.get('box') }
    : query.get('cabinet')
      ? { cabinetId: query.get('cabinet'), shelf: num('shelf'), slot: num('slot') }
      : query.get('room')
        ? { roomId: query.get('room') }
        : null;
  return {
    name: query.get('name') ?? '',
    categoryId: null,
    tagIds: [],
    brandId: null,
    placement: fromQuery ?? lastPlacement,
    expiry: '',
    notifyDays: null,
    usageEvery: null,
    usageUnit: 'day',
    quantity: null,
    threshold: null,
  };
}

/** 上一次新增物品選的位置（同一個分頁內） */
let lastPlacement: Partial<Placement> = {};

export function ItemForm({ itemId, query }: { itemId?: string; query: URLSearchParams }) {
  const state = useHome();
  const item = itemId ? store.item(itemId) : undefined;
  const editing = !!itemId;
  const [f, setF] = useState<FormState>(() => fromItem(item, query, lastPlacement));
  const [photos, setPhotos] = useState<PhotoEntry[]>([]);
  const [nameError, setNameError] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const defaultDays = state.family?.settings.defaultExpiryNotifyDays ?? 7;
  const set = (patch: Partial<FormState>) => setF((x) => ({ ...x, ...patch }));

  // 編輯時載入原有照片
  useOnce(() => {
    if (!item?.photoIds.length) return;
    store.getPhotos(item.id).then((list) =>
      setPhotos(list.map((p) => ({ key: p.id, existing: p.id, url: photoUrl(p.data) }))),
    );
  });
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []);

  if (editing && !item) {
    return (
      <div>
        <PageHead title="編輯物品" backTo="/" />
        <p class="muted">{state.loaded ? '找不到這個物品，可能已經被刪除。' : '載入中…'}</p>
      </div>
    );
  }

  const save = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    if (!f.name.trim()) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    const input = {
      name: f.name,
      categoryId: f.categoryId,
      tagIds: f.tagIds,
      brandId: f.brandId,
      placement: f.placement,
      expiryDate: fromDateInput(f.expiry),
      expiryNotifyDays: f.expiry ? f.notifyDays : null,
      usageEvery: f.usageEvery,
      usageUnit: f.usageEvery ? f.usageUnit : null,
      quantity: f.quantity,
      restockThreshold: f.threshold,
    };
    setSaving(true);
    try {
      let id = itemId;
      if (id) store.updateItem(id, input);
      else id = store.addItem(input);
      const changed =
        photos.length !== (item?.photoIds.length ?? 0) || photos.some((p, i) => p.fresh || p.existing !== item?.photoIds[i]);
      if (changed) await store.savePhotos(id, photos.map((p) => p.existing ?? p.fresh!));
      const shoppingId = query.get('shopping');
      if (shoppingId) store.deleteShopping(shoppingId);
      if (editing) {
        toast('已儲存');
        back(`/item/${id}`);
      } else {
        lastPlacement = f.placement;
        const savedName = f.name.trim();
        toast(`已新增「${savedName}」`, { action: { label: '查看', run: () => go(`/item/${id}`) } });
        // 保留位置，其他欄位清空，方便連續登錄
        photos.forEach((p) => URL.revokeObjectURL(p.url));
        setPhotos([]);
        setF(fromItem(undefined, new URLSearchParams(), f.placement));
        setNameError(false);
        window.scrollTo(0, 0);
        nameRef.current?.focus();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), { error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} class="detail" noValidate>
      <PageHead title={editing ? '編輯物品' : '新增物品'} backTo={editing ? `/item/${itemId}` : '/'}>
        <button class="btn primary" type="submit" disabled={saving}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </PageHead>

      <div class="form-section">
        <PhotoEditor photos={photos} setPhotos={setPhotos} />
      </div>

      <div class="form-section field">
        <label for="name">名稱</label>
        <input
          id="name"
          ref={nameRef}
          class={`input ${nameError ? 'invalid' : ''}`}
          value={f.name}
          placeholder="例如：牙膏"
          autoFocus={!editing}
          maxLength={100}
          onInput={(e) => {
            set({ name: (e.target as HTMLInputElement).value });
            if (nameError) setNameError(false);
          }}
        />
        {nameError && <span class="error">請輸入名稱</span>}
      </div>

      <div class="form-section stack">
        <TagPicker kind="category" label="大分類" value={f.categoryId ? [f.categoryId] : []} onChange={(ids) => set({ categoryId: ids[0] ?? null })} />
        <TagPicker kind="tag" label="小標籤" multi value={f.tagIds} onChange={(ids) => set({ tagIds: ids })} />
        <TagPicker kind="brand" label="品牌" value={f.brandId ? [f.brandId] : []} onChange={(ids) => set({ brandId: ids[0] ?? null })} />
      </div>

      <div class="form-section field">
        <span class="field-label">位置</span>
        <LocationPicker value={f.placement} onChange={(p) => set({ placement: p })} />
      </div>

      <div class="form-section field">
        <label for="expiry">有效日期</label>
        <div class="row wrap">
          <input id="expiry" class="input" type="date" value={f.expiry} onInput={(e) => set({ expiry: (e.target as HTMLInputElement).value })} />
          {f.expiry && (
            <button type="button" class="btn small ghost" onClick={() => set({ expiry: '' })}>
              清除
            </button>
          )}
        </div>
        {f.expiry && (
          <div class="row wrap" style={{ marginTop: '4px' }}>
            <span class="muted">到期前</span>
            <NumInput value={f.notifyDays} placeholder={String(defaultDays)} onChange={(v) => set({ notifyDays: v })} />
            <span class="muted">天提醒</span>
          </div>
        )}
      </div>

      <div class="form-section field">
        <span class="field-label">使用週期</span>
        <div class="row wrap">
          <span class="muted">每</span>
          <NumInput value={f.usageEvery} min={1} placeholder="—" onChange={(v) => set({ usageEvery: v })} />
          <div class="seg" role="radiogroup" aria-label="單位">
            {(['day', 'week', 'month'] as const).map((u) => (
              <button type="button" key={u} class={f.usageUnit === u ? 'on' : ''} onClick={() => set({ usageUnit: u })}>
                {{ day: '天', week: '週', month: '月' }[u]}
              </button>
            ))}
          </div>
          <span class="muted">使用或更換一次</span>
        </div>
      </div>

      <div class="form-section field">
        <span class="field-label">數量</span>
        <div class="row wrap">
          <div class="stepper">
            <button type="button" aria-label="減少" onClick={() => set({ quantity: Math.max(0, (f.quantity ?? 0) - 1) })}>
              <Icon name="minus" size="sm" />
            </button>
            <input
              type="number"
              inputMode="numeric"
              aria-label="數量"
              value={f.quantity ?? ''}
              placeholder="—"
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                set({ quantity: v === '' ? null : Math.max(0, Math.floor(Number(v))) });
              }}
            />
            <button type="button" aria-label="增加" onClick={() => set({ quantity: (f.quantity ?? 0) + 1 })}>
              <Icon name="plus" size="sm" />
            </button>
          </div>
          <span class="muted">剩</span>
          <NumInput value={f.threshold} placeholder="—" onChange={(v) => set({ threshold: v })} />
          <span class="muted">個以下提醒補貨</span>
        </div>
      </div>

      <div class="form-section">
        <button class="btn primary block" type="submit" disabled={saving}>
          {saving ? '儲存中…' : editing ? '儲存' : '儲存，繼續新增'}
        </button>
        {!editing && <p class="small muted" style={{ textAlign: 'center' }}>儲存後會保留剛才選的位置</p>}
      </div>
    </form>
  );
}

// ───────── 照片 ─────────

function PhotoEditor(props: { photos: PhotoEntry[]; setPhotos: (fn: (p: PhotoEntry[]) => PhotoEntry[]) => void }) {
  const { photos, setPhotos } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const slotsRef = useRef<HTMLDivElement>(null);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS_PER_ITEM - photos.length;
    const list = [...files].slice(0, room);
    if (files.length > room) toast(`每個物品最多 ${MAX_PHOTOS_PER_ITEM} 張照片`);
    setBusy(true);
    try {
      for (const file of list) {
        const c = await compressPhoto(file);
        const url = photoUrl(c.data);
        setPhotos((p) => [...p, { key: Math.random().toString(36).slice(2), url, fresh: c }]);
      }
    } catch {
      toast('這張照片無法讀取，請換一張', { error: true });
    } finally {
      setBusy(false);
    }
  };

  // 拖曳換順序：按住照片左右移動
  const onDown = (e: PointerEvent, key: string) => {
    if ((e.target as HTMLElement).closest('.remove')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragKey(key);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragKey || !slotsRef.current) return;
    const slots = [...slotsRef.current.querySelectorAll<HTMLElement>('[data-key]')];
    const target = slots.find((el) => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    const to = target?.dataset.key;
    if (!to || to === dragKey) return;
    setPhotos((p) => {
      const from = p.findIndex((x) => x.key === dragKey);
      const idx = p.findIndex((x) => x.key === to);
      const next = [...p];
      const [moved] = next.splice(from, 1);
      next.splice(idx, 0, moved);
      return next;
    });
  };

  return (
    <div class="field">
      <div class="row">
        <span class="field-label grow">
          照片 <span class="small">（{photos.length}/{MAX_PHOTOS_PER_ITEM}，第一張是封面，按住拖曳換順序）</span>
        </span>
        <button type="button" class="btn small" aria-disabled="true" title="之後才會開放" onClick={() => toast('拍照辨識即將推出：拍商品照片自動填入名稱和品牌')}>
          <Icon name="sparkle" size="sm" />
          拍照辨識
          <span class="tag gray" style={{ marginLeft: '2px' }}>
            即將推出
          </span>
        </button>
      </div>
      <div class="photos" ref={slotsRef} onPointerMove={onMove as never} onPointerUp={() => setDragKey(null)} onPointerCancel={() => setDragKey(null)}>
        {photos.map((p, i) => (
          <div key={p.key} data-key={p.key} class={`photo-slot ${dragKey === p.key ? 'dragging' : ''}`} onPointerDown={(e) => onDown(e as PointerEvent, p.key)}>
            <img src={p.url} alt={`照片 ${i + 1}`} draggable={false} />
            {i === 0 && <span class="cover">封面</span>}
            <button type="button" class="remove" aria-label="移除這張照片" onClick={() => setPhotos((x) => x.filter((y) => y.key !== p.key))}>
              <Icon name="x" size="sm" />
            </button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS_PER_ITEM && (
          <>
            <button type="button" class="photo-slot add" onClick={() => cameraRef.current?.click()} disabled={busy}>
              <Icon name="camera" />
              {busy ? '處理中…' : '拍照'}
            </button>
            <button type="button" class="photo-slot add" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Icon name="image" />
              相簿
            </button>
          </>
        )}
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => addFiles((e.target as HTMLInputElement).files).then(() => ((e.target as HTMLInputElement).value = ''))} />
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles((e.target as HTMLInputElement).files).then(() => ((e.target as HTMLInputElement).value = ''))} />
    </div>
  );
}

// ───────── 標籤：同一個畫面點選或新增（刪除只在設定 › 標籤管理） ─────────

function TagPicker(props: { kind: TagKind; label: string; multi?: boolean; value: string[]; onChange: (ids: string[]) => void }) {
  useHome();
  const tags = store.tagsOfKind(props.kind);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');

  const toggle = (id: string) => {
    if (props.multi) props.onChange(props.value.includes(id) ? props.value.filter((x) => x !== id) : [...props.value, id]);
    else props.onChange(props.value[0] === id ? [] : [id]);
  };
  const add = () => {
    if (!text.trim()) {
      setAdding(false);
      return;
    }
    attempt(() => {
      const id = store.addTag(text, props.kind);
      if (props.multi) props.onChange(props.value.includes(id) ? props.value : [...props.value, id]);
      else props.onChange([id]);
      setText('');
      setAdding(false);
    });
  };

  return (
    <div class="field">
      <span class="field-label">
        {props.label}
        {!props.multi && props.kind === 'category' && <span class="small">（沒選就是「未分類」）</span>}
        {props.multi && <span class="small">（可多選）</span>}
      </span>
      <div class="chips wrap">
        {tags.map((t) => (
          <button type="button" key={t.id} class={`chip ${props.value.includes(t.id) ? 'on' : ''}`} onClick={() => toggle(t.id)} aria-pressed={props.value.includes(t.id)}>
            {props.value.includes(t.id) && <Icon name="check" size="sm" />}
            {t.name}
          </button>
        ))}
        {adding ? (
          <span class="chip add on">
            <input
              autoFocus
              value={text}
              placeholder={`新${props.label}`}
              maxLength={30}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add();
                }
                if (e.key === 'Escape') setAdding(false);
              }}
              onBlur={add}
            />
          </span>
        ) : (
          <button type="button" class="chip add" onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            新增
          </button>
        )}
      </div>
    </div>
  );
}
