// HomeStore：所有資料的讀寫都經過這裡，UI 不用直接碰 Firebase。
//
// 讀：store.getState() 拿目前所有資料；store.subscribe(fn) 在資料變動時收到通知。
//     每次變動都會產生新的 state 物件，可以直接接 React 的 useSyncExternalStore、Vue 的 ref 等。
// 寫：呼叫 store.addItem(...) 這類方法。寫入會先存進手機（沒網路也可以），
//     連線後自動同步，雲端有變動也會即時推回來。寫入失敗時會呼叫 onError 註冊的函式。
//     參數不合法時會直接丟出 HomeError（例如名稱空白、櫃子沒有那一格）。

import {
  Bytes,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  onDocSnapshot,
  onQuerySnapshot,
  signInAnonymously,
  query,
  serverTimestamp,
  snapData,
  Timestamp,
  waitForPendingWrites,
  where,
  writeBatch,
  type AnyAuth,
  type AnyDb,
  type Batch,
  type ColRef,
  type DocRef,
  type DocSnap,
  type DocumentData,
  type QuerySnap,
  type Unsubscribe,
} from './db';
import {
  clampSlot,
  isValidFamilyCode,
  isValidShelfCols,
  hasStorage,
  isValidSlot,
  itemStatuses,
  joinKey,
  matchesText,
  normalizeFamilyCode,
  normalizeName,
  placementOf,
  placementText,
  randomFamilyCode,
  startOfDay,
  urgencyTime,
} from './logic';
import { compressPhoto, MAX_PHOTOS_PER_ITEM, thumbFromPhoto, type CompressedPhoto } from './photos';
import type {
  Box,
  Cabinet,
  Edge,
  FurnitureKind,
  FurnitureTemplate,
  ShoppingEntry,
  Family,
  FamilySettings,
  Item,
  ItemInput,
  ItemPhoto,
  Member,
  Placement,
  Room,
  Rotation,
  Tag,
  TagKind,
} from './types';

// ───────────────────────── 錯誤 ─────────────────────────

export type HomeErrorCode =
  | 'not-signed-in'
  | 'no-family'
  | 'offline'
  | 'wrong-code-or-password'
  | 'code-unavailable'
  | 'not-owner'
  | 'invalid'
  | 'not-found'
  | 'too-many-photos'
  | 'removed-from-family'
  | 'write-failed';

export class HomeError extends Error {
  constructor(
    public code: HomeErrorCode,
    message: string,
    public cause?: unknown,
  ) {
    super(message);
    this.name = 'HomeError';
  }
}

// ───────────────────────── 狀態 ─────────────────────────

export interface HomeState {
  /** 登入完成（匿名登入），可以開始建立或加入家庭 */
  ready: boolean;
  uid: string | null;
  /** 目前所在家庭的代碼；null＝還沒建立或加入（UI 顯示首次開啟畫面） */
  familyId: string | null;
  family: Family | null;
  members: Member[];
  tags: Tag[];
  /** 以下都只包含「自己看得到的」：全家共用的 + 自己的私人資料。依建立時間排序 */
  rooms: Room[];
  /** 地圖上所有的傢俱（櫃子、床、桌子……）；shelfCols 不是空的就可以放東西 */
  cabinets: Cabinet[];
  boxes: Box[];
  items: Item[];
  /** 地圖上的牆和門（傢俱在 cabinets） */
  edges: Edge[];
  /** 自訂傢俱樣板（全家共用） */
  furnitureTemplates: FurnitureTemplate[];
  /** 待採購清單 */
  shopping: ShoppingEntry[];
  /** 加入家庭後，所有資料第一次讀完 */
  loaded: boolean;
  /** 有寫入還沒同步到雲端（例如沒網路時） */
  hasPendingWrites: boolean;
  /** 啟動時的錯誤（例如無法登入） */
  startError: string | null;
}

export interface SearchOptions {
  /** 比對名稱、標籤名稱、品牌、位置文字 */
  text?: string;
  /** 大分類 ID；'uncategorized'＝只看未分類；不給＝全部 */
  categoryId?: string | 'uncategorized';
  /** 小標籤，要全部符合 */
  tagIds?: string[];
  brandId?: string;
  /** 只看某個房間（含房間裡的櫃子和盒子） */
  roomId?: string;
  /** 只看需要處理的（快過期、該使用、該補貨） */
  attentionOnly?: boolean;
  /** newest＝最新登錄（預設），name＝名稱，urgent＝最緊急 */
  sort?: 'newest' | 'name' | 'urgent';
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface HomeStoreOptions {
  auth: AnyAuth;
  db: AnyDb;
  /** 預設用 localStorage；記錄目前家庭代碼和最近用過的房間 */
  storage?: KeyValueStorage;
}

export interface RestockEvent {
  item: Item;
  quantity: number;
}

const DEFAULT_SETTINGS: FamilySettings = { notifyTime: '09:00', defaultExpiryNotifyDays: 7 };
const DEFAULT_CATEGORIES = ['洗漱用品', '衛生用品', '電子用品'];
const MAX_NAME = 100;
const MAX_RECENT_ROOMS = 10;
/** Firestore 一個 batch 最多 500 筆，留一點餘裕 */
const BATCH_LIMIT = 450;

const VISIBLE_KEYS = ['rooms', 'cabinets', 'boxes', 'items', 'edges', 'shopping'] as const;
const ALL_KEYS = ['members', 'tags', 'furnitureTemplates'] as const;
type VisibleKey = (typeof VISIBLE_KEYS)[number];
type AllKey = (typeof ALL_KEYS)[number];
type OverlayKey = VisibleKey | 'tags' | 'furnitureTemplates';

const EMPTY_STATE: HomeState = {
  ready: false,
  uid: null,
  familyId: null,
  family: null,
  members: [],
  tags: [],
  rooms: [],
  cabinets: [],
  boxes: [],
  items: [],
  edges: [],
  furnitureTemplates: [],
  shopping: [],
  loaded: false,
  hasPendingWrites: false,
  startError: null,
};

export class HomeStore {
  private readonly auth: AnyAuth;
  private readonly db: AnyDb;
  private readonly storage: KeyValueStorage;

  private state: HomeState = EMPTY_STATE;
  private listeners = new Set<(s: HomeState) => void>();
  private errorListeners = new Set<(e: HomeError) => void>();
  private restockListeners = new Set<(e: RestockEvent) => void>();

  private unsubs: Unsubscribe[] = [];
  /** 每個集合兩個查詢（共用的、自己的）各自的結果，合併後放進 state */
  private parts = new Map<string, Map<string, DocumentData>>();
  /** 剛新增、雲端快照還沒回來的文件；先放進 state，讓 UI 和後續操作馬上看得到 */
  private optimistic = new Map<OverlayKey, Map<string, DocumentData>>();
  /** 剛改過、雲端還沒回來的傢俱位置（連按鍵盤移動或旋轉時才不會用到舊位置） */
  private layoutPatch = new Map<string, { layout: DocumentData; at: number }>();
  private pending = new Map<string, boolean>();
  private loadedKeys = new Set<string>();
  private emitScheduled = false;

  constructor(opts: HomeStoreOptions) {
    this.auth = opts.auth;
    this.db = opts.db;
    this.storage = opts.storage ?? globalThis.localStorage ?? memoryStorage();
  }

  // ───────────────────────── 訂閱 ─────────────────────────

  getState = (): HomeState => this.state;

