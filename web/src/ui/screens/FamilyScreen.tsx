// 家庭管理：代碼（可複製）、成員、建立者可移除成員／改密碼／改家庭名稱，自己改暱稱。

import { useState } from 'preact/hooks';
import { attempt, confirmDialog, go, PageHead, Sheet, store, toast, useHome, useRoute } from '../core';
import { Icon } from '../icons';

export function FamilyScreen() {
  const state = useHome();
  const route = useRoute();
  const created = route.query.get('created') === '1';
  const [sheet, setSheet] = useState<null | 'nick' | 'name' | 'password'>(null);
  const isOwner = store.isFamilyOwner;
  const family = state.family;
  const code = state.familyId ?? '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast('已複製家庭代碼');
    } catch {
      toast('無法自動複製，請手動記下代碼', { error: true });
    }
  };
  const removeMember = async (uid: string, name: string) => {
    if (await confirmDialog(`把「${name}」移出家庭？`, { message: '對方會立刻看不到家裡的資料。之後要用代碼和密碼重新加入。', ok: '移出', danger: true })) {
      attempt(() => store.removeMember(uid), `已移出「${name}」`);
    }
  };

  return (
    <div class="detail">
      <PageHead title="家庭管理" backTo={created ? undefined : '/settings'} />
      {created && (
        <div class="notice green" style={{ marginBottom: '14px' }}>
          <Icon name="check" />
          <span class="grow">家庭建立好了！把下面的代碼和你設定的密碼告訴家人，他們就能加入。</span>
        </div>
      )}

      <div class="stack" style={{ marginBottom: '8px' }}>
        <span class="small muted">家庭代碼</span>
        <div class="code-big">{code}</div>
        <div class="row">
          <button class="btn" onClick={copy}>
            <Icon name="copy" size="sm" />
            複製代碼
          </button>
          {isOwner && (
            <button class="btn ghost" onClick={() => setSheet('password')}>
              <Icon name="key" size="sm" />
              變更密碼
            </button>
          )}
          {created && (
            <button class="btn primary" style={{ marginLeft: 'auto' }} onClick={() => go('/', true)}>
              開始使用
            </button>
          )}
        </div>
      </div>

      <div class="detail-block">
        <div class="row">
          <div class="grow">
            <div class="small muted">家庭名稱</div>
            <div>{family?.name}</div>
          </div>
          {isOwner && (
            <button class="btn small ghost" onClick={() => setSheet('name')}>
              <Icon name="edit" size="sm" />
              改名
            </button>
          )}
        </div>
      </div>

      <div class="detail-block">
        <div class="section-head plain-head" style={{ cursor: 'default' }}>
          <h2>成員</h2>
          <span class="count">{state.members.length}</span>
        </div>
        <ul class="list">
          {state.members.map((m) => {
            const me = m.id === state.uid;
            const owner = m.id === family?.ownerUid;
            return (
              <li key={m.id} class="list-row compact">
                <span class="thumb">
                  <Icon name="users" size="sm" />
                </span>
                <div class="grow ellipsis">
                  {m.nickname}
                  {me && <span class="muted">（你）</span>}
                </div>
                {owner && <span class="tag green">建立者</span>}
                {me ? (
                  <button class="btn small ghost" onClick={() => setSheet('nick')}>
                    改暱稱
                  </button>
                ) : (
                  isOwner && (
                    <button class="btn small ghost icon-only" aria-label={`移出${m.nickname}`} onClick={() => removeMember(m.id, m.nickname)}>
                      <Icon name="x" size="sm" />
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
        <p class="small muted">私人房間只有建立的人看得到，其他成員看不到裡面的東西。</p>
      </div>

      {sheet === 'nick' && (
        <TextSheet title="改暱稱" label="暱稱" initial={state.members.find((m) => m.id === state.uid)?.nickname ?? ''} max={30} onClose={() => setSheet(null)} onSave={(v) => store.updateNickname(v)} />
      )}
      {sheet === 'name' && <TextSheet title="家庭名稱" label="家庭名稱" initial={family?.name ?? ''} max={50} onClose={() => setSheet(null)} onSave={(v) => store.renameFamily(v)} />}
      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function TextSheet(props: { title: string; label: string; initial: string; max: number; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(props.initial);
  const [err, setErr] = useState('');
  const save = (e: Event) => {
    e.preventDefault();
    if (!v.trim()) return setErr(`請輸入${props.label}`);
    if (attempt(() => props.onSave(v), '已儲存')) props.onClose();
  };
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="txt">{props.label}</label>
          <input id="txt" class={`input ${err ? 'invalid' : ''}`} value={v} maxLength={props.max} autoFocus onInput={(e) => (setV((e.target as HTMLInputElement).value), setErr(''))} />
          {err && <span class="error">{err}</span>}
        </div>
        <div class="sheet-actions">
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

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: Event) => {
    e.preventDefault();
    if (pw.length < 4) return setErr('密碼至少 4 個字');
    setBusy(true);
    try {
      await store.changePassword(pw);
      toast('已變更密碼');
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
      setBusy(false);
    }
  };
  return (
    <Sheet title="變更家庭密碼" onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <div class="field">
          <label for="pw">新密碼</label>
          <input id="pw" type="password" autoComplete="new-password" class={`input ${err ? 'invalid' : ''}`} value={pw} autoFocus onInput={(e) => (setPw((e.target as HTMLInputElement).value), setErr(''))} />
          {err ? <span class="error">{err}</span> : <span class="hint">已經加入的家人不受影響；之後新加入的人要用新密碼。需要網路。</span>}
        </div>
        <div class="sheet-actions">
          <button type="button" class="btn" onClick={onClose}>
            取消
          </button>
          <button class="btn primary" type="submit" disabled={busy}>
            {busy ? '變更中…' : '變更密碼'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
