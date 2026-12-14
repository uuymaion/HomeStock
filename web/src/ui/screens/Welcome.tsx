// 首次開啟：建立家庭／加入家庭兩條清楚的路。錯誤指向欄位，不清掉其他欄位。

import { useState } from 'preact/hooks';
import { dataMode, DEMO_CODE, DEMO_PASSWORD, HomeError, isValidFamilyCode, normalizeFamilyCode } from '../../index';
import { go, store, Toasts } from '../core';
import { Icon } from '../icons';

type Errors = Partial<Record<'familyName' | 'nickname' | 'password' | 'code' | 'form', string>>;

function errorFor(e: unknown, fields: (keyof Errors)[]): Errors {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof HomeError) {
    if (e.code === 'wrong-code-or-password') return { code: '代碼或密碼不對', password: '代碼或密碼不對' };
    if (e.code === 'offline') return { form: '需要網路才能建立或加入家庭，連上網路後再試一次。' };
    if (e.code === 'invalid') {
      if (msg.includes('暱稱') && fields.includes('nickname')) return { nickname: msg };
      if (msg.includes('家庭名稱') && fields.includes('familyName')) return { familyName: msg };
      if (msg.includes('密碼')) return { password: msg };
    }
  }
  return { form: msg };
}

export function Welcome() {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  return (
    <div class="welcome">
      <h1 class="logo">
        Home<b style={{ color: 'var(--brand)' }}>Stock</b>
      </h1>
      <p class="muted" style={{ marginTop: 0 }}>
        家裡的東西放在哪、什麼快過期、什麼該補貨，全家一起看。
      </p>

      <div class="seg" style={{ width: '100%', margin: '20px 0 18px' }} role="tablist">
        <button role="tab" aria-selected={tab === 'create'} class={tab === 'create' ? 'on grow' : 'grow'} onClick={() => setTab('create')}>
          <Icon name="home" size="sm" />
          建立新家庭
        </button>
        <button role="tab" aria-selected={tab === 'join'} class={tab === 'join' ? 'on grow' : 'grow'} onClick={() => setTab('join')}>
          <Icon name="users" size="sm" />
          加入家人的家庭
        </button>
      </div>

      {tab === 'create' ? <CreateForm /> : <JoinForm />}

      {dataMode === 'demo' && <DemoCard onUse={() => setTab('join')} />}
      <Toasts />
    </div>
  );
}

function Field(props: { id: string; label: string; error?: string; hint?: string; children: preact.ComponentChildren }) {
  return (
    <div class="field">
      <label for={props.id}>{props.label}</label>
      {props.children}
      {props.error ? <span class="error">{props.error}</span> : props.hint ? <span class="hint">{props.hint}</span> : null}
    </div>
  );
}

function CreateForm() {
  const [familyName, setFamilyName] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: Event) => {
    e.preventDefault();
    const errs: Errors = {};
    if (!familyName.trim()) errs.familyName = '請輸入家庭名稱';
    if (!nickname.trim()) errs.nickname = '請輸入你的暱稱';
    if (password.length < 4) errs.password = '密碼至少 4 個字';
    setErrors(errs);
    if (Object.keys(errs).length || busy) return;
    setBusy(true);
    try {
      await store.createFamily({ familyName, nickname, password });
      go('/settings/family?created=1', true);
    } catch (err) {
      setErrors(errorFor(err, ['familyName', 'nickname', 'password']));
      setBusy(false);
    }
  };

  const clear = (k: keyof Errors) => setErrors((x) => ({ ...x, [k]: undefined, form: undefined }));
  return (
    <form class="stack" onSubmit={submit} noValidate>
      <Field id="w-family" label="家庭名稱" error={errors.familyName}>
        <input id="w-family" class={`input ${errors.familyName ? 'invalid' : ''}`} value={familyName} placeholder="例如：王家" maxLength={50} onInput={(e) => (setFamilyName((e.target as HTMLInputElement).value), clear('familyName'))} />
      </Field>
      <Field id="w-nick" label="你的暱稱" error={errors.nickname} hint="家人會看到這個名字">
        <input id="w-nick" class={`input ${errors.nickname ? 'invalid' : ''}`} value={nickname} placeholder="例如：媽媽" maxLength={30} onInput={(e) => (setNickname((e.target as HTMLInputElement).value), clear('nickname'))} />
      </Field>
      <Field id="w-pass" label="家庭密碼" error={errors.password} hint="家人加入時要輸入；建立後可以在家庭管理變更">
        <input id="w-pass" type="password" autoComplete="new-password" class={`input ${errors.password ? 'invalid' : ''}`} value={password} onInput={(e) => (setPassword((e.target as HTMLInputElement).value), clear('password'))} />
      </Field>
      {errors.form && <div class="error">{errors.form}</div>}
      <button class="btn primary block" type="submit" disabled={busy}>
        {busy ? '建立中…' : '建立家庭'}
      </button>
      <p class="small muted">建立後會產生 6 碼家庭代碼，把代碼和密碼告訴家人就能加入。</p>
    </form>
  );
}