  /** 資料有變動時呼叫 fn；回傳取消訂閱的函式 */
  subscribe = (fn: (s: HomeState) => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** 背景寫入失敗時呼叫（例如權限不足）；回傳取消訂閱的函式 */
  onError(fn: (e: HomeError) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  /** 物品數量剛降到補貨門檻以下時呼叫（之後待採購清單和 Discord 提醒會用到） */
  onRestockNeeded(fn: (e: RestockEvent) => void): () => void {
    this.restockListeners.add(fn);
    return () => this.restockListeners.delete(fn);
  }

  private setState(patch: Partial<HomeState>) {
    this.state = { ...this.state, ...patch };
    // 同一輪的多次變動合併成一次通知
    if (this.emitScheduled) return;
    this.emitScheduled = true;
    queueMicrotask(() => {
      this.emitScheduled = false;
      for (const fn of this.listeners) fn(this.state);
    });
  }

  private reportError(err: unknown, message = '儲存失敗') {
    const e = err instanceof HomeError ? err : new HomeError('write-failed', `${message}：${errorMessage(err)}`, err);
    if (this.errorListeners.size === 0) console.error(e);
    for (const fn of this.errorListeners) fn(e);
  }

  // ───────────────────────── 啟動 ─────────────────────────

  /** App 開啟時呼叫一次：匿名登入，並接回上次所在的家庭 */
  async start(): Promise<void> {
    try {
      const user = await this.waitForUser();
      this.setState({ ready: true, uid: user.uid, startError: null });
      // 請瀏覽器不要自動清掉本機資料（iPhone 加到主畫面後特別重要）
      void navigator.storage?.persist?.().catch(() => {});
      const saved = this.storage.getItem('homestock.familyId');
      if (saved && !this.state.familyId) this.attach(saved);
    } catch (err) {
      this.setState({ startError: `無法連線：${errorMessage(err)}` });
      throw err;
    }
  }

  private async waitForUser(): Promise<{ uid: string }> {
    await this.auth.authStateReady();
    if (this.auth.currentUser) return this.auth.currentUser;
    const result = await signInAnonymously(this.auth);
    return result.user;
  }

  /** 停止所有監聽（測試或登出時用） */
  stop() {
    this.detach();
  }

  // ───────────────────────── 家庭 ─────────────────────────

  get isFamilyOwner(): boolean {
    return !!this.state.uid && this.state.family?.ownerUid === this.state.uid;
  }

  /** 建立家庭，回傳 6 碼家庭代碼。需要網路。 */
  async createFamily(input: { familyName: string; nickname: string; password: string }): Promise<string> {
    const uid = this.requireUid();
    const familyName = requireName(input.familyName, '家庭名稱', 50);
    const nickname = requireName(input.nickname, '暱稱', 30);
    if (!input.password) throw new HomeError('invalid', '請輸入密碼');
    this.requireOnline();

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomFamilyCode();
      const key = await joinKey(code, input.password);
      const familyRef = doc(this.db, 'families', code);
      const batch = writeBatch(this.db);
      batch.set(familyRef, {
        name: familyName,
        ownerUid: uid,
        settings: DEFAULT_SETTINGS,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(familyRef, 'keys', key), { createdAt: serverTimestamp() });
      batch.set(doc(familyRef, 'members', uid), { nickname, joinKey: key, joinedAt: serverTimestamp() });
      for (const name of DEFAULT_CATEGORIES) {
        batch.set(doc(collection(familyRef, 'tags')), { name, kind: 'category', createdAt: serverTimestamp() });
      }
      try {
        await batch.commit();
      } catch (err) {
        // 代碼已經被別的家庭用了（寫入會被規則擋下），換一個再試
        if (isPermissionDenied(err)) continue;
        throw new HomeError('write-failed', `建立家庭失敗：${errorMessage(err)}`, err);
      }
      this.useFamily(code);
      return code;
    }
    throw new HomeError('code-unavailable', '無法產生家庭代碼，請再試一次');
  }

  /** 用家庭代碼和密碼加入家庭。需要網路。 */
  async joinFamily(input: { code: string; password: string; nickname: string }): Promise<void> {
    const uid = this.requireUid();
    const code = normalizeFamilyCode(input.code);
    const nickname = requireName(input.nickname, '暱稱', 30);
    if (!isValidFamilyCode(code)) throw new HomeError('wrong-code-or-password', '家庭代碼或密碼錯誤');
    this.requireOnline();
    const key = await joinKey(code, input.password);
    const batch = writeBatch(this.db);
    batch.set(doc(this.db, 'families', code, 'members', uid), {
      nickname,
      joinKey: key,
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionDenied(err)) throw new HomeError('wrong-code-or-password', '家庭代碼或密碼錯誤', err);
      throw new HomeError('write-failed', `加入家庭失敗：${errorMessage(err)}`, err);
    }
    this.useFamily(code);
  }

  /** 離開家庭（建立者不能離開） */
  leaveFamily() {
    const { uid, familyId } = this.state;
    if (!uid || !familyId) return;
    if (this.isFamilyOwner) throw new HomeError('not-owner', '家庭建立者不能離開家庭');
    const batch = writeBatch(this.db);
    batch.delete(doc(this.db, 'families', familyId, 'members', uid));
    this.commit(batch, '離開家庭失敗');
    this.forgetFamily();
  }

  /** 建立者移除成員 */
  removeMember(memberUid: string) {
    this.requireOwner();
    if (memberUid === this.state.uid) throw new HomeError('invalid', '不能移除自己');
    const batch = writeBatch(this.db);
    batch.delete(this.ref('members', memberUid));
    this.commit(batch, '移除成員失敗');
  }

  /** 建立者變更密碼。已經加入的成員不受影響。需要網路。 */
  async changePassword(newPassword: string): Promise<void> {
    this.requireOwner();
    if (!newPassword) throw new HomeError('invalid', '請輸入新密碼');
    this.requireOnline();
    const familyId = this.requireFamily();
    const newKey = await joinKey(familyId, newPassword);
    const keysRef = collection(this.db, 'families', familyId, 'keys');
    const old = await getDocsFromServer(keysRef);
    const batch = writeBatch(this.db);
    batch.set(doc(keysRef, newKey), { createdAt: serverTimestamp() });
    for (const d of old.docs) if (d.id !== newKey) batch.delete(d.ref);
    await batch.commit();
  }

  updateNickname(nickname: string) {
    const uid = this.requireUid();
    const batch = writeBatch(this.db);
    batch.update(this.ref('members', uid), { nickname: requireName(nickname, '暱稱', 30) });
    this.commit(batch);
  }

  /** 建立者改家庭名稱 */
  renameFamily(name: string) {
    this.requireOwner();
    const batch = writeBatch(this.db);
    batch.update(this.familyRef(), { name: requireName(name, '家庭名稱', 50) });
    this.commit(batch);
  }

  /** 通知時間、預設提醒天數（全家共用，任何成員都能改） */
  updateFamilySettings(patch: Partial<FamilySettings>) {
    const current = this.state.family?.settings ?? DEFAULT_SETTINGS;
    const next = { ...current, ...patch };
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(next.notifyTime)) throw new HomeError('invalid', '通知時間格式應為 HH:mm');
    if (!isNonNegInt(next.defaultExpiryNotifyDays)) throw new HomeError('invalid', '提醒天數要是 0 以上的整數');
    const batch = writeBatch(this.db);
    batch.update(this.familyRef(), { settings: next });
    this.commit(batch);
  }

  memberName(uid: string): string {
    return this.state.members.find((m) => m.id === uid)?.nickname ?? '家人';
  }

  private useFamily(code: string) {
    this.storage.setItem('homestock.familyId', code);
    this.attach(code);
  }

  private forgetFamily() {
    this.detach();
    this.storage.removeItem('homestock.familyId');
    this.setState({ familyId: null });
  }

  // ───────────────────────── 監聽雲端資料 ─────────────────────────

  private attach(familyId: string) {
    this.detach();
    const uid = this.requireUid();
    this.setState({ familyId, loaded: false });
    const familyRef = doc(this.db, 'families', familyId);

    // 自己的成員資料：被移除時離開家庭
    this.unsubs.push(
      onDocSnapshot(
        doc(familyRef, 'members', uid),
        (snap) => {
          if (!snap.exists() && !snap.metadata.fromCache) {
            this.forgetFamily();
            this.reportError(new HomeError('removed-from-family', '你已經不在這個家庭了'));
          }
        },
        (err) => this.onListenError(err),
      ),
    );

    this.listen('family', familyRef, (snap: DocSnap) => {
      this.setState({ family: snap.exists() ? withId<Family>(snap) : null });
    });
    this.listenAll('members', collection(familyRef, 'members'), 'joinedAt');
    this.listenAll('tags', collection(familyRef, 'tags'), 'createdAt');
    this.listenAll('furnitureTemplates', collection(familyRef, 'furnitureTemplates'), 'createdAt');
    for (const key of VISIBLE_KEYS) {
      this.listenVisible(key, collection(familyRef, key), uid);
    }
  }

  private detach() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.parts.clear();
    this.optimistic.clear();
    this.layoutPatch.clear();
    this.pending.clear();
    this.loadedKeys.clear();
    this.setState({
      family: null,
      members: [],
      tags: [],
      rooms: [],
      cabinets: [],
      boxes: [],
      items: [],
      edges: [],
      furnitureTemplates: [],
      shopping: [],
      loaded: false,
      hasPendingWrites: false,
    });
  }

  private static readonly LOAD_KEYS = ['family', 'members', 'tags', 'furnitureTemplates', ...VISIBLE_KEYS.flatMap((k) => [`${k}.0`, `${k}.1`])];

  private markLoaded(key: string, pendingWrites: boolean) {
    this.loadedKeys.add(key);
    this.pending.set(key, pendingWrites);
    const patch: Partial<HomeState> = { hasPendingWrites: [...this.pending.values()].some(Boolean) };
    if (!this.state.loaded && HomeStore.LOAD_KEYS.every((k) => this.loadedKeys.has(k))) patch.loaded = true;
    this.setState(patch);
  }

  private listen(key: string, ref: DocRef, onData: (snap: DocSnap) => void) {
    this.unsubs.push(
      onDocSnapshot(
        ref,
        (snap) => {
          onData(snap);
          this.markLoaded(key, snap.metadata.hasPendingWrites);
        },
        (err) => this.onListenError(err),
      ),
    );
  }

  private listenAll(key: AllKey, ref: ColRef, timeField: string) {
    this.unsubs.push(
      onQuerySnapshot(
        ref,
        (snap) => {
          this.parts.set(key, new Map(snap.docs.map((d) => [d.id, withId<DocumentData>(d)])));
          this.refresh(key, timeField);
          this.markLoaded(key, snap.metadata.hasPendingWrites);
        },
        (err) => this.onListenError(err),
      ),
    );
  }

