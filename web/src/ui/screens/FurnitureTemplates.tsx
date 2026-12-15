// 自訂傢俱：全家共用的樣板（外觀、大小、可以放東西的層格和層名）。刪除樣板不影響已經擺在地圖上的傢俱。

import { useState } from 'preact/hooks';
import { BUILTIN_FURNITURE, type FurnitureKind } from '../../index';
import { attempt, confirmDialog, Empty, NumInput, PageHead, Sheet, store, useHome } from '../core';
import { FurnitureThumb } from '../furnitureArt';
import { Icon } from '../icons';
import { KindPicker, StorageEditor, type StorageValue } from '../sheets';

export function FurnitureTemplates({ openNew }: { openNew: boolean }) {
  const state = useHome();
  const [adding, setAdding] = useState(openNew);
  const remove = async (id: string, name: string) => {
    const placed = state.cabinets.filter((f) => f.name === name).length;
    const ok = await confirmDialog(`刪除「${name}」樣板？`, {
      message: placed ? `地圖上已經擺好的 ${placed} 件不會被刪除，只是之後不能再新增。` : '之後就不能再從清單新增這種傢俱。',
      ok: '刪除樣板',
      danger: true,
    });
    if (ok) attempt(() => store.deleteFurnitureTemplate(id), '已刪除樣板');
  };
  return (
    <div>
      <PageHead title="自訂傢俱" backTo="/map">
        <button class="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size="sm" />
          新增
        </button>
      </PageHead>
      <p class="small muted" style={{ marginTop: 0 }}>
        常用的尺寸、收納設定可以做成樣板，例如「衣櫃 3×1、上層／吊衣區／抽屜」，全家都能直接拿來擺。
      </p>
      {state.furnitureTemplates.length === 0 ? (
        <Empty icon="sofa" text="還沒有自訂傢俱。">
          <button class="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size="sm" />
            新增自訂傢俱
          </button>
        </Empty>
      ) : (
        <ul class="list">
          {state.furnitureTemplates.map((t) => (
            <li key={t.id} class="list-row compact">
              <span class="thumb">
                <FurnitureThumb kind={t.kind} w={t.w} h={t.h} />
              </span>
              <div class="grow">
                <div class="title ellipsis">{t.name}</div>
                <div class="sub">
                  {BUILTIN_FURNITURE[t.kind].name}・{t.w} × {t.h} 格・{t.shelfCols.length ? `可以放東西（${t.shelfCols.length} 層）` : '擺設'}
                </div>
              </div>
              <button class="btn ghost icon-only small" aria-label={`刪除${t.name}`} onClick={() => remove(t.id, t.name)}>
                <Icon name="trash" size="sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && <TemplateSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

function TemplateSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<FurnitureKind>('cabinet');
  const [w, setW] = useState<number | null>(2);
  const [h, setH] = useState<number | null>(1);
  const [storage, setStorage] = useState<StorageValue>({ cols: [2, 2, 2], names: [null, null, null] });
  // 換外觀時，大小和收納預設跟著換（使用者改過就不動）
  const [touched, setTouched] = useState({ size: false, storage: false });
  const pickKind = (k: FurnitureKind) => {
    setKind(k);
    const b = BUILTIN_FURNITURE[k];
    if (!touched.size) (setW(b.w), setH(b.h));
    if (!touched.storage) setStorage({ cols: [...b.shelfCols], names: b.shelfCols.map(() => null) });
  };
  const [err, setErr] = useState('');
  const badSize = (v: number | null) => v == null || v < 1 || v > 20;
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入名稱');
    if (badSize(w) || badSize(h)) return;
    const ok = attempt(
      () => store.addFurnitureTemplate({ name, kind, w: w!, h: h!, shelfCols: storage.cols, shelfNames: storage.names }),
      `已新增「${name.trim()}」`,
    );
    if (ok) onClose();
  };
  return (
    <Sheet title="新增自訂傢俱" onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="tpl-name">名稱</label>
          <input id="tpl-name" class={`input ${err ? 'invalid' : ''}`} value={name} autoFocus maxLength={20} placeholder="例如：衣櫃" onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="field">
          <span class="field-label">外觀</span>
          <KindPicker value={kind} onChange={pickKind} />
        </div>
        <div class="field">
          <span class="field-label">預設大小（格）</span>
          <div class="row">
            <span>寬</span>
            <NumInput value={w} min={1} onChange={(v) => (setW(v), setTouched((t) => ({ ...t, size: true })))} invalid={badSize(w)} />
            <span>×</span>
            <span>長</span>
            <NumInput value={h} min={1} onChange={(v) => (setH(v), setTouched((t) => ({ ...t, size: true })))} invalid={badSize(h)} />
          </div>
          <span class="hint">擺到地圖上之後還可以再調整大小或旋轉。</span>
        </div>
        <StorageEditor value={storage} onChange={(v) => (setStorage(v), setTouched((t) => ({ ...t, storage: true })))} />
        <div class="sheet-actions">
          <button type="button" class="btn" onClick={onClose}>
            取消
          </button>
          <button class="btn primary" type="submit">
            新增
          </button>
        </div>
      </form>
    </Sheet>
  );
}
