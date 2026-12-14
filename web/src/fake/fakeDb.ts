// 示範模式用的「假資料庫」：模仿 Firestore 的一小部分行為，資料存在這台裝置的瀏覽器（localStorage）。
// 不連網路、不需要 Firebase 帳號，用來在電腦上先試 UI。正式上線時改成 Firebase（見 README）。
//
// 只實作 HomeStore 用到的功能：文件讀寫、批次寫入、== 條件查詢、即時監聽。
// 權限只模擬兩件事：家庭代碼不能重複、加入家庭要密碼正確。

import { Bytes, FieldValue, serverTimestamp, Timestamp } from 'firebase/firestore';

type Data = Record<string, unknown>;
type Listener = () => void;

const STORAGE_KEY = 'homestock.demo.db';

export class FakeAuth {
  currentUser: { uid: string } | null = null;
  private key = 'homestock.demo.uid';

  async authStateReady() {
    const uid = localStorage.getItem(this.key);
    if (uid) this.currentUser = { uid };
  }

  async signIn() {
    const uid = 'demo-' + randomId(20);
    localStorage.setItem(this.key, uid);
    this.currentUser = { uid };
    return { user: this.currentUser };
  }
}

export class FakeDb {
  readonly docs = new Map<string, Data>();
  private listeners = new Set<Listener>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private persist = true) {
    if (persist) this.load();
  }

  // ───────── 路徑 ─────────

  ref(path: string): FakeRef {
    return new FakeRef(this, path);
  }

  /** 某個集合底下（直接子層）的所有文件 */
  list(collectionPath: string): [string, Data][] {
    const prefix = collectionPath + '/';
    const depth = collectionPath.split('/').length + 1;
    return [...this.docs].filter(([p]) => p.startsWith(prefix) && p.split('/').length === depth);
  }

  // ───────── 寫入 ─────────

  commit(ops: FakeOp[]) {
    for (const op of ops) this.check(op);
    for (const op of ops) {
      if (op.type === 'delete') this.docs.delete(op.path);
      else if (op.type === 'set') this.docs.set(op.path, resolve(op.data));
      else {
        const current = this.docs.get(op.path);
        if (!current) throw permission(`找不到 ${op.path}`);
        this.docs.set(op.path, { ...current, ...resolve(op.data) });
      }
    }
    this.changed();
  }

  /** 模擬資料庫規則中最重要的兩條 */
  private check(op: FakeOp) {
    const seg = op.path.split('/');
    // families/{code}：已經存在就不能覆蓋（代碼重複）
    if (seg.length === 2 && seg[0] === 'families' && op.type === 'set' && this.docs.has(op.path)) {
      throw permission('家庭代碼已被使用');
    }
    // families/{code}/members/{uid}：joinKey 必須是現有的密碼雜湊
    if (seg.length === 4 && seg[2] === 'members' && op.type === 'set') {
      const key = (op.data as Data).joinKey as string;
      const keyPath = `families/${seg[1]}/keys/${key}`;
      if (!this.docs.has(keyPath) && !this.pendingHas(keyPath)) throw permission('密碼錯誤');
    }
  }

  private pendingKeys = new Set<string>();
  private pendingHas(path: string) {
    return this.pendingKeys.has(path);
  }
  /** 同一批寫入中先新增的密碼雜湊也算數（建立家庭時） */
  withPending<T>(paths: string[], fn: () => T): T {
    paths.forEach((p) => this.pendingKeys.add(p));
    try {
      return fn();
    } finally {
      paths.forEach((p) => this.pendingKeys.delete(p));
    }
  }

  // ───────── 監聽 ─────────

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed() {
    // 模擬 Firestore：寫入後非同步通知
    queueMicrotask(() => this.listeners.forEach((fn) => fn()));
    if (this.persist) {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.save(), 200);
    }
  }

  // ───────── 存在瀏覽器 ─────────

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.docs], replacer));
    } catch (err) {
      console.warn('示範資料太大，沒辦法存在瀏覽器（照片太多？）', err);
    }
  }

  private load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) for (const [k, v] of JSON.parse(raw, reviver) as [string, Data][]) this.docs.set(k, v);
    } catch {
      /* 資料壞掉就當作沒有 */
    }
  }

  /** 清掉所有示範資料 */
  reset() {
    this.docs.clear();
    localStorage.removeItem(STORAGE_KEY);
    this.changed();
  }
}