  /** 私人資料：分別查「全家共用的」和「自己的」，再合併（Firestore 規則不會自動幫你過濾查詢結果） */
  private listenVisible(key: VisibleKey, ref: ColRef, uid: string) {
    const queries = [query(ref, where('shared', '==', true)), query(ref, where('ownerUid', '==', uid))];
    queries.forEach((q, index) => {
      const partKey = `${key}.${index}`;
      this.unsubs.push(
        onQuerySnapshot(
          q,
          (snap: QuerySnap) => {
            this.parts.set(partKey, new Map(snap.docs.map((d) => [d.id, withId<DocumentData>(d)])));
            this.refresh(key);
            this.markLoaded(partKey, snap.metadata.hasPendingWrites);
          },
          (err) => this.onListenError(err),
        ),
      );
    });
  }

  /** 合併兩個查詢的結果和還沒回來的新文件，更新 state */
  private refresh(key: AllKey | OverlayKey, timeField = 'createdAt') {
    const base =
      (ALL_KEYS as readonly string[]).includes(key)
        ? new Map(this.parts.get(key) ?? [])
        : new Map([...(this.parts.get(`${key}.1`) ?? []), ...(this.parts.get(`${key}.0`) ?? [])]);
    if (key !== 'members') {
      const pending = this.optimistic.get(key);
      for (const [id, data] of pending ?? []) {
        if (base.has(id)) pending!.delete(id);
        else base.set(id, data);
      }
    }
    let list = [...base.values()].sort(byTime(timeField));
    if (key === 'cabinets' || key === 'furnitureTemplates') list = list.map(normalizeFurniture);
    if (key === 'cabinets' && this.layoutPatch.size) list = list.map((d) => this.withLayoutPatch(d));
    this.setState({ [key]: list } as Partial<HomeState>);
  }

  /** 新增一份文件：寫入（離線也可以），並立刻出現在 state 裡。回傳文件 ID */
  private createDoc(key: OverlayKey, data: DocumentData, message?: string): string {
    const ref = doc(this.col(key));
    const batch = writeBatch(this.db);
    batch.set(ref, data);
    const now = Timestamp.now();
    const local: DocumentData = { ...data, id: ref.id, createdAt: now };
    if ('updatedAt' in data) local.updatedAt = now;
    if (!this.optimistic.has(key)) this.optimistic.set(key, new Map());
    this.optimistic.get(key)!.set(ref.id, local);
    this.refresh(key);
    batch.commit().catch((err) => {
      // 寫入被拒絕：從畫面上拿掉
      this.optimistic.get(key)?.delete(ref.id);
      this.refresh(key);
      this.reportError(err, message);
    });
    return ref.id;
  }

  private onListenError(err: unknown) {
    if (isPermissionDenied(err)) {
      // 家庭不存在或已被移出
      this.forgetFamily();
      this.reportError(new HomeError('removed-from-family', '無法讀取這個家庭的資料，可能已被移出家庭', err));
    } else {
      this.reportError(err, '同步失敗');
    }
  }

  // ───────────────────────── 查詢 ─────────────────────────

  tag = (id: string | null | undefined) => (id ? this.state.tags.find((t) => t.id === id) : undefined);
  room = (id: string | null | undefined) => (id ? this.state.rooms.find((r) => r.id === id) : undefined);
  cabinet = (id: string | null | undefined) => (id ? this.state.cabinets.find((c) => c.id === id) : undefined);
  box = (id: string | null | undefined) => (id ? this.state.boxes.find((b) => b.id === id) : undefined);
  item = (id: string | null | undefined) => (id ? this.state.items.find((i) => i.id === id) : undefined);

  tagsOfKind(kind: TagKind): Tag[] {
    return this.state.tags.filter((t) => t.kind === kind);
  }

  /** 房間裡所有的傢俱 */
  cabinetsIn(roomId: string): Cabinet[] {
    return this.state.cabinets.filter((c) => c.roomId === roomId);
  }

  /** 房間裡可以放東西的傢俱 */
  storageIn(roomId: string): Cabinet[] {
    return this.cabinetsIn(roomId).filter(hasStorage);
  }

  /** 直接放在房間地上的盒子 */
  looseBoxesIn(roomId: string): Box[] {
    return this.state.boxes.filter((b) => b.roomId === roomId && b.cabinetId == null);
  }

  boxesAt(cabinetId: string, shelf: number, slot: number): Box[] {
    return this.state.boxes.filter((b) => b.cabinetId === cabinetId && b.shelf === shelf && b.slot === slot);
  }

  /** 直接放在房間地上的物品（不在櫃子、不在盒子） */
  looseItemsIn(roomId: string): Item[] {
    return this.state.items.filter((i) => i.roomId === roomId && i.cabinetId == null && i.boxId == null);
  }

  /** 直接放在櫃子某一格的物品（不含格子裡盒子內的） */
  itemsAt(cabinetId: string, shelf: number, slot: number): Item[] {
    return this.state.items.filter((i) => i.boxId == null && i.cabinetId === cabinetId && i.shelf === shelf && i.slot === slot);
  }

  itemsInBox(boxId: string): Item[] {
    return this.state.items.filter((i) => i.boxId === boxId);
  }

  /** 櫃子裡（含格子裡盒子內）的物品數量；給 shelf/slot 則只算那一格 */
  itemCountInCabinet(cabinetId: string, shelf?: number, slot?: number): number {
    const inCell = (s: number | null, c: number | null) => shelf == null || (s === shelf && c === slot);
    return this.state.items.filter((i) => {
      const box = this.box(i.boxId);
      if (box) return box.cabinetId === cabinetId && inCell(box.shelf, box.slot);
      return i.cabinetId === cabinetId && inCell(i.shelf, i.slot);
    }).length;
  }

  /** 位置文字，例如「浴室 › 鏡櫃 › 第 2 層 › 盒子：棉花棒」；沒有位置回傳 null */
  placementText(p: Partial<Placement>): string | null {
    return placementText(placementOf(p), this);
  }

  /** 物品目前的狀態標記（用家庭預設提醒天數） */
  statuses(item: Item) {
    return itemStatuses(item, this.state.family?.settings.defaultExpiryNotifyDays ?? DEFAULT_SETTINGS.defaultExpiryNotifyDays);
  }

  /** 房間列表：最近用過的排最上面（記在這台裝置），其他依建立時間 */
  roomsByRecent(): Room[] {
    const recent = this.recentRoomIds();
    const rank = (id: string) => {
      const i = recent.indexOf(id);
      return i < 0 ? Number.POSITIVE_INFINITY : i;
    };
    return [...this.state.rooms].sort((a, b) => rank(a.id) - rank(b.id));
  }

  /** 主頁的搜尋、篩選、排序 */
  searchItems(opts: SearchOptions = {}): Item[] {
    let items = this.state.items;
    if (opts.categoryId === 'uncategorized') items = items.filter((i) => !this.tag(i.categoryId));
    else if (opts.categoryId) items = items.filter((i) => i.categoryId === opts.categoryId);
    if (opts.tagIds?.length) items = items.filter((i) => opts.tagIds!.every((t) => i.tagIds.includes(t)));
    if (opts.brandId) items = items.filter((i) => i.brandId === opts.brandId);
    if (opts.roomId) items = items.filter((i) => i.roomId === opts.roomId);
    if (opts.attentionOnly) items = items.filter((i) => this.statuses(i).length > 0);
    const text = opts.text?.trim();
    if (text) {
      items = items.filter((i) => {
        const tagNames = [i.categoryId, i.brandId, ...i.tagIds].map((id) => this.tag(id)?.name ?? '');
        const fields = [i.name, ...tagNames, this.placementText(i) ?? ''];
        return fields.some((f) => matchesText(f, text));
      });
    }
    const sorted = [...items];
    const time = (i: Item) => i.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER;
    switch (opts.sort ?? 'newest') {
      case 'newest':
        sorted.sort((a, b) => time(b) - time(a));
        break;
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
        break;
      case 'urgent':
        sorted.sort((a, b) => urgencyTime(a) - urgencyTime(b) || time(b) - time(a));
        break;
    }
    return sorted;
  }

  // ───────────────────────── 標籤 ─────────────────────────

  /** 新增標籤；同類型已有同名的就直接回傳那個的 ID */
  addTag(name: string, kind: TagKind): string {
    const clean = requireName(name, '標籤名稱', 30);
    if (!['category', 'tag', 'brand'].includes(kind)) throw new HomeError('invalid', '標籤類型不正確');
    const existing = this.state.tags.find((t) => t.kind === kind && t.name === clean);
    if (existing) return existing.id;
    const id = this.createDoc('tags', { name: clean, kind, createdAt: serverTimestamp() });
    return id;
  }

  renameTag(id: string, name: string) {
    const tag = this.must(this.tag(id), '標籤');
    const batch = writeBatch(this.db);
    batch.update(this.ref('tags', tag.id), { name: requireName(name, '標籤名稱', 30) });
    this.commit(batch);
  }

  /** 刪除標籤，同時從看得到的物品上移除 */
  deleteTag(id: string) {
    const tag = this.must(this.tag(id), '標籤');
    const ops: BatchOp[] = [(b) => b.delete(this.ref('tags', tag.id))];
    for (const item of this.state.items) {
      const patch: DocumentData = {};
      if (item.categoryId === id) patch.categoryId = null;
      if (item.brandId === id) patch.brandId = null;
      if (item.tagIds.includes(id)) patch.tagIds = item.tagIds.filter((t) => t !== id);
      if (Object.keys(patch).length) ops.push((b) => b.update(this.ref('items', item.id), stamp(patch)));
    }
    this.commitMany(ops, '刪除標籤失敗');
  }

