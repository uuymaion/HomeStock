// 資料庫轉接層：HomeStore 只透過這裡讀寫。
// 傳進來的是 Firebase 的物件就交給 Firebase，是示範模式的假資料庫就交給 fake/fakeDb.ts。
// 這樣 HomeStore 的程式不用分兩份，切換模式只要換掉建立時給的 db 和 auth。

import { signInAnonymously as fbSignIn, type Auth } from 'firebase/auth';
import * as fs from 'firebase/firestore';
import { FakeAuth, FakeBatch, FakeDb, FakeDocSnap, FakeQuery, FakeQuerySnap, FakeRef, fakeSnapshot, randomId } from './fake/fakeDb';

export { Bytes, serverTimestamp, Timestamp } from 'firebase/firestore';
export type { DocumentData } from 'firebase/firestore';

export type AnyDb = fs.Firestore | FakeDb;
export type AnyAuth = Auth | FakeAuth;
export type DocRef = fs.DocumentReference | FakeRef;
export type ColRef = fs.CollectionReference | FakeRef;
export type AnyQuery = fs.Query | FakeQuery;
/** 批次寫入：Firebase 和示範模式共用同一個介面 */
export interface Batch {
  set(ref: DocRef, data: fs.DocumentData): void;
  update(ref: DocRef, data: fs.DocumentData): void;
  delete(ref: DocRef): void;
  commit(): Promise<void>;
}
export type DocSnap = fs.DocumentSnapshot | FakeDocSnap;
export type QuerySnap = fs.QuerySnapshot | FakeQuerySnap;
export type Unsubscribe = () => void;

const isFake = (x: unknown): x is FakeDb | FakeRef | FakeQuery => x instanceof FakeDb || x instanceof FakeRef || x instanceof FakeQuery;
const fakeDbOf = (x: FakeDb | FakeRef) => (x instanceof FakeDb ? x : x.db);

export function doc(parent: AnyDb | DocRef | ColRef, ...segments: string[]): DocRef {
  if (isFake(parent)) {
    const base = parent instanceof FakeDb ? '' : (parent as FakeRef).path;
    let path = [base, ...segments].filter(Boolean).join('/');
    // 只給集合時自動產生 ID
    if (path.split('/').length % 2 === 1) path += '/' + randomId();
    return fakeDbOf(parent as FakeDb | FakeRef).ref(path);
  }
  if (segments.length === 0) return fs.doc(parent as fs.CollectionReference);
  return fs.doc(parent as fs.Firestore, ...(segments as [string]));
}

export function collection(parent: AnyDb | DocRef, ...segments: string[]): ColRef {
  if (isFake(parent)) {
    const base = parent instanceof FakeDb ? '' : (parent as FakeRef).path;
    return fakeDbOf(parent as FakeDb | FakeRef).ref([base, ...segments].filter(Boolean).join('/'));
  }
  return fs.collection(parent as fs.Firestore, ...(segments as [string]));
}

export interface EqFilter {
  field: string;
  value: unknown;
}

export function where(field: string, _op: '==', value: unknown): EqFilter {
  return { field, value };
}

export function query(ref: ColRef, ...filters: EqFilter[]): AnyQuery {
  if (ref instanceof FakeRef) return new FakeQuery(ref, filters);
  return fs.query(ref, ...filters.map((f) => fs.where(f.field, '==', f.value)));
}

export function writeBatch(db: AnyDb): Batch {
  if (db instanceof FakeDb) {
    const b = new FakeBatch(db);
    return {
      set: (ref, data) => void b.set(ref as FakeRef, data),
      update: (ref, data) => void b.update(ref as FakeRef, data),
      delete: (ref) => void b.delete(ref as FakeRef),
      commit: () => b.commit(),
    };
  }
  const b = fs.writeBatch(db);
  return {
    set: (ref, data) => void b.set(ref as fs.DocumentReference, data),
    update: (ref, data) => void b.update(ref as fs.DocumentReference, data),
    delete: (ref) => void b.delete(ref as fs.DocumentReference),
    commit: () => b.commit(),
  };
}

/** 監聽一份文件（包含「是否還有沒同步的寫入」這類變化） */
export function onDocSnapshot(ref: DocRef, next: (snap: DocSnap) => void, error: (err: unknown) => void): Unsubscribe {
  if (ref instanceof FakeRef) return fakeSnapshot(ref, next as never);
  return fs.onSnapshot(ref, { includeMetadataChanges: true }, next, error);
}

/** 監聽一個集合或查詢 */
export function onQuerySnapshot(target: ColRef | AnyQuery, next: (snap: QuerySnap) => void, error: (err: unknown) => void): Unsubscribe {
  if (target instanceof FakeRef || target instanceof FakeQuery) return fakeSnapshot(target, next as never);
  return fs.onSnapshot(target as fs.Query, { includeMetadataChanges: true }, next, error);
}

export async function getDoc(ref: DocRef): Promise<DocSnap> {
  if (ref instanceof FakeRef) return new FakeDocSnap(ref, ref.db.docs.get(ref.path));
  return fs.getDoc(ref);
}

export async function getDocFromServer(ref: DocRef): Promise<DocSnap> {
  if (ref instanceof FakeRef) return getDoc(ref);
  return fs.getDocFromServer(ref);
}

export async function getDocsFromServer(ref: ColRef): Promise<{ docs: DocSnap[] }> {
  if (ref instanceof FakeRef) return { docs: ref.db.list(ref.path).map(([p, d]) => new FakeDocSnap(ref.db.ref(p), d)) };
  return fs.getDocsFromServer(ref);
}

export async function waitForPendingWrites(db: AnyDb): Promise<void> {
  if (db instanceof FakeDb) return;
  return fs.waitForPendingWrites(db);
}

export async function signInAnonymously(auth: AnyAuth): Promise<{ user: { uid: string } }> {
  if (auth instanceof FakeAuth) return auth.signIn();
  return fbSignIn(auth);
}

/** 文件資料；Firebase 的 serverTimestamp 還沒同步時先用本機時間估計 */
export function snapData(snap: DocSnap): fs.DocumentData {
  if (snap instanceof FakeDocSnap) return snap.data() ?? {};
  return snap.data({ serverTimestamps: 'estimate' }) ?? {};
}

export function isDocSnapExisting(snap: DocSnap): boolean {
  return snap.exists();
}