export class FakeRef {
  readonly type: 'document' | 'collection';
  constructor(
    readonly db: FakeDb,
    readonly path: string,
  ) {
    this.type = path.split('/').length % 2 === 0 ? 'document' : 'collection';
  }
  get id() {
    return this.path.split('/').pop()!;
  }
}

export class FakeQuery {
  constructor(
    readonly ref: FakeRef,
    readonly filters: { field: string; value: unknown }[],
  ) {}
  matches(data: Data) {
    return this.filters.every((f) => data[f.field] === f.value);
  }
}

export interface FakeOp {
  type: 'set' | 'update' | 'delete';
  path: string;
  data?: Data;
}

export class FakeBatch {
  private ops: FakeOp[] = [];
  constructor(private db: FakeDb) {}
  set(ref: FakeRef, data: Data) {
    this.ops.push({ type: 'set', path: ref.path, data });
    return this;
  }
  update(ref: FakeRef, data: Data) {
    this.ops.push({ type: 'update', path: ref.path, data });
    return this;
  }
  delete(ref: FakeRef) {
    this.ops.push({ type: 'delete', path: ref.path });
    return this;
  }
  async commit() {
    await Promise.resolve();
    const keys = this.ops.filter((o) => o.type === 'set' && /\/keys\/[^/]+$/.test(o.path)).map((o) => o.path);
    this.db.withPending(keys, () => this.db.commit(this.ops));
  }
}

const META = { hasPendingWrites: false, fromCache: false };

export class FakeDocSnap {
  readonly metadata = META;
  constructor(
    readonly ref: FakeRef,
    private value: Data | undefined,
  ) {}
  get id() {
    return this.ref.id;
  }
  exists() {
    return this.value !== undefined;
  }
  data() {
    return this.value ? { ...this.value } : undefined;
  }
  get(field: string) {
    return this.value?.[field];
  }
}

export class FakeQuerySnap {
  readonly metadata = META;
  constructor(readonly docs: FakeDocSnap[]) {}
}

export function fakeSnapshot(target: FakeRef | FakeQuery, next: (snap: FakeDocSnap & FakeQuerySnap) => void): () => void {
  const emit = () => {
    if (target instanceof FakeQuery) {
      const docs = target.ref.db
        .list(target.ref.path)
        .filter(([, d]) => target.matches(d))
        .map(([p, d]) => new FakeDocSnap(target.ref.db.ref(p), d));
      next(new FakeQuerySnap(docs) as FakeDocSnap & FakeQuerySnap);
    } else if (target.type === 'collection') {
      const docs = target.db.list(target.path).map(([p, d]) => new FakeDocSnap(target.db.ref(p), d));
      next(new FakeQuerySnap(docs) as FakeDocSnap & FakeQuerySnap);
    } else {
      next(new FakeDocSnap(target, target.db.docs.get(target.path)) as FakeDocSnap & FakeQuerySnap);
    }
  };
  const db = target instanceof FakeQuery ? target.ref.db : target.db;
  queueMicrotask(emit);
  return db.subscribe(emit);
}

// ───────── 小工具 ─────────

const SERVER_TIME = serverTimestamp();

function resolve(data: Data | undefined): Data {
  const out: Data = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    out[k] = v instanceof FieldValue && v.isEqual(SERVER_TIME) ? Timestamp.now() : v;
  }
  return out;
}

function permission(message: string) {
  return Object.assign(new Error(message), { code: 'permission-denied' });
}

export function randomId(n = 20) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => chars[b % chars.length]).join('');
}

function replacer(this: Data, key: string, value: unknown) {
  const raw = this[key];
  if (raw instanceof Timestamp) return { __ts: raw.toMillis() };
  if (raw instanceof Bytes) return { __bytes: raw.toBase64() };
  return value;
}

function reviver(_key: string, value: unknown) {
  if (value && typeof value === 'object') {
    const v = value as { __ts?: number; __bytes?: string };
    if (typeof v.__ts === 'number') return Timestamp.fromMillis(v.__ts);
    if (typeof v.__bytes === 'string') return Bytes.fromBase64String(v.__bytes);
  }
  return value;
}