  // ───────────────────────── 房間 ─────────────────────────

  addRoom(input: { name: string; shared: boolean; gridW?: number; gridH?: number }): string {
    const uid = this.requireUid();
    const id = this.createDoc('rooms', {
      name: requireName(input.name, '房間名稱'),
      shared: !!input.shared,
      ownerUid: uid,
      gridW: gridSize(input.gridW ?? 10),
      gridH: gridSize(input.gridH ?? 8),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  }

  /**
   * 修改房間。shared 只有房間建立者能改；改了之後，房間裡的櫃子、盒子、物品、照片會一起切換。
   */
  updateRoom(id: string, patch: { name?: string; shared?: boolean; gridW?: number; gridH?: number }) {
    const room = this.must(this.room(id), '房間');
    const data: DocumentData = {};
    if (patch.name !== undefined) data.name = requireName(patch.name, '房間名稱');
    if (patch.gridW !== undefined) data.gridW = gridSize(patch.gridW);
    if (patch.gridH !== undefined) data.gridH = gridSize(patch.gridH);
    const ops: BatchOp[] = [];
    if (patch.shared !== undefined && patch.shared !== room.shared) {
      if (room.ownerUid !== this.state.uid) throw new HomeError('not-owner', '只有房間建立者可以切換共用或私人');
      data.shared = patch.shared;
      ops.push(...this.visibilityOps(room, { shared: patch.shared, ownerUid: room.ownerUid }));
    }
    ops.unshift((b) => b.update(this.ref('rooms', id), stamp(data)));
    this.commitMany(ops, '儲存房間失敗');
  }

  /** 刪除房間：傢俱和盒子一起刪除，物品保留但變成「未指定位置」 */
  deleteRoom(id: string) {
    const room = this.must(this.room(id), '房間');
    const ops: BatchOp[] = [(b) => b.delete(this.ref('rooms', room.id))];
    for (const c of this.cabinetsIn(room.id)) ops.push((b) => b.delete(this.ref('cabinets', c.id)));
    for (const x of this.state.boxes.filter((x) => x.roomId === room.id)) ops.push((b) => b.delete(this.ref('boxes', x.id)));
    for (const e of this.edgesIn(room.id)) ops.push((b) => b.delete(this.ref('edges', e.id)));
    for (const i of this.state.items.filter((i) => i.roomId === room.id)) {
      ops.push((b) => b.update(this.ref('items', i.id), stamp({ roomId: null, cabinetId: null, shelf: null, slot: null, boxId: null })));
    }
    this.commitMany(ops, '刪除房間失敗');
  }

  // ───────────────────────── 傢俱（含可以放東西的櫃子） ─────────────────────────

  /**
   * 放一件傢俱：內建種類（例如 'cabinet'、'bed'）或自訂樣板 { templateId }。
   * 名稱預設是種類（或樣板）名稱；可以放東西的設定也從種類或樣板帶入。
   * 自動擺在第一個空位，沒有空位丟出錯誤。
   */
  addFurniture(roomId: string, kind: FurnitureKind | { templateId: string }, opts: { name?: string } = {}): string {
    const room = this.must(this.room(roomId), '房間');
    let fields: { kind: FurnitureKind; name: string; w: number; h: number; shelfCols: number[]; shelfNames: (string | null)[] };
    if (typeof kind === 'string') {
      const b = BUILTIN_FURNITURE[kind];
      if (!b) throw new HomeError('invalid', '傢俱類型不正確');
      fields = { kind, name: b.name, w: b.w, h: b.h, shelfCols: [...b.shelfCols], shelfNames: b.shelfCols.map(() => null) };
    } else {
      const t = this.must(this.state.furnitureTemplates.find((t) => t.id === kind.templateId), '自訂傢俱');
      fields = { kind: t.kind, name: t.name, w: t.w, h: t.h, shelfCols: [...t.shelfCols], shelfNames: fixShelfNames(t.shelfNames, t.shelfCols.length) };
    }
    if (opts.name !== undefined) fields.name = requireName(opts.name, '傢俱名稱');
    const spot = this.freeSpot(room, fields.w, fields.h);
    if (!spot) throw new HomeError('invalid', '地板上沒有空位了，先把地板調大或移開其他東西');
    return this.createDoc('cabinets', {
      roomId: room.id,
      ...fields,
      ...spot,
      rotation: 0,
      rotated: false,
      shared: room.shared,
      ownerUid: room.ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  /** 新增可以放東西的櫃子（2×1）。shelfCols＝每層格數，例如 [3, 2, 2]。擺在第一個空位，沒空位就放左上角 */
  addCabinet(input: { roomId: string; name: string; shelfCols: number[]; shelfNames?: (string | null)[] }): string {
    const room = this.must(this.room(input.roomId), '房間');
    requireShelfCols(input.shelfCols);
    const spot = this.freeSpot(room, 2, 1) ?? { x: 0, y: 0 };
    return this.createDoc('cabinets', {
      roomId: room.id,
      kind: 'cabinet',
      name: requireName(input.name, '傢俱名稱'),
      shelfCols: [...input.shelfCols],
      shelfNames: fixShelfNames(input.shelfNames, input.shelfCols.length),
      x: spot.x,
      y: spot.y,
      w: 2,
      h: 1,
      rotation: 0,
      rotated: false,
      shared: room.shared,
      ownerUid: room.ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  /**
   * 改名、改外觀、改層格和層名。
   * shelfCols 給空陣列＝不能放東西：裡面的盒子和物品移到同一個房間的地上。
   * 格子變少時，多出來那幾格的東西移到最接近的格子。
   */
  updateCabinet(id: string, patch: { name?: string; kind?: FurnitureKind; shelfCols?: number[]; shelfNames?: (string | null)[] }) {
    const cabinet = this.must(this.cabinet(id), '傢俱');
    const data: DocumentData = {};
    if (patch.name !== undefined) data.name = requireName(patch.name, '傢俱名稱');
    if (patch.kind !== undefined) {
      if (!BUILTIN_FURNITURE[patch.kind]) throw new HomeError('invalid', '傢俱類型不正確');
      data.kind = patch.kind;
    }
    const ops: BatchOp[] = [];
    const cols = patch.shelfCols ?? cabinet.shelfCols;
    if (patch.shelfCols) {
      if (cols.length) requireShelfCols(cols);
      data.shelfCols = [...cols];
      const fix = <T extends { shelf: number | null; slot: number | null }>(x: T): DocumentData | null => {
        if (!cols.length) return { cabinetId: null, shelf: null, slot: null };
        return x.shelf != null && x.slot != null && !isValidSlot({ ...cabinet, shelfCols: cols }, x.shelf, x.slot)
          ? clampSlot(cols, x.shelf, x.slot)
          : null;
      };
      for (const box of this.state.boxes.filter((b) => b.cabinetId === id)) {
        const to = fix(box);
        if (to) ops.push((b) => b.update(this.ref('boxes', box.id), stamp(to)));
      }
      for (const item of this.state.items.filter((i) => i.cabinetId === id && i.boxId == null)) {
        const to = fix(item);
        if (to) ops.push((b) => b.update(this.ref('items', item.id), stamp(to)));
      }
    }
    if (patch.shelfNames || patch.shelfCols) data.shelfNames = fixShelfNames(patch.shelfNames ?? cabinet.shelfNames, cols.length);
    ops.unshift((b) => b.update(this.ref('cabinets', id), stamp(data)));
    this.commitMany(ops, '儲存傢俱失敗');
  }

  /** 地圖上的位置、大小和朝向。不檢查重疊，先用 canPlace() 判斷 */
  updateCabinetLayout(id: string, layout: { x: number; y: number; w: number; h: number; rotation: Rotation }) {
    this.must(this.cabinet(id), '傢俱');
    checkLayout(layout);
    const { x, y, w, h } = layout;
    const rotation = toRotation(layout.rotation);
    const fields = { x, y, w, h, rotation, rotated: rotation % 180 !== 0 };
    const batch = writeBatch(this.db);
    batch.update(this.ref('cabinets', id), stamp(fields));
    this.layoutPatch.set(id, { layout: fields, at: Date.now() });
    this.refresh('cabinets');
    batch.commit().catch((err) => {
      this.layoutPatch.delete(id);
      this.refresh('cabinets');
      this.reportError(err);
    });
  }

  /** 套用還沒同步回來的位置；雲端已經一樣（或超過 5 秒）就不再套用 */
  private withLayoutPatch(d: DocumentData): DocumentData {
    const p = this.layoutPatch.get(d.id);
    if (!p) return d;
    const same = Object.entries(p.layout).every(([k, v]) => d[k] === v);
    if (same || Date.now() - p.at > 5000) {
      this.layoutPatch.delete(d.id);
      return d;
    }
    return { ...d, ...p.layout };
  }

  /** 旋轉 90°：dir 1＝順時針、-1＝逆時針。左上角不動；會超出地板或重疊時丟出錯誤 */
  rotateCabinet(id: string, dir: 1 | -1) {
    const c = this.must(this.cabinet(id), '傢俱');
    const rotation = toRotation(c.rotation + dir * 90);
    const next = { x: c.x, y: c.y, w: c.w, h: c.h, rotation };
    if (!this.canPlace(c.roomId, footprint(next), id)) throw new HomeError('invalid', '轉不過去：會超出地板或和其他東西重疊');
    this.updateCabinetLayout(id, next);
  }

  /** 移動一格（dx、dy 是格數）；會超出地板或重疊時丟出錯誤 */
  nudgeCabinet(id: string, dx: number, dy: number) {
    const c = this.must(this.cabinet(id), '傢俱');
    const next = { x: c.x + dx, y: c.y + dy, w: c.w, h: c.h, rotation: c.rotation };
    if (!this.canPlace(c.roomId, footprint(next), id)) throw new HomeError('invalid', '移不過去：會超出地板或和其他東西重疊');
    this.updateCabinetLayout(id, next);
  }

  /** 把傢俱搬到另一個房間，裡面的盒子和物品跟著走 */
  moveCabinet(id: string, roomId: string) {
    const cabinet = this.must(this.cabinet(id), '傢俱');
    const room = this.must(this.room(roomId), '房間');
    if (cabinet.roomId === room.id) return;
    const fp = footprint(cabinet);
    const spot = this.freeSpot(room, fp.w, fp.h) ?? { x: 0, y: 0 };
    const vis = { shared: room.shared, ownerUid: room.ownerUid };
    const ops: BatchOp[] = [(b) => b.update(this.ref('cabinets', id), stamp({ roomId: room.id, ...spot, ...vis }))];
    const boxes = this.state.boxes.filter((b) => b.cabinetId === id);
    for (const box of boxes) ops.push((b) => b.update(this.ref('boxes', box.id), stamp({ roomId: room.id, ...vis })));
    const boxIds = new Set(boxes.map((b) => b.id));
    for (const item of this.state.items.filter((i) => i.cabinetId === id || (i.boxId && boxIds.has(i.boxId)))) {
      ops.push(...this.itemVisibilityOps(item, vis, { roomId: room.id }));
    }
    this.commitMany(ops, '移動傢俱失敗');
  }

  /** 刪除傢俱：裡面的盒子和物品留在同一個房間的地上 */
  deleteCabinet(id: string) {
    this.must(this.cabinet(id), '傢俱');
    const ops: BatchOp[] = [(b) => b.delete(this.ref('cabinets', id))];
    const off = { cabinetId: null, shelf: null, slot: null };
    for (const box of this.state.boxes.filter((b) => b.cabinetId === id)) ops.push((b) => b.update(this.ref('boxes', box.id), stamp(off)));
    for (const item of this.state.items.filter((i) => i.cabinetId === id && i.boxId == null)) {
      ops.push((b) => b.update(this.ref('items', item.id), stamp(off)));
    }
    this.commitMany(ops, '刪除傢俱失敗');
  }

  /** 這個範圍能不能放：不能超出地板，也不能和其他傢俱重疊 */
  canPlace(roomId: string, rect: Rect, excludingId?: string): boolean {
    const room = this.room(roomId);
    if (!room) return false;
    if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > room.gridW || rect.y + rect.h > room.gridH) return false;
    return !this.occupied(roomId, excludingId).some((r) => intersects(r, rect));
  }

  /** 從左上角開始找第一個放得下的空位 */
  freeSpot(room: Room, w: number, h: number, excludingId?: string): { x: number; y: number } | null {
    for (let y = 0; y + h <= room.gridH; y++) {
      for (let x = 0; x + w <= room.gridW; x++) {
        if (this.canPlace(room.id, { x, y, w, h }, excludingId)) return { x, y };
      }
    }
    return null;
  }

  /** 房間裡被傢俱佔用的格子（旋轉過的會寬高對調） */
  occupied(roomId: string, excludingId?: string): Rect[] {
    return this.cabinetsIn(roomId).filter((x) => x.id !== excludingId).map(footprint);
  }

  /** 地板最小能縮到多大（不能把已經擺好的東西、牆和門擠出去） */
  minRoomSize(roomId: string): { w: number; h: number } {
    const rects = this.occupied(roomId);
    let w = Math.max(3, ...rects.map((r) => r.x + r.w));
    let h = Math.max(3, ...rects.map((r) => r.y + r.h));
    for (const e of this.edgesIn(roomId)) {
      w = Math.max(w, e.horizontal ? e.x + e.length : e.x);
      h = Math.max(h, e.horizontal ? e.y : e.y + e.length);
    }
    return { w, h };
  }

  // ───────────────────────── 自訂傢俱樣板 ─────────────────────────

  /** 新增自訂傢俱樣板（全家共用）：外觀、大小、可以放東西的層格和層名 */
  addFurnitureTemplate(input: { name: string; kind: FurnitureKind; w: number; h: number; shelfCols?: number[]; shelfNames?: (string | null)[] }): string {
    checkLayout({ x: 0, y: 0, w: input.w, h: input.h });
    if (!BUILTIN_FURNITURE[input.kind]) throw new HomeError('invalid', '請選擇外觀');
    const cols = input.shelfCols ?? [];
    if (cols.length) requireShelfCols(cols);
    return this.createDoc('furnitureTemplates', {
      name: requireName(input.name, '傢俱名稱', 20),
      kind: input.kind,
      w: input.w,
      h: input.h,
      shelfCols: [...cols],
      shelfNames: fixShelfNames(input.shelfNames, cols.length),
      createdAt: serverTimestamp(),
    });
  }

  /** 刪除樣板；已經擺在地圖上的不受影響 */
  deleteFurnitureTemplate(id: string) {
    const batch = writeBatch(this.db);
    batch.delete(this.ref('furnitureTemplates', id));
    this.commit(batch);
  }

  // ───────────────────────── 牆與門 ─────────────────────────

  edgesIn(roomId: string): Edge[] {
    return this.state.edges.filter((e) => e.roomId === roomId);
  }

  /** 畫一道牆：從格線交叉點 (x, y) 往右或往下 length 格。蓋到的門會被換成牆 */
  addWall(roomId: string, wall: { x: number; y: number; horizontal: boolean; length: number }): string {
    return this.drawEdge(roomId, 'wall', wall);
  }

  /** 畫一扇門：畫法和牆一樣（門就是另一種顏色的牆）。蓋到的那一段牆會被換成門 */
  addDoor(roomId: string, door: { x: number; y: number; horizontal: boolean; length: number }): string {
    return this.drawEdge(roomId, 'door', door);
  }

  /** 畫牆或門：同一條線上重疊的牆或門，重疊的部分先切掉（剩下的段落保留），再放上新的 */
  private drawEdge(roomId: string, kind: 'wall' | 'door', seg: { x: number; y: number; horizontal: boolean; length: number }): string {
    const room = this.must(this.room(roomId), '房間');
    this.checkEdge(room, seg);
    const start = seg.horizontal ? seg.x : seg.y;
    const end = start + seg.length;
    const vis = { shared: room.shared, ownerUid: room.ownerUid };
    for (const e of this.edgesIn(roomId)) {
      if (e.horizontal !== seg.horizontal || (seg.horizontal ? e.y !== seg.y : e.x !== seg.x)) continue;
      const es = seg.horizontal ? e.x : e.y;
      const ee = es + e.length;
      if (ee <= start || es >= end) continue; // 沒有重疊
      this.deleteEdge(e.id);
      for (const [a, b] of [
        [es, start],
        [end, ee],
      ]) {
        if (b - a < 1) continue;
        const piece = seg.horizontal ? { x: a, y: e.y } : { x: e.x, y: a };
        this.createDoc('edges', { roomId, kind: e.kind, ...piece, horizontal: e.horizontal, length: b - a, ...vis, createdAt: serverTimestamp() });
      }
    }
    return this.createDoc('edges', { roomId, kind, ...seg, ...vis, createdAt: serverTimestamp() });
  }

  /** 找出經過某一段格線（從 (x, y) 開始的一格）的牆或門 */
  edgeAt(roomId: string, kind: 'wall' | 'door', at: { x: number; y: number; horizontal: boolean }): Edge | undefined {
    return this.edgesIn(roomId).find(
      (e) =>
        e.kind === kind &&
        e.horizontal === at.horizontal &&
        (at.horizontal ? e.y === at.y && at.x >= e.x && at.x < e.x + e.length : e.x === at.x && at.y >= e.y && at.y < e.y + e.length),
    );
  }

  deleteEdge(id: string) {
    const batch = writeBatch(this.db);
    batch.delete(this.ref('edges', id));
    this.commit(batch);
    // 剛畫好、雲端還沒回來就被切掉的段落，也要從畫面上拿掉
    if (this.optimistic.get('edges')?.delete(id)) this.refresh('edges');
  }

  private checkEdge(room: Room, e: { x: number; y: number; horizontal: boolean; length: number }) {
    const ok =
      [e.x, e.y].every(isNonNegInt) &&
      Number.isInteger(e.length) &&
      e.length >= 1 &&
      (e.horizontal ? e.x + e.length <= room.gridW && e.y <= room.gridH : e.x <= room.gridW && e.y + e.length <= room.gridH);
    if (!ok) throw new HomeError('invalid', '牆或門超出地板範圍');
  }

  // ───────────────────────── 待採購清單 ─────────────────────────

  /** 這個物品在待採購清單裡的項目 */
  shoppingFor(itemId: string): ShoppingEntry[] {
    return this.state.shopping.filter((e) => e.itemId === itemId);
  }

  /** 加進待採購。給 itemId 是家裡已有的物品（名稱預設用物品名稱）；不給是家裡沒有的新東西。已經在清單裡就直接回傳那一項 */
  addShopping(input: { name?: string; itemId?: string | null; note?: string | null }): string {
    const uid = this.requireUid();
    const item = input.itemId ? this.must(this.item(input.itemId), '物品') : null;
    if (item) {
      const existing = this.shoppingFor(item.id)[0];
      if (existing) return existing.id;
    }
    const name = requireName(input.name ?? item?.name ?? '', '名稱', MAX_NAME);
    const note = input.note ? normalizeName(input.note).slice(0, 100) || null : null;
    return this.createDoc('shopping', {
      name,
      itemId: item?.id ?? null,
      note,
      shared: item ? item.shared : true,
      ownerUid: item ? item.ownerUid : uid,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  }

  updateShopping(id: string, patch: { name?: string; note?: string | null }) {
    this.must(this.state.shopping.find((e) => e.id === id), '待採購項目');
    const data: DocumentData = {};
    if (patch.name !== undefined) data.name = requireName(patch.name, '名稱', MAX_NAME);
    if (patch.note !== undefined) data.note = patch.note ? normalizeName(patch.note).slice(0, 100) || null : null;
    const batch = writeBatch(this.db);
    batch.update(this.ref('shopping', id), data);
    this.commit(batch);
  }

  /** 從清單刪除（買好了之後也呼叫這個） */
  deleteShopping(id: string) {
    const batch = writeBatch(this.db);
    batch.delete(this.ref('shopping', id));
    this.commit(batch);
  }

  /** 需要補貨、但還沒在待採購清單裡的物品（主頁提示用） */
  restockSuggestions(): Item[] {
    return this.state.items.filter((i) => this.statuses(i).some((s) => s.kind === 'restock') && this.shoppingFor(i.id).length === 0);
  }

  // ───────────────────────── 盒子 ─────────────────────────

  /** 新增盒子：placement 給 roomId（放在房間地上），或 cabinetId + shelf + slot（放在櫃子某一格） */
  addBox(input: { name: string; placement: Partial<Placement> }): string {
    const at = this.resolveBoxPlacement(input.placement);
    const id = this.createDoc('boxes', {
      name: requireName(input.name, '盒子名稱'),
      ...at,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  }

  renameBox(id: string, name: string) {
    this.must(this.box(id), '盒子');
    const batch = writeBatch(this.db);
    batch.update(this.ref('boxes', id), stamp({ name: requireName(name, '盒子名稱') }));
    this.commit(batch);
  }

  /** 移動盒子，裡面的物品自動跟著走 */
  moveBox(id: string, placement: Partial<Placement>) {
    const box = this.must(this.box(id), '盒子');
    const at = this.resolveBoxPlacement(placement);
    const ops: BatchOp[] = [(b) => b.update(this.ref('boxes', box.id), stamp(at))];
    for (const item of this.itemsInBox(box.id)) {
      ops.push(...this.itemVisibilityOps(item, at, { roomId: at.roomId }));
    }
    this.commitMany(ops, '移動盒子失敗');
  }

  /** 刪除盒子：裡面的物品改成放在盒子原本的位置 */
  deleteBox(id: string) {
    const box = this.must(this.box(id), '盒子');
    const ops: BatchOp[] = [(b) => b.delete(this.ref('boxes', box.id))];
    const at = { roomId: box.roomId, cabinetId: box.cabinetId, shelf: box.shelf, slot: box.slot, boxId: null };
    for (const item of this.itemsInBox(box.id)) ops.push((b) => b.update(this.ref('items', item.id), stamp(at)));
    this.commitMany(ops, '刪除盒子失敗');
  }

  private resolveBoxPlacement(p: Partial<Placement>) {
    if (p.cabinetId) {
      const cabinet = this.must(this.cabinet(p.cabinetId), '傢俱');
      if (!isValidSlot(cabinet, p.shelf ?? null, p.slot ?? null)) throw new HomeError('invalid', '這件傢俱沒有這一格');
      return {
        roomId: cabinet.roomId,
        cabinetId: cabinet.id,
        shelf: p.shelf!,
        slot: p.slot!,
        shared: cabinet.shared,
        ownerUid: cabinet.ownerUid,
      };
    }
    const room = this.must(this.room(p.roomId), '房間');
    return { roomId: room.id, cabinetId: null, shelf: null, slot: null, shared: room.shared, ownerUid: room.ownerUid };
  }

  // ───────────────────────── 物品 ─────────────────────────

  /** 新增物品，只有 name 必填。回傳物品 ID */
  addItem(input: ItemInput): string {
    const uid = this.requireUid();
    const fields = this.itemFields(input, null);
    const id = this.createDoc('items', {
      // 沒指定位置的物品預設全家看得到
      shared: true,
      ownerUid: uid,
      ...fields,
      lastUsedAt: null,
      photoIds: [],
      coverThumb: null,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (fields.roomId) this.recordRoomUse(fields.roomId as string);
    return id;
  }

  /** 修改物品，只會改有給的欄位 */
  updateItem(id: string, patch: Partial<ItemInput>) {
    const item = this.must(this.item(id), '物品');
    const fields = this.itemFields(patch, item);
    const ops: BatchOp[] = [];
    const vis = fields.shared !== undefined ? { shared: fields.shared as boolean, ownerUid: fields.ownerUid as string } : null;
    if (vis && (vis.shared !== item.shared || vis.ownerUid !== item.ownerUid)) {
      ops.push(...this.photoVisibilityOps(item, vis));
      for (const e of this.shoppingFor(id)) ops.push((b) => b.update(this.ref('shopping', e.id), vis));
    }
    ops.unshift((b) => b.update(this.ref('items', id), stamp(fields)));
    this.commitMany(ops);
    if (patch.placement && fields.roomId) this.recordRoomUse(fields.roomId as string);
  }

  deleteItem(id: string) {
    const item = this.must(this.item(id), '物品');
    const ops: BatchOp[] = [(b) => b.delete(this.ref('items', id))];
    for (const pid of item.photoIds) ops.push((b) => b.delete(this.photoRef(id, pid)));
    // 待採購清單裡的這一項保留，但變成「家裡沒有的東西」
    for (const e of this.shoppingFor(id)) ops.push((b) => b.update(this.ref('shopping', e.id), { itemId: null }));
    this.commitMany(ops, '刪除物品失敗');
  }

  /** 「已使用」：使用週期從現在重新計時 */
  markUsed(id: string) {
    this.must(this.item(id), '物品');
    const batch = writeBatch(this.db);
    batch.update(this.ref('items', id), stamp({ lastUsedAt: serverTimestamp() }));
    this.commit(batch);
  }

  /** 數量 + / −（不會低於 0）。剛降到補貨門檻時觸發 onRestockNeeded */
  /** 剛寫入、快照還沒回來的數量（連按 +/− 時不會漏算） */
  private recentQuantity = new Map<string, { value: number | null; at: number }>();

  private currentQuantity(item: Item): number | null {
    const r = this.recentQuantity.get(item.id);
    return r && Date.now() - r.at < 3000 ? r.value : item.quantity;
  }

  changeQuantity(id: string, delta: number) {
    const item = this.must(this.item(id), '物品');
    this.setQuantity(id, Math.max(0, (this.currentQuantity(item) ?? 0) + delta));
  }

  setQuantity(id: string, quantity: number | null) {
    const item = this.must(this.item(id), '物品');
    if (quantity != null && !isNonNegInt(quantity)) throw new HomeError('invalid', '數量要是 0 以上的整數');
    const batch = writeBatch(this.db);
    batch.update(this.ref('items', id), stamp({ quantity }));
    this.commit(batch);
    const before = this.currentQuantity(item);
    this.recentQuantity.set(id, { value: quantity, at: Date.now() });
    const t = item.restockThreshold;
    if (t != null && quantity != null && quantity <= t && (before == null || before > t)) {
      const updated = { ...item, quantity };
      for (const fn of this.restockListeners) fn({ item: updated, quantity });
    }
  }

  /** 把 ItemInput 轉成要寫入的欄位，並檢查標籤和位置 */
  private itemFields(input: Partial<ItemInput>, existing: Item | null): DocumentData {
    const f: DocumentData = {};
    if (existing === null || input.name !== undefined) f.name = requireName(input.name ?? '', '名稱', MAX_NAME);
    if (existing === null || input.categoryId !== undefined) f.categoryId = this.checkTag(input.categoryId, 'category');
    if (existing === null || input.brandId !== undefined) f.brandId = this.checkTag(input.brandId, 'brand');
    if (existing === null || input.tagIds !== undefined) {
      f.tagIds = [...new Set(input.tagIds ?? [])];
      (f.tagIds as string[]).forEach((t) => this.checkTag(t, 'tag'));
    }
    if (existing === null || input.expiryDate !== undefined) {
      f.expiryDate = input.expiryDate ? Timestamp.fromDate(startOfDay(input.expiryDate)) : null;
    }
    if (existing === null || input.expiryNotifyDays !== undefined) {
      f.expiryNotifyDays = optInt(input.expiryNotifyDays, '提前提醒天數');
    }
    if (existing === null || input.usageEvery !== undefined || input.usageUnit !== undefined) {
      const every = input.usageEvery !== undefined ? input.usageEvery : (existing?.usageEvery ?? null);
      const unit = input.usageUnit !== undefined ? input.usageUnit : (existing?.usageUnit ?? null);
      if (every != null && (!Number.isInteger(every) || every < 1)) throw new HomeError('invalid', '使用週期要是 1 以上的整數');
      if (every != null && !['day', 'week', 'month'].includes(unit ?? '')) throw new HomeError('invalid', '請選擇使用週期的單位');
      f.usageEvery = every ?? null;
      f.usageUnit = every != null ? unit : null;
    }
    if (existing === null || input.quantity !== undefined) f.quantity = optInt(input.quantity, '數量');
    if (existing === null || input.restockThreshold !== undefined) f.restockThreshold = optInt(input.restockThreshold, '補貨門檻');
    if (existing === null || input.placement !== undefined) Object.assign(f, this.resolveItemPlacement(input.placement, existing));
    return f;
  }

  private checkTag(id: string | null | undefined, kind: TagKind): string | null {
    if (!id) return null;
    const tag = this.tag(id);
    if (!tag || tag.kind !== kind) throw new HomeError('invalid', '標籤不存在或類型不符');
    return id;
  }

  /** 位置 → 欄位。放在房間裡時，誰看得到跟著房間；沒有位置時維持原本的 */
  private resolveItemPlacement(p: Partial<Placement> | undefined, existing: Item | null): DocumentData {
    const keep = existing ? { shared: existing.shared, ownerUid: existing.ownerUid } : {};
    if (p?.boxId) {
      const box = this.must(this.box(p.boxId), '盒子');
      return { roomId: box.roomId, cabinetId: null, shelf: null, slot: null, boxId: box.id, shared: box.shared, ownerUid: box.ownerUid };
    }
    if (p?.cabinetId) {
      const cabinet = this.must(this.cabinet(p.cabinetId), '傢俱');
      if (!isValidSlot(cabinet, p.shelf ?? null, p.slot ?? null)) throw new HomeError('invalid', '這件傢俱沒有這一格');
      return {
        roomId: cabinet.roomId,
        cabinetId: cabinet.id,
        shelf: p.shelf,
        slot: p.slot,
        boxId: null,
        shared: cabinet.shared,
        ownerUid: cabinet.ownerUid,
      };
    }
    if (p?.roomId) {
      const room = this.must(this.room(p.roomId), '房間');
      return { roomId: room.id, cabinetId: null, shelf: null, slot: null, boxId: null, shared: room.shared, ownerUid: room.ownerUid };
    }
    return { roomId: null, cabinetId: null, shelf: null, slot: null, boxId: null, ...keep };
  }

  // ───────────────────────── 照片 ─────────────────────────

  /**
   * 加一張照片（相機或相簿的檔案）。會先壓縮，第一張自動成為封面。回傳照片 ID。
   * 也可以傳入已經用 compressPhoto() 壓好的照片。
   */
  async addPhoto(itemId: string, file: Blob | CompressedPhoto): Promise<string> {
    const before = this.must(this.item(itemId), '物品');
    if (before.photoIds.length >= MAX_PHOTOS_PER_ITEM) throw new HomeError('too-many-photos', `每個物品最多 ${MAX_PHOTOS_PER_ITEM} 張照片`);
    const photo = file instanceof Blob ? await compressPhoto(file) : file;
    // 壓縮期間資料可能變了，重新讀一次
    const item = this.must(this.item(itemId), '物品');
    if (item.photoIds.length >= MAX_PHOTOS_PER_ITEM) throw new HomeError('too-many-photos', `每個物品最多 ${MAX_PHOTOS_PER_ITEM} 張照片`);
    const ref = doc(collection(this.ref('items', itemId), 'photos'));
    const batch = writeBatch(this.db);
    batch.set(ref, {
      data: photo.data,
      width: photo.width,
      height: photo.height,
      shared: item.shared,
      ownerUid: item.ownerUid,
      createdAt: serverTimestamp(),
    });
    const patch: DocumentData = { photoIds: [...item.photoIds, ref.id] };
    if (item.photoIds.length === 0) patch.coverThumb = photo.thumb;
    batch.update(this.ref('items', itemId), stamp(patch));
    this.commit(batch, '儲存照片失敗');
    return ref.id;
  }

  async removePhoto(itemId: string, photoId: string): Promise<void> {
    const item = this.must(this.item(itemId), '物品');
    if (!item.photoIds.includes(photoId)) return;
    const photoIds = item.photoIds.filter((p) => p !== photoId);
    const patch: DocumentData = { photoIds };
    if (item.photoIds[0] === photoId) patch.coverThumb = photoIds.length ? await this.thumbOf(itemId, photoIds[0]) : null;
    const batch = writeBatch(this.db);
    batch.delete(this.photoRef(itemId, photoId));
    batch.update(this.ref('items', itemId), stamp(patch));
    this.commit(batch, '刪除照片失敗');
  }

  /** 調整照片順序（拖曳後呼叫），第一張是封面 */
  async reorderPhotos(itemId: string, photoIds: string[]): Promise<void> {
    const item = this.must(this.item(itemId), '物品');
    const same = photoIds.length === item.photoIds.length && photoIds.every((p) => item.photoIds.includes(p));
    if (!same) throw new HomeError('invalid', '照片順序不正確');
    const patch: DocumentData = { photoIds: [...photoIds] };
    if (photoIds[0] && photoIds[0] !== item.photoIds[0]) patch.coverThumb = await this.thumbOf(itemId, photoIds[0]);
    const batch = writeBatch(this.db);
    batch.update(this.ref('items', itemId), stamp(patch));
    this.commit(batch);
  }

  /**
   * 一次儲存物品的全部照片（表單按「儲存」時用）。
   * entries 依顯示順序，第一張是封面：字串＝保留原有的照片 ID，物件＝新照片（compressPhoto() 的結果）。
   * 沒出現在 entries 裡的原有照片會被刪除。
   */
  async savePhotos(itemId: string, entries: (string | CompressedPhoto)[]): Promise<void> {
    const item = this.must(this.item(itemId), '物品');
    if (entries.length > MAX_PHOTOS_PER_ITEM) throw new HomeError('too-many-photos', `每個物品最多 ${MAX_PHOTOS_PER_ITEM} 張照片`);
    for (const e of entries) {
      if (typeof e === 'string' && !item.photoIds.includes(e)) throw new HomeError('invalid', '照片不存在');
    }
    const batch = writeBatch(this.db);
    const keep = new Set(entries.filter((e): e is string => typeof e === 'string'));
    for (const pid of item.photoIds) if (!keep.has(pid)) batch.delete(this.photoRef(itemId, pid));
    const ids = entries.map((e) => {
      if (typeof e === 'string') return e;
      const ref = doc(collection(this.ref('items', itemId), 'photos'));
      batch.set(ref, {
        data: e.data,
        width: e.width,
        height: e.height,
        shared: item.shared,
        ownerUid: item.ownerUid,
        createdAt: serverTimestamp(),
      });
      return ref.id;
    });
    const patch: DocumentData = { photoIds: ids };
    const first = entries[0];
    if (!first) patch.coverThumb = null;
    else if (typeof first !== 'string') patch.coverThumb = first.thumb;
    else if (first !== item.photoIds[0]) patch.coverThumb = await this.thumbOf(itemId, first);
    batch.update(this.ref('items', itemId), stamp(patch));
    this.commit(batch, '儲存照片失敗');
  }

  /** 讀取物品的全部照片（依順序）。讀過的會快取在手機，離線也看得到 */
  async getPhotos(itemId: string): Promise<ItemPhoto[]> {
    const item = this.must(this.item(itemId), '物品');
    const snaps = await Promise.all(item.photoIds.map((pid) => getDoc(this.photoRef(itemId, pid)).catch(() => null)));
    return snaps.filter((s): s is DocSnap => !!s?.exists()).map((s) => withId<ItemPhoto>(s));
  }

  private async thumbOf(itemId: string, photoId: string): Promise<Bytes | null> {
    const snap = await getDoc(this.photoRef(itemId, photoId));
    const data = snap.get('data');
    return data instanceof Bytes ? thumbFromPhoto(data) : null;
  }

  // ───────────────────────── 最近用過的房間（存在這台裝置） ─────────────────────────

  private recentKey() {
    return `homestock.recentRooms.${this.state.familyId}`;
  }

  private recentRoomIds(): string[] {
    try {
      const v = JSON.parse(this.storage.getItem(this.recentKey()) ?? '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  /** 登錄物品選了某個房間後會自動呼叫；UI 也可以自己呼叫 */
  recordRoomUse(roomId: string) {
    const ids = [roomId, ...this.recentRoomIds().filter((r) => r !== roomId)].slice(0, MAX_RECENT_ROOMS);
    this.storage.setItem(this.recentKey(), JSON.stringify(ids));
  }

  // ───────────────────────── 同步 ─────────────────────────

  /** 等到所有寫入都同步到雲端（沒網路時會一直等） */
  flush(): Promise<void> {
    return waitForPendingWrites(this.db);
  }

  /** 從雲端重新讀家庭資料，確認連線和權限正常 */
  async checkServer(): Promise<boolean> {
    try {
      await getDocFromServer(this.familyRef());
      return true;
    } catch {
      return false;
    }
  }

  // ───────────────────────── 內部工具 ─────────────────────────

  /** 房間切換共用或私人時，裡面所有東西的權限欄位 */
  private visibilityOps(room: Room, vis: { shared: boolean; ownerUid: string }): BatchOp[] {
    const ops: BatchOp[] = [];
    for (const c of this.cabinetsIn(room.id)) ops.push((b) => b.update(this.ref('cabinets', c.id), stamp(vis)));
    for (const x of this.state.boxes.filter((x) => x.roomId === room.id)) ops.push((b) => b.update(this.ref('boxes', x.id), stamp(vis)));
    for (const e of this.edgesIn(room.id)) ops.push((b) => b.update(this.ref('edges', e.id), vis));
    for (const i of this.state.items.filter((i) => i.roomId === room.id)) ops.push(...this.itemVisibilityOps(i, vis));
    return ops;
  }

  private itemVisibilityOps(item: Item, vis: { shared: boolean; ownerUid: string }, extra: DocumentData = {}): BatchOp[] {
    const v = { shared: vis.shared, ownerUid: vis.ownerUid };
    return [
      (b) => b.update(this.ref('items', item.id), stamp({ ...extra, ...v })),
      ...this.photoVisibilityOps(item, v),
      ...this.shoppingFor(item.id).map((e) => (b: Batch) => b.update(this.ref('shopping', e.id), v)),
    ];
  }

  private photoVisibilityOps(item: Item, vis: { shared: boolean; ownerUid: string }): BatchOp[] {
    return item.photoIds.map((pid) => (b: Batch) => b.update(this.photoRef(item.id, pid), vis));
  }

  private commit(batch: Batch, message?: string) {
    // 不等雲端回應：沒網路時寫入會先存在手機，畫面立刻更新，連線後才真正送出
    batch.commit().catch((err) => this.reportError(err, message));
  }

  /** 超過 batch 上限時拆成好幾批 */
  private commitMany(ops: BatchOp[], message?: string) {
    for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
      const batch = writeBatch(this.db);
      ops.slice(i, i + BATCH_LIMIT).forEach((op) => op(batch));
      this.commit(batch, message);
    }
  }

  private requireUid(): string {
    if (!this.state.uid) throw new HomeError('not-signed-in', '尚未登入，請確認網路後重新開啟');
    return this.state.uid;
  }

  private requireFamily(): string {
    if (!this.state.familyId) throw new HomeError('no-family', '還沒有加入家庭');
    return this.state.familyId;
  }

  private requireOwner() {
    if (!this.isFamilyOwner) throw new HomeError('not-owner', '只有家庭建立者可以做這件事');
  }

  private requireOnline() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new HomeError('offline', '這個動作需要網路，請連線後再試');
    }
  }

  private must<T>(value: T | undefined, what: string): T {
    if (!value) throw new HomeError('not-found', `找不到這個${what}`);
    return value;
  }

  private familyRef() {
    return doc(this.db, 'families', this.requireFamily());
  }

  private col(name: string) {
    return collection(this.familyRef(), name);
  }

  private ref(name: string, id: string) {
    return doc(this.familyRef(), name, id);
  }

  private photoRef(itemId: string, photoId: string) {
    return doc(this.familyRef(), 'items', itemId, 'photos', photoId);
  }
}

// ───────────────────────── 小工具 ─────────────────────────

type BatchOp = (b: Batch) => void;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 內建傢俱：名稱、預設大小、預設的層格（空陣列＝不能放東西）。順序就是「新增傢俱」裡的順序 */
export const BUILTIN_FURNITURE: Record<FurnitureKind, { name: string; w: number; h: number; shelfCols: number[] }> = {
  cabinet: { name: '櫃子', w: 2, h: 1, shelfCols: [2, 2, 2] },
  shelf: { name: '層架', w: 2, h: 1, shelfCols: [2, 2, 2] },
  bed: { name: '床', w: 2, h: 3, shelfCols: [] },
  table: { name: '桌子', w: 2, h: 1, shelfCols: [] },
  chair: { name: '椅子', w: 1, h: 1, shelfCols: [] },
  desk: { name: '書桌', w: 2, h: 1, shelfCols: [] },
  sofa: { name: '沙發', w: 3, h: 1, shelfCols: [] },
  tv: { name: '電視', w: 2, h: 1, shelfCols: [] },
  fridge: { name: '冰箱', w: 1, h: 1, shelfCols: [] },
  washer: { name: '洗衣機', w: 1, h: 1, shelfCols: [] },
  toilet: { name: '馬桶', w: 1, h: 1, shelfCols: [] },
  bath: { name: '浴缸', w: 2, h: 1, shelfCols: [] },
  plant: { name: '盆栽', w: 1, h: 1, shelfCols: [] },
};

export const FURNITURE_KINDS = Object.keys(BUILTIN_FURNITURE) as FurnitureKind[];

/** 讀進來的傢俱和樣板補上預設值（舊資料可能少欄位） */
function normalizeFurniture<T extends DocumentData>(d: T): T {
  const kind = d.kind in BUILTIN_FURNITURE ? d.kind : 'cabinet';
  const shelfCols = Array.isArray(d.shelfCols) ? d.shelfCols : [];
  const shelfNames = fixShelfNames(d.shelfNames, shelfCols.length, false);
  // 舊資料只有 rotated（true＝90°）
  const rotation = d.rotation != null ? toRotation(d.rotation) : d.rotated ? 90 : 0;
  return { ...d, kind, shelfCols, shelfNames, rotation, rotated: rotation % 180 !== 0 };
}

/** 層名陣列對齊層數：多的截掉、少的補 null、空白變 null */
function fixShelfNames(names: (string | null)[] | undefined, length: number, strict = true): (string | null)[] {
  return Array.from({ length }, (_, i) => {
    const n = normalizeName(typeof names?.[i] === 'string' ? names[i]! : '');
    if (strict && n.length > 20) throw new HomeError('invalid', '層名最多 20 個字');
    return n || null;
  });
}

/** 在地板上實際佔的格子（轉 90° 或 270° 時寬高對調） */
export function footprint(x: { x: number; y: number; w: number; h: number; rotation?: number; rotated?: boolean }): Rect {
  const swap = x.rotation != null ? toRotation(x.rotation) % 180 !== 0 : !!x.rotated;
  return { x: x.x, y: x.y, w: swap ? x.h : x.w, h: swap ? x.w : x.h };
}

/** 角度換成 0、90、180、270（-90 → 270、360 → 0；不是 90 的倍數就取最接近的） */
export function toRotation(deg: number): Rotation {
  const n = ((Math.round((Number(deg) || 0) / 90) % 4) + 4) % 4;
  return (n * 90) as Rotation;
}

function checkLayout(l: { x: number; y: number; w: number; h: number }) {
  if (![l.x, l.y].every(isNonNegInt) || ![l.w, l.h].every((n) => Number.isInteger(n) && n >= 1 && n <= 50)) {
    throw new HomeError('invalid', '位置或大小不正確');
  }
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function stamp(data: DocumentData): DocumentData {
  return { ...data, updatedAt: serverTimestamp() };
}

function withId<T>(snap: DocSnap): T {
  // 還沒同步的 serverTimestamp 先用本機時間估計，排序和顯示才不會是 null
  return { ...snapData(snap), id: snap.id } as T;
}

function byTime(field: string) {
  return (a: DocumentData, b: DocumentData) => (a[field]?.toMillis?.() ?? 0) - (b[field]?.toMillis?.() ?? 0);
}

function requireName(value: string, what: string, max = 50): string {
  const clean = normalizeName(value ?? '');
  if (!clean) throw new HomeError('invalid', `請輸入${what}`);
  if (clean.length > max) throw new HomeError('invalid', `${what}最多 ${max} 個字`);
  return clean;
}

function requireShelfCols(cols: number[]) {
  if (!Array.isArray(cols) || !isValidShelfCols(cols)) throw new HomeError('invalid', '可以放東西的傢俱至少要 1 層，每層至少 1 格');
}

function isNonNegInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0;
}

function optInt(n: number | null | undefined, what: string): number | null {
  if (n == null) return null;
  if (!isNonNegInt(n)) throw new HomeError('invalid', `${what}要是 0 以上的整數`);
  return n;
}

function gridSize(n: number): number {
  if (!Number.isInteger(n) || n < 3 || n > 50) throw new HomeError('invalid', '地板大小要在 3 到 50 格之間');
  return n;
}

function isPermissionDenied(err: unknown): boolean {
  return (err as { code?: string })?.code === 'permission-denied';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}
