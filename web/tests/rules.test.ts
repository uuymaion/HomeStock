// 直接測試 firestore.rules（不經過 HomeStore），確認繞過 App 也改不到不該改的資料。
// 執行：npm run test:rules

import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Bytes, deleteDoc, doc, getDoc, getDocs, collection, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

const FAM = 'RULE22';
const KEY = createHash('sha256').update(`homestock|${FAM}|secret`).digest('hex');
let env: RulesTestEnvironment;

const settings = { notifyTime: '09:00', defaultExpiryNotifyDays: 7 };
const fam = (path = '') => `families/${FAM}${path}`;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-homestock',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  // 爸爸建立家庭（走跟 App 一樣的批次寫入）
  const db = env.authenticatedContext('dad').firestore();
  const b = writeBatch(db);
  b.set(doc(db, fam()), { name: '測試', ownerUid: 'dad', settings, createdAt: serverTimestamp() });
  b.set(doc(db, fam(`/keys/${KEY}`)), { createdAt: serverTimestamp() });
  b.set(doc(db, fam('/members/dad')), { nickname: '爸爸', joinKey: KEY, joinedAt: serverTimestamp() });
  await assertSucceeds(b.commit());
  // 媽媽加入
  const mdb = env.authenticatedContext('mom').firestore();
  await assertSucceeds(setDoc(doc(mdb, fam('/members/mom')), { nickname: '媽媽', joinKey: KEY, joinedAt: serverTimestamp() }));
  // 測試資料
  await env.withSecurityRulesDisabled(async (ctx) => {
    const a = ctx.firestore();
    await setDoc(doc(a, fam('/rooms/private')), { name: '書房', shared: false, ownerUid: 'dad', gridW: 10, gridH: 8 });
    await setDoc(doc(a, fam('/rooms/shared')), { name: '客廳', shared: true, ownerUid: 'dad', gridW: 10, gridH: 8 });
    await setDoc(doc(a, fam('/items/secret')), { name: '日記', shared: false, ownerUid: 'dad', tagIds: [], photoIds: [] });
  });
});

afterAll(async () => {
  await env?.cleanup();
});

const item = (patch: object = {}) => ({
  name: '牙刷',
  shared: true,
  ownerUid: 'mom',
  tagIds: [],
  photoIds: [],
  categoryId: null,
  brandId: null,
  quantity: null,
  restockThreshold: null,
  ...patch,
});