function JoinForm(props: { preset?: { code: string; password: string } }) {
  const [code, setCode] = useState(props.preset?.code ?? '');
  const [password, setPassword] = useState(props.preset?.password ?? '');
  const [nickname, setNickname] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: Event) => {
    e.preventDefault();
    const errs: Errors = {};
    if (!isValidFamilyCode(normalizeFamilyCode(code))) errs.code = '家庭代碼是 6 個英文或數字';
    if (!password) errs.password = '請輸入家庭密碼';
    if (!nickname.trim()) errs.nickname = '請輸入你的暱稱';
    setErrors(errs);
    if (Object.keys(errs).length || busy) return;
    setBusy(true);
    try {
      await store.joinFamily({ code, password, nickname });
      go('/', true);
    } catch (err) {
      setErrors(errorFor(err, ['nickname', 'password', 'code']));
      setBusy(false);
    }
  };
  const clear = (...ks: (keyof Errors)[]) => setErrors((x) => ({ ...x, ...Object.fromEntries(ks.map((k) => [k, undefined])), form: undefined }));

  return (
    <form class="stack" onSubmit={submit} noValidate>
      <Field id="w-code" label="家庭代碼" error={errors.code} hint="6 個英文或數字，大小寫都可以">
        <input
          id="w-code"
          class={`input ${errors.code ? 'invalid' : ''}`}
          style={{ letterSpacing: '0.15em', textTransform: 'uppercase' }}
          value={code}
          maxLength={8}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="例如：HSTK26"
          onInput={(e) => (setCode((e.target as HTMLInputElement).value), clear('code', 'password'))}
        />
      </Field>
      <Field id="w-jpass" label="家庭密碼" error={errors.password}>
        <input id="w-jpass" type="password" autoComplete="current-password" class={`input ${errors.password ? 'invalid' : ''}`} value={password} onInput={(e) => (setPassword((e.target as HTMLInputElement).value), clear('password', 'code'))} />
      </Field>
      <Field id="w-jnick" label="你的暱稱" error={errors.nickname} hint="家人會看到這個名字">
        <input id="w-jnick" class={`input ${errors.nickname ? 'invalid' : ''}`} value={nickname} placeholder="例如：小明" maxLength={30} onInput={(e) => (setNickname((e.target as HTMLInputElement).value), clear('nickname'))} />
      </Field>
      {errors.form && <div class="error">{errors.form}</div>}
      <button class="btn primary block" type="submit" disabled={busy}>
        {busy ? '加入中…' : '加入家庭'}
      </button>
    </form>
  );
}

function DemoCard(props: { onUse: () => void }) {
  const [busy, setBusy] = useState(false);
  const enter = async () => {
    setBusy(true);
    try {
      await store.joinFamily({ code: DEMO_CODE, password: DEMO_PASSWORD, nickname: '我' });
      go('/', true);
    } catch {
      setBusy(false);
      props.onUse();
    }
  };
  return (
    <div class="notice green" style={{ marginTop: '28px', alignItems: 'flex-start' }}>
      <Icon name="info" />
      <div class="grow stack" style={{ gap: '6px' }}>
        <div>
          <b>示範模式</b>：資料只存在這個瀏覽器，不會上傳。
        </div>
        <div class="small muted">
          已經準備好一個示範家庭「示範之家」：代碼 <b>{DEMO_CODE}</b>、密碼 <b>{DEMO_PASSWORD}</b>。
        </div>
        <div>
          <button class="btn small primary" onClick={enter} disabled={busy}>
            {busy ? '進入中…' : '直接進入示範家庭'}
          </button>
        </div>
      </div>
    </div>
  );
}
