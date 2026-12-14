// 標籤管理：改名、刪除（刪除只在這裡做；新增在物品表單裡）。

import { useState } from 'preact/hooks';
import type { Tag, TagKind } from '../../index';
import { attempt, confirmDialog, Empty, PageHead, Sheet, store, useHome } from '../core';
import { Icon } from '../icons';

const KINDS: { kind: TagKind; label: string; hint: string }[] = [
  { kind: 'category', label: '大分類', hint: '每個物品一個，首頁可以用來切換' },
  { kind: 'tag', label: '小標籤', hint: '每個物品可以有很多個' },
  { kind: 'brand', label: '品牌', hint: '每個物品一個' },
];

export function TagManager() {
  const state = useHome();
  const [kind, setKind] = useState<TagKind>('category');
  const [editing, setEditing] = useState<Tag | null>(null);
  const tags = store.tagsOfKind(kind);
  const field = kind === 'category' ? 'categoryId' : kind === 'brand' ? 'brandId' : null;
  const usage = (t: Tag) => state.items.filter((i) => (field ? i[field] === t.id : i.tagIds.includes(t.id))).length;
  const info = KINDS.find((k) => k.kind === kind)!;

  return (
    <div class="detail">
      <PageHead title="標籤管理" backTo="/settings" />
      <div class="seg" style={{ marginBottom: '8px' }} role="tablist">
        {KINDS.map((k) => (
          <button key={k.kind} role="tab" aria-selected={kind === k.kind} class={kind === k.kind ? 'on' : ''} onClick={() => setKind(k.kind)}>
            {k.label}
            <span class="small muted">{store.tagsOfKind(k.kind).length}</span>
          </button>
        ))}
      </div>
      <p class="small muted">{info.hint}。新增請在新增／編輯物品時直接輸入。</p>
      {tags.length === 0 ? (
        <Empty icon="tag" text={`還沒有${info.label}。`} />
      ) : (
        <ul class="list">
          {tags.map((t) => {
            const n = usage(t);
            return (
              <li key={t.id} class="list-row compact" onClick={() => setEditing(t)}>
                <Icon name="tag" size="sm" />
                <div class="grow ellipsis">{t.name}</div>
                <span class="small muted">{n ? `${n} 個物品` : '沒有使用'}</span>
                <Icon name="edit" size="sm" class="chev" />
              </li>
            );
          })}
        </ul>
      )}
      {editing && <TagSheet tag={editing} label={info.label} used={usage(editing)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TagSheet(props: { tag: Tag; label: string; used: number; onClose: () => void }) {
  const [name, setName] = useState(props.tag.name);
  const [err, setErr] = useState('');
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return setErr('名稱不能空白');
    if (attempt(() => store.renameTag(props.tag.id, name), '已改名')) props.onClose();
  };
  const remove = async () => {
    const ok = await confirmDialog(`刪除${props.label}「${props.tag.name}」？`, {
      message: props.used ? `有 ${props.used} 個物品用到它，刪除後這些物品會變成沒有這個${props.label}（物品本身不會刪除）。` : '目前沒有物品用到它。',
      ok: '刪除',
      danger: true,
    });
    if (ok && attempt(() => store.deleteTag(props.tag.id), '已刪除')) props.onClose();
  };
  return (
    <Sheet title={`編輯${props.label}`} onClose={props.onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="tag-name">名稱</label>
          <input id="tag-name" class={`input ${err ? 'invalid' : ''}`} value={name} maxLength={30} autoFocus onInput={(e) => (setName((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="sheet-actions">
          <button type="button" class="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>
            <Icon name="trash" size="sm" />
            刪除
          </button>
          <button type="button" class="btn" onClick={props.onClose}>
            取消
          </button>
          <button class="btn primary" type="submit">
            儲存
          </button>
        </div>
      </form>
    </Sheet>
  );
}
