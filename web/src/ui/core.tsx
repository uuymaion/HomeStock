// UI 共用：資料 hook、網址路由、提示訊息、確認視窗、常用元件。

import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createHomeStore, photoUrl, statusText, type HomeState, type Item, type ItemStatus } from '../index';
import type { Bytes } from 'firebase/firestore';
import { Icon, type IconName } from './icons';

export const store = createHomeStore();

/** 取得目前資料；資料變動時重畫 */
export function useHome(): HomeState {
  const [state, setState] = useState(store.getState());
  useEffect(() => {
    setState(store.getState());
    return store.subscribe(setState);
  }, []);
  return state;
}

// ───────── 路由（#/path?query） ─────────

export interface Route {
  path: string;
  parts: string[];
  query: URLSearchParams;
}

function parseHash(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs ?? '') };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string, replace = false) {
  const url = '#' + path;
  const depth = (history.state?.depth as number | undefined) ?? 0;
  if (replace) history.replaceState({ depth }, '', url);
  else history.pushState({ depth: depth + 1 }, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo(0, 0);
}

/** 回上一頁；如果是直接開這個網址進來的（沒有上一頁），就到 fallback */
export function back(fallback = '/') {
  if (((history.state?.depth as number | undefined) ?? 0) > 0) history.back();
  else go(fallback, true);
}

// ───────── 提示訊息 ─────────

export interface Toast {
  id: number;
  text: string;
  error?: boolean;
  action?: { label: string; run: () => void };
}

let toasts: Toast[] = [];
const toastListeners = new Set<(t: Toast[]) => void>();
let toastSeq = 0;

export function toast(text: string, opts: { error?: boolean; action?: Toast['action']; ms?: number } = {}) {
  const t: Toast = { id: ++toastSeq, text, error: opts.error, action: opts.action };
  toasts = [...toasts.slice(-2), t];
  toastListeners.forEach((fn) => fn(toasts));
  setTimeout(() => dismissToast(t.id), opts.ms ?? (opts.action ? 6000 : 2600));
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  toastListeners.forEach((fn) => fn(toasts));
}

export function Toasts() {
  const [list, setList] = useState(toasts);
  useEffect(() => {
    toastListeners.add(setList);
    return () => toastListeners.delete(setList);
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={`toast ${t.error ? 'error' : ''}`}>
          {t.error && <Icon name="info" size="sm" class="" />}
          <span class="grow">{t.text}</span>
          {t.action && (
            <button
              class="btn small primary"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** 執行一個可能丟出錯誤的動作；出錯時顯示訊息，回傳是否成功 */
export function attempt(fn: () => void, success?: string): boolean {
  try {
    fn();
    if (success) toast(success);
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), { error: true });
    return false;
  }
}

// ───────── 彈出視窗 ─────────

export function Sheet(props: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <div class="overlay" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class="sheet" role="dialog" aria-label={props.title} style={props.wide ? { maxWidth: '760px' } : undefined}>
        <div class="sheet-head">
          <h3>{props.title}</h3>
          <button class="btn ghost icon-only" onClick={props.onClose} aria-label="關閉">
            <Icon name="x" />
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

interface ConfirmState {
  title: string;
  message?: string;
  ok: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
let confirmSetter: ((c: ConfirmState | null) => void) | null = null;

/** 二次確認，例如刪除前 */
export function confirmDialog(title: string, opts: { message?: string; ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    confirmSetter?.({ title, message: opts.message, ok: opts.ok ?? '確定', danger: opts.danger, resolve });
  });
}

export function ConfirmHost() {
  const [c, setC] = useState<ConfirmState | null>(null);
  confirmSetter = setC;
  if (!c) return null;
  const done = (v: boolean) => {
    c.resolve(v);
    setC(null);
  };
  return (
    <Sheet title={c.title} onClose={() => done(false)}>
      {c.message && <p class="muted" style={{ marginTop: 0 }}>{c.message}</p>}
      <div class="sheet-actions">
        <button class="btn" onClick={() => done(false)}>
          取消
        </button>
        <button class={`btn ${c.danger ? 'danger' : 'primary'}`} onClick={() => done(true)} autoFocus>
          {c.ok}
        </button>
      </div>
    </Sheet>
  );
}

// ───────── 常用元件 ─────────

/** 照片 Bytes → 圖片網址（自動釋放） */
export function useBytesUrl(bytes: Bytes | null | undefined): string | null {
  const url = useMemo(() => (bytes ? photoUrl(bytes) : null), [bytes]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

export function Thumb({ item, size }: { item?: Item | null; size?: number }) {
  const url = useBytesUrl(item?.coverThumb);
  const style = size ? { width: `${size}px`, height: `${size}px` } : undefined;
  return (
    <span class="thumb" style={style}>
      {url ? <img src={url} alt="" loading="lazy" /> : <Icon name="box" size="sm" />}
    </span>
  );
}

export function statusColor(s: ItemStatus): 'red' | 'orange' | 'green' {
  if (s.kind === 'expired') return 'red';
  if (s.kind === 'useDue') return 'green';
  return 'orange';
}

export function StatusTags({ statuses }: { statuses: ItemStatus[] }) {
  if (!statuses.length) return null;
  return (
    <span class="row" style={{ gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {statuses.map((s) => (
        <span key={s.kind} class={`tag ${statusColor(s)}`}>
          {statusText(s)}
        </span>
      ))}
    </span>
  );
}

export function PrivateLabel() {
  return (
    <span class="label-private">
      <Icon name="lock" size="sm" />
      私人
    </span>
  );
}

export function Empty(props: { icon?: IconName; text: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <Icon name={props.icon ?? 'box'} />
      <div>{props.text}</div>
      {props.children}
    </div>
  );
}

export function PageHead(props: { title: string; backTo?: string; children?: ComponentChildren }) {
  return (
    <div class="page-head">
      {props.backTo !== undefined && (
        <button class="btn ghost icon-only back" onClick={() => back(props.backTo)} aria-label="返回">
          <Icon name="chevL" />
        </button>
      )}
      <h1 class="page-title grow ellipsis">{props.title}</h1>
      {props.children}
    </div>
  );
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label class="switch" style={props.disabled ? { opacity: 0.5 } : undefined}>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)} />
      <span class="track" />
      <span>{props.label}</span>
    </label>
  );
}

/** 數字輸入：空白＝null */
export function NumInput(props: { value: number | null; onChange: (v: number | null) => void; min?: number; placeholder?: string; invalid?: boolean; id?: string }) {
  return (
    <input
      id={props.id}
      class={`input num ${props.invalid ? 'invalid' : ''}`}
      type="number"
      inputMode="numeric"
      min={props.min ?? 0}
      placeholder={props.placeholder}
      value={props.value ?? ''}
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value;
        props.onChange(v === '' ? null : Math.max(props.min ?? 0, Math.floor(Number(v))));
      }}
    />
  );
}

/** 連線與同步狀態：低干擾的小指示 */
export function SyncIndicator({ state }: { state: HomeState }) {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (!online)
    return (
      <span class="sync offline" title="沒有網路：可以照常使用，連線後會自動同步">
        <span class="dot" />
        離線中{state.hasPendingWrites ? '・待同步' : ''}
      </span>
    );
  if (state.hasPendingWrites)
    return (
      <span class="sync pending">
        <span class="dot" />
        同步中
      </span>
    );
  return (
    <span class="sync" title="資料已同步">
      <span class="dot" />
      已同步
    </span>
  );
}

/** 進入畫面時捲到頂端 */
export function useScrollTop(dep: unknown) {
  useLayoutEffect(() => window.scrollTo(0, 0), [dep]);
}

/** 只在第一次 render 建立的值 */
export function useOnce<T>(fn: () => T): T {
  const ref = useRef<{ v: T } | null>(null);
  if (!ref.current) ref.current = { v: fn() };
  return ref.current.v;
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

export function toDateInput(d: Date | null | undefined): string {
  if (!d) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromDateInput(v: string): Date | null {
  if (!v) return null;
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, m - 1, d);
}