describe('firestore.rules', () => {
  it('沒登入、不是成員：什麼都讀不到', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), fam())));
    const stranger = env.authenticatedContext('stranger').firestore();
    await assertFails(getDoc(doc(stranger, fam())));
    await assertFails(getDocs(collection(stranger, fam('/members'))));
    await assertFails(getDocs(query(collection(stranger, fam('/rooms')), where('shared', '==', true))));
  });

  it('密碼錯誤或自己偽造密碼雜湊，都加不進家庭', async () => {
    const stranger = env.authenticatedContext('stranger').firestore();
    const wrong = createHash('sha256').update(`homestock|${FAM}|guess`).digest('hex');
    await assertFails(setDoc(doc(stranger, fam('/members/stranger')), { nickname: '路人', joinKey: wrong, joinedAt: serverTimestamp() }));
    const b = writeBatch(stranger);
    b.set(doc(stranger, fam(`/keys/${wrong}`)), { createdAt: serverTimestamp() });
    b.set(doc(stranger, fam('/members/stranger')), { nickname: '路人', joinKey: wrong, joinedAt: serverTimestamp() });
    await assertFails(b.commit());
    // 也不能幫別人加入
    await assertFails(setDoc(doc(stranger, fam('/members/someone')), { nickname: 'x', joinKey: KEY, joinedAt: serverTimestamp() }));
  });

  it('成員不能讀密碼雜湊、不能改家庭名稱，但可以改設定', async () => {
    const mom = env.authenticatedContext('mom').firestore();
    await assertFails(getDocs(collection(mom, fam('/keys'))));
    await assertFails(updateDoc(doc(mom, fam()), { name: '改名' }));
    await assertFails(updateDoc(doc(mom, fam()), { ownerUid: 'mom' }));
    await assertSucceeds(updateDoc(doc(mom, fam()), { settings: { ...settings, notifyTime: '20:00' } }));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext('dad').firestore(), fam()), { name: '王家' }));
  });

  it('只能改自己的暱稱；只有建立者能移除別人', async () => {
    const mom = env.authenticatedContext('mom').firestore();
    await assertSucceeds(updateDoc(doc(mom, fam('/members/mom')), { nickname: '老媽' }));
    await assertFails(updateDoc(doc(mom, fam('/members/mom')), { joinKey: 'x' }));
    await assertFails(updateDoc(doc(mom, fam('/members/dad')), { nickname: '老爸' }));
    await assertFails(deleteDoc(doc(mom, fam('/members/dad'))));
    await assertFails(deleteDoc(doc(env.authenticatedContext('dad').firestore(), fam('/members/dad'))));
  });

  it('私人資料：別人讀不到、改不到，查詢也要限定條件', async () => {
    const mom = env.authenticatedContext('mom').firestore();
    await assertFails(getDoc(doc(mom, fam('/rooms/private'))));
    await assertFails(getDoc(doc(mom, fam('/items/secret'))));
    await assertFails(updateDoc(doc(mom, fam('/items/secret')), { name: '偷看' }));
    await assertFails(deleteDoc(doc(mom, fam('/items/secret'))));
    await assertFails(getDocs(collection(mom, fam('/items'))));
    await assertSucceeds(getDocs(query(collection(mom, fam('/items')), where('shared', '==', true))));
    await assertSucceeds(getDocs(query(collection(mom, fam('/items')), where('ownerUid', '==', 'mom'))));
    await assertSucceeds(getDoc(doc(mom, fam('/rooms/shared'))));
  });

  it('不能把資料設成別人的私人資料；房間的共用或私人只有建立者能改', async () => {
    const mom = env.authenticatedContext('mom').firestore();
    await assertFails(setDoc(doc(mom, fam('/items/x1')), item({ shared: false, ownerUid: 'dad' })));
    await assertSucceeds(setDoc(doc(mom, fam('/items/x2')), item({ shared: false, ownerUid: 'mom' })));
    await assertSucceeds(setDoc(doc(mom, fam('/items/x3')), item({ shared: true, ownerUid: 'dad' })));
    await assertFails(setDoc(doc(mom, fam('/items/x4')), item({ name: '' })));
    await assertFails(setDoc(doc(mom, fam('/items/x5')), item({ photoIds: ['1', '2', '3', '4', '5', '6'] })));
    await assertFails(updateDoc(doc(mom, fam('/rooms/shared')), { shared: false }));
    await assertFails(updateDoc(doc(mom, fam('/rooms/shared')), { ownerUid: 'mom' }));
    await assertSucceeds(updateDoc(doc(mom, fam('/rooms/shared')), { name: '大客廳' }));
    await assertFails(setDoc(doc(mom, fam('/rooms/r9')), { name: '房', shared: true, ownerUid: 'dad', gridW: 10, gridH: 8 }));
  });

  it('照片大小上限', async () => {
    const mom = env.authenticatedContext('mom').firestore();
    const photo = (size: number) => ({ data: Bytes.fromUint8Array(new Uint8Array(size)), width: 1, height: 1, shared: true, ownerUid: 'mom' });
    await assertSucceeds(setDoc(doc(mom, fam('/items/x3/photos/p1')), photo(1000)));
    await assertFails(setDoc(doc(mom, fam('/items/x3/photos/p2')), photo(950_000)));
  });

  it('家庭代碼格式不對不能建立', async () => {
    const db = env.authenticatedContext('eve').firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'families/abc'), { name: 'x', ownerUid: 'eve', settings, createdAt: serverTimestamp() });
    b.set(doc(db, 'families/abc/members/eve'), { nickname: 'x', joinKey: KEY, joinedAt: serverTimestamp() });
    await assertFails(b.commit());
  });
});
