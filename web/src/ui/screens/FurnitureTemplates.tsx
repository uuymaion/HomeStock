// 自訂傢俱：全家共用的樣板。刪除樣板不影響已經擺在地圖上的傢俱。

import { useState } from 'preact/hooks';
import { attempt, confirmDialog, Empty, NumInput, PageHead, Sheet, store, useHome } from '../core';
import { FURNITURE_ICONS, Icon } from '../icons';

export function FurnitureTemplates({ openNew }: { openNew: boolean }) {
  const state = useHome();
  const [adding, setAdding] = useState(openNew);
  const remove = async (id: string, name: string) => {
    const placed = state.furniture.filter((f) => f.kind === 'custom' && f.name === name).length;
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
        內建的有桌子、床、椅子。其他像冰箱、沙發、洗衣機，可以在這裡做成樣板，全家都能用。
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
                <Icon name={t.icon} size="sm" />
              </span>
              <div class="grow">
                <div class="title ellipsis">{t.name}</div>
                <div class="sub">
                  {t.w} × {t.h} 格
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
  const [icon, setIcon] = useState<string>('fridge');
  const [w, setW] = useState<number | null>(1);
  const [h, setH] = useState<number | null>(1);
  const [err, setErr] = useState('');
  const badSize = (v: number | null) => v == null || v < 1 || v > 20;
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('請輸入名稱');
    if (badSize(w) || badSize(h)) return;
    if (attempt(() => store.addFurnitureTemplate({ name, icon, w: w!, h: h! }), `已新增「${name.trim()}」`)) onClose();
  };
  return (
    <Sheet title="新增自訂傢俱" onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="tpl-name">名稱</label>
          <input id="tpl-name" class={`input ${err ? 'invalid' : ''}`} value={name} autoFocus maxLength={20} placeholder="例如：冰箱" onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="field">
          <span class="field-label">圖示</span>
          <div class="icon-grid" role="radiogroup" aria-label="圖示">
            {FURNITURE_ICONS.map((n) => (
              <button type="button" key={n} role="radio" aria-checked={icon === n} aria-label={n} class={icon === n ? 'on' : ''} onClick={() => setIcon(n)}>
                <Icon name={n} />
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label">預設大小（格）</span>
          <div class="row">
            <span>寬</span>
            <NumInput value={w} min={1} onChange={setW} invalid={badSize(w)} />
            <span>×</span>
            <span>長</span>
            <NumInput value={h} min={1} onChange={setH} invalid={badSize(h)} />
          </div>
          <span class="hint">擺到地圖上之後還可以再調整大小或旋轉。</span>
        </div>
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
