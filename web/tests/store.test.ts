// 在 Firebase 模擬器上跑完整流程：兩個人（爸爸建立家庭、媽媽加入），檢查同步和私人房間。
// 執行：npm run test:rules

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { Bytes, connectFirestoreEmulator, doc, getDoc, initializeFirestore, memoryLocalCache, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { footprint, HomeStore, toRotation, type HomeState } from '../src/store';

const apps: FirebaseApp[] = [];

function makeStore(name: string) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-homestock' }, `${name}-${Math.random()}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return { store: new HomeStore({ auth, db }), db };
}

function waitFor(store: HomeStore, check: (s: HomeState) => boolean, ms = 8000): Promise<HomeState> {
  return new Promise((resolve, reject) => {
    if (check(store.getState())) return resolve(store.getState());
    const timer = setTimeout(() => {
      off();
      reject(new Error('等待逾時'));
    }, ms);
    const off = store.subscribe((s) => {
      if (check(s)) {
        clearTimeout(timer);
        off();
        resolve(s);
      }
    });
  });
}

const dad = makeStore('dad');
const mom = makeStore('mom');
const errors: unknown[] = [];
let code = '';

beforeAll(async () => {
  dad.store.onError((e) => errors.push(e));
  mom.store.onError((e) => errors.push(e));
  await dad.store.start();
  await mom.store.start();
});

afterAll(async () => {
  dad.store.stop();
  mom.store.stop();
  await Promise.all(apps.map((a) => deleteApp(a)));
});

describe('HomeStore（模擬器）', () => {
  it('建立家庭：產生 6 碼代碼、預設大分類', async () => {
    code = await dad.store.createFamily({ familyName: '王家', nickname: '爸爸', password: 'pw1234' });
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const s = await waitFor(dad.store, (s) => s.loaded && s.tags.length === 3);
    expect(s.family?.name).toBe('王家');
    expect(s.family?.ownerUid).toBe(s.uid);
    expect(s.members.map((m) => m.nickname)).toEqual(['爸爸']);
    expect(s.tags.map((t) => t.name).sort()).toEqual(['洗漱用品', '衛生用品', '電子用品'].sort());
    expect(dad.store.isFamilyOwner).toBe(true);
  });

  it('加入家庭：密碼錯誤被拒，正確可以加入', async () => {
    await expect(mom.store.joinFamily({ code, password: 'wrong', nickname: '媽媽' })).rejects.toMatchObject({
      code: 'wrong-code-or-password',
    });
    await expect(mom.store.joinFamily({ code: 'ZZZZZZ', password: 'pw1234', nickname: '媽媽' })).rejects.toMatchObject({
      code: 'wrong-code-or-password',
    });
    await mom.store.joinFamily({ code: code.toLowerCase(), password: 'pw1234', nickname: '媽媽' });
    const s = await waitFor(mom.store, (s) => s.loaded && s.members.length === 2);
    expect(s.family?.name).toBe('王家');
    expect(mom.store.isFamilyOwner).toBe(false);
    await waitFor(dad.store, (s) => s.members.length === 2);
  });

  it('代碼已被使用時，別人無法覆蓋那個家庭', async () => {
    const { serverTimestamp } = await import('firebase/firestore');
    await expect(
      setDoc(doc(mom.db, 'families', code), {
        name: '搶走',
        ownerUid: mom.store.getState().uid,
        settings: { notifyTime: '09:00', defaultExpiryNotifyDays: 7 },
        createdAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('私人房間只有建立者看得到；切換成共用後全家同步', async () => {
    const shared = dad.store.addRoom({ name: '客廳', shared: true });
    const priv = dad.store.addRoom({ name: '書房', shared: false });
    const cab = dad.store.addCabinet({ roomId: priv, name: '書櫃', shelfCols: [3, 2, 2] });
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cab));
    const item = dad.store.addItem({ name: '護照', placement: { cabinetId: cab, shelf: 0, slot: 2 } });
    const ds = await waitFor(dad.store, (s) => s.items.some((i) => i.id === item));
    const it = ds.items.find((i) => i.id === item)!;
    expect(it).toMatchObject({ roomId: priv, shelf: 0, slot: 2, shared: false });
    expect(dad.store.placementText(it)).toBe('書房 › 書櫃 › 第 1 層第 3 格');

    await dad.store.flush();
    const ms = await waitFor(mom.store, (s) => s.rooms.some((r) => r.id === shared));
    expect(ms.rooms.map((r) => r.name)).toEqual(['客廳']);
    expect(ms.cabinets).toHaveLength(0);
    expect(ms.items).toHaveLength(0);

    // 媽媽不能把爸爸的私人房間改成共用（她根本看不到）
    expect(() => mom.store.updateRoom(priv, { shared: true })).toThrow();

    dad.store.updateRoom(priv, { shared: true });
    const ms2 = await waitFor(mom.store, (s) => s.items.some((i) => i.id === item) && s.cabinets.length === 1);
    expect(ms2.rooms).toHaveLength(2);
    expect(mom.store.placementText(ms2.items[0])).toBe('書房 › 書櫃 › 第 1 層第 3 格');

    // 媽媽不能把爸爸的共用房間改成私人
    expect(() => mom.store.updateRoom(priv, { shared: false })).toThrow(/只有房間建立者/);

    dad.store.updateRoom(priv, { shared: false });
    await waitFor(mom.store, (s) => s.items.length === 0 && s.cabinets.length === 0 && s.rooms.length === 1);
  });

  it('傢俱格數不合法會被擋；減少格數時物品移到最接近的格子', async () => {
    const s = dad.store.getState();
    const cab = s.cabinets[0];
    expect(() => dad.store.addItem({ name: 'x', placement: { cabinetId: cab.id, shelf: 1, slot: 2 } })).toThrow(/沒有這一格/);
    expect(() => dad.store.addCabinet({ roomId: cab.roomId, name: 'y', shelfCols: [] })).toThrow();
    dad.store.updateCabinet(cab.id, { shelfCols: [1] });
    const s2 = await waitFor(dad.store, (s) => s.items[0]?.slot === 0 && s.items[0]?.shelf === 0);
    expect(s2.cabinets[0].shelfCols).toEqual([1]);
  });

  it('移動盒子時，裡面的物品跟著走（包含權限）', async () => {
    const s = mom.store.getState();
    const living = s.rooms.find((r) => r.name === '客廳')!;
    const box = mom.store.addBox({ name: '藥盒', placement: { roomId: living.id } });
    await waitFor(mom.store, (s) => s.boxes.some((b) => b.id === box));
    const med = mom.store.addItem({ name: '感冒藥', placement: { boxId: box }, quantity: 3, restockThreshold: 1 });
    await waitFor(dad.store, (s) => s.items.some((i) => i.id === med));

    const momRoom = mom.store.addRoom({ name: '媽媽房間', shared: false });
    await waitFor(mom.store, (s) => s.rooms.some((r) => r.id === momRoom));
    mom.store.moveBox(box, { roomId: momRoom });
    const ms = await waitFor(mom.store, (s) => s.items.find((i) => i.id === med)?.roomId === momRoom);
    expect(ms.items.find((i) => i.id === med)).toMatchObject({ boxId: box, shared: false, ownerUid: ms.uid });
    await waitFor(dad.store, (s) => !s.items.some((i) => i.id === med) && !s.boxes.some((b) => b.id === box));
  });

  it('數量減到門檻時觸發補貨事件；已使用重新計時', async () => {
    const med = mom.store.getState().items.find((i) => i.name === '感冒藥')!;
    const events: number[] = [];
    mom.store.onRestockNeeded((e) => events.push(e.quantity));
    mom.store.changeQuantity(med.id, -1);
    await waitFor(mom.store, (s) => s.items.find((i) => i.id === med.id)?.quantity === 2);
    mom.store.changeQuantity(med.id, -1);
    await waitFor(mom.store, (s) => s.items.find((i) => i.id === med.id)?.quantity === 1);
    expect(events).toEqual([1]);
    expect(mom.store.statuses(mom.store.item(med.id)!)).toEqual([{ kind: 'restock' }]);
    expect(mom.store.searchItems({ attentionOnly: true }).map((i) => i.name)).toEqual(['感冒藥']);
  });

  it('標籤、搜尋、排序', async () => {
    const cat = dad.store.tagsOfKind('category').find((t) => t.name === '洗漱用品')!;
    const brand = dad.store.addTag('Colgate', 'brand');
    const sub = dad.store.addTag('牙膏', 'tag');
    expect(dad.store.addTag('  Colgate ', 'brand')).toBe(brand);
    await waitFor(dad.store, (s) => s.tags.some((t) => t.id === sub) && s.tags.some((t) => t.id === brand));
    const living = dad.store.getState().rooms.find((r) => r.name === '客廳')!;
    dad.store.addItem({ name: '牙膏', categoryId: cat.id, brandId: brand, tagIds: [sub], placement: { roomId: living.id } });
    dad.store.addItem({ name: '衛生紙', expiryDate: new Date() });
    await waitFor(dad.store, (s) => s.items.length === 3);
    expect(() => dad.store.addItem({ name: 'x', categoryId: brand })).toThrow(/標籤/);
    expect(() => dad.store.addItem({ name: '   ' })).toThrow(/請輸入名稱/);

    expect(dad.store.searchItems({ text: 'colgate' }).map((i) => i.name)).toEqual(['牙膏']);
    expect(dad.store.searchItems({ text: '客廳' }).map((i) => i.name)).toEqual(['牙膏']);
    expect(dad.store.searchItems({ categoryId: 'uncategorized' }).map((i) => i.name).sort()).toEqual(['衛生紙', '護照'].sort());
    expect(dad.store.searchItems({ sort: 'urgent' })[0].name).toBe('衛生紙');
    expect(dad.store.roomsByRecent()[0].name).toBe('客廳');

    dad.store.deleteTag(brand);
    await waitFor(dad.store, (s) => s.items.find((i) => i.name === '牙膏')?.brandId === null);
  });

  it('照片：第一張是封面，私人物品的照片別人讀不到', async () => {
    const passport = dad.store.getState().items.find((i) => i.name === '護照')!;
    const fake = { data: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])), width: 10, height: 10, thumb: Bytes.fromUint8Array(new Uint8Array([9])) };
    const p1 = await dad.store.addPhoto(passport.id, fake);
    await waitFor(dad.store, (s) => s.items.find((i) => i.id === passport.id)?.photoIds.length === 1);
    const p2 = await dad.store.addPhoto(passport.id, fake);
    const s = await waitFor(dad.store, (s) => s.items.find((i) => i.id === passport.id)?.photoIds.length === 2);
    const it = s.items.find((i) => i.id === passport.id)!;
    expect(it.photoIds).toEqual([p1, p2]);
    expect(it.coverThumb?.toUint8Array()).toEqual(new Uint8Array([9]));
    expect((await dad.store.getPhotos(passport.id)).map((p) => p.id)).toEqual([p1, p2]);
    await dad.store.flush();
    expect(errors).toEqual([]);
    await expect(getDoc(doc(mom.db, 'families', code, 'items', passport.id, 'photos', p1))).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });

  it('大量物品的房間切換共用（分批寫入、規則讀取次數上限）', async () => {
    const room = dad.store.addRoom({ name: '儲藏室', shared: false });
    await waitFor(dad.store, (s) => s.rooms.some((r) => r.id === room));
    for (let i = 0; i < 120; i++) dad.store.addItem({ name: `物品${i}`, placement: { roomId: room } });
    await waitFor(dad.store, (s) => s.items.filter((i) => i.roomId === room).length === 120);
    await dad.store.flush();
    dad.store.updateRoom(room, { shared: true });
    await dad.store.flush();
    await waitFor(mom.store, (s) => s.items.filter((i) => i.roomId === room).length === 120, 15000);
    expect(errors).toEqual([]);
  });

  it('地圖：傢俱不重疊、牆和門、自訂傢俱樣板全家共用', async () => {
    const roomId = dad.store.addRoom({ name: '客廳', shared: true, gridW: 4, gridH: 3 });
    const cabId = dad.store.addCabinet({ roomId, name: '電視櫃', shelfCols: [2] });
    const cab = dad.store.cabinet(cabId)!;
    const bed = dad.store.addFurniture(roomId, 'bed'); // 2×3
    const f = dad.store.cabinet(bed)!;
    expect(f).toMatchObject({ kind: 'bed', name: '床', shelfCols: [], shelfNames: [] });
    expect(dad.store.canPlace(roomId, { x: f.x, y: f.y, w: f.w, h: f.h }, bed)).toBe(true);
    expect(dad.store.canPlace(roomId, { x: cab.x, y: cab.y, w: 1, h: 1 }, bed)).toBe(false);
    expect(() => dad.store.addFurniture(roomId, 'bed')).toThrow(/沒有空位/);

    // 旋轉：一次 90°，四個方向；轉不過去（超出地板）會被擋
    expect(f.rotation).toBe(0);
    expect(() => dad.store.rotateCabinet(bed, 1)).toThrow(/轉不過去/); // 床 2×3 轉成 3×2 會超出 4×3 的地板右邊
    dad.store.rotateCabinet(cabId, 1); // 電視櫃 2×1 → 1×2
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cabId && c.rotation === 90 && c.rotated));
    expect(footprint(dad.store.cabinet(cabId)!)).toMatchObject({ w: 1, h: 2 });
    dad.store.rotateCabinet(cabId, 1);
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cabId && c.rotation === 180 && !c.rotated));
    dad.store.rotateCabinet(cabId, -1);
    dad.store.rotateCabinet(cabId, -1);
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cabId && c.rotation === 0));
    expect([toRotation(-90), toRotation(360), toRotation(450)]).toEqual([270, 0, 90]);
    // 移一格：撞到床或超出地板會被擋
    expect(() => dad.store.nudgeCabinet(cabId, -1, 0)).toThrow(/移不過去/);
    expect(() => dad.store.nudgeCabinet(cabId, 1, 0)).toThrow(/移不過去/);
    dad.store.nudgeCabinet(cabId, 0, 1);
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cabId && c.y === 1));
    dad.store.nudgeCabinet(cabId, 0, -1);
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === cabId && c.y === 0));

    // 門就是另一種顏色的牆：畫在牆上時，那一段牆換成門
    dad.store.addWall(roomId, { x: 0, y: 0, horizontal: true, length: 4 });
    const door = dad.store.addDoor(roomId, { x: 1, y: 0, horizontal: true, length: 2 });
    const line = (s: HomeState) =>
      s.edges
        .filter((e) => e.roomId === roomId)
        .map((e) => `${e.kind}:${e.x}+${e.length}`)
        .sort()
        .join(' ');
    await waitFor(dad.store, (s) => line(s) === 'door:1+2 wall:0+1 wall:3+1');
    await waitFor(mom.store, (s) => line(s) === 'door:1+2 wall:0+1 wall:3+1');
    expect(dad.store.edgeAt(roomId, 'door', { x: 2, y: 0, horizontal: true })?.id).toBe(door);
    // 牆畫回門上，門被換回牆
    dad.store.addWall(roomId, { x: 2, y: 0, horizontal: true, length: 2 });
    await waitFor(dad.store, (s) => line(s) === 'door:1+1 wall:0+1 wall:2+2');
    expect(() => dad.store.addDoor(roomId, { x: 3, y: 0, horizontal: true, length: 2 })).toThrow(/超出地板/);
    expect(dad.store.minRoomSize(roomId).w).toBe(4);

    // 床打開「可以放東西」、取名字、層取名字 → 可以放物品，位置文字用自訂名稱
    dad.store.updateCabinet(bed, { name: '媽媽的床', shelfCols: [2], shelfNames: ['床底'] });
    await waitFor(dad.store, (s) => s.cabinets.some((c) => c.id === bed && c.shelfCols.length === 1));
    const sock = dad.store.addItem({ name: '襪子', placement: { cabinetId: bed, shelf: 0, slot: 1 } });
    const s1 = await waitFor(mom.store, (s) => s.items.some((i) => i.id === sock) && s.cabinets.some((c) => c.id === bed && c.name === '媽媽的床'));
    expect(mom.store.placementText(s1.items.find((i) => i.id === sock)!)).toBe('客廳 › 媽媽的床 › 床底 › 第 2 格');
    expect(mom.store.storageIn(roomId).map((c) => c.id).sort()).toEqual([bed, cabId].sort());
    // 關掉「可以放東西」：物品移到房間地上
    dad.store.updateCabinet(bed, { shelfCols: [] });
    await waitFor(mom.store, (s) => s.items.some((i) => i.id === sock && i.cabinetId == null && i.roomId === roomId));
    expect(dad.store.cabinet(bed)?.shelfNames).toEqual([]);
    dad.store.deleteItem(sock);

    // 自訂樣板記得外觀、大小和收納設定（含層名）
    const tpl = dad.store.addFurnitureTemplate({ name: '冰箱', kind: 'fridge', w: 1, h: 1, shelfCols: [1, 2], shelfNames: ['冷藏', ''] });
    await waitFor(mom.store, (s) => s.furnitureTemplates.some((t) => t.id === tpl) && s.edges.some((e) => e.roomId === roomId));
    expect(mom.store.getState().furnitureTemplates.find((t) => t.id === tpl)).toMatchObject({ kind: 'fridge', shelfCols: [1, 2], shelfNames: ['冷藏', null] });
    const fridge = mom.store.addFurniture(roomId, { templateId: tpl });
    mom.store.deleteFurnitureTemplate(tpl);
    await waitFor(dad.store, (s) => s.cabinets.some((x) => x.id === fridge && x.name === '冰箱' && x.kind === 'fridge' && x.shelfNames[0] === '冷藏') && !s.furnitureTemplates.length);
    dad.store.deleteRoom(roomId);
    await waitFor(mom.store, (s) => !s.cabinets.some((x) => x.roomId === roomId) && !s.edges.some((e) => e.roomId === roomId));
    expect(errors).toEqual([]);
  });

  it('待採購：同一個物品不重複、低於門檻通知、刪除物品後保留項目', async () => {
    const itemId = dad.store.addItem({ name: '洗衣精', quantity: 3, restockThreshold: 1 });
    const events: string[] = [];
    const off = dad.store.onRestockNeeded((e) => events.push(e.item.id));
    dad.store.changeQuantity(itemId, -1);
    expect(events).toEqual([]);
    dad.store.changeQuantity(itemId, -1);
    expect(events).toEqual([itemId]);
    off();
    await waitFor(dad.store, (s) => s.items.some((i) => i.id === itemId && i.quantity === 1));
    expect(dad.store.restockSuggestions().map((i) => i.id)).toContain(itemId);
    const a = dad.store.addShopping({ itemId });
    expect(dad.store.addShopping({ itemId })).toBe(a);
    expect(dad.store.restockSuggestions().map((i) => i.id)).not.toContain(itemId);
    const b = mom.store.addShopping({ name: '燈泡', note: '黃光' });
    await waitFor(dad.store, (s) => s.shopping.some((e) => e.id === b && e.note === '黃光'));
    dad.store.deleteItem(itemId);
    await waitFor(mom.store, (s) => s.shopping.some((e) => e.id === a && e.itemId === null && e.name === '洗衣精'));
    mom.store.deleteShopping(a);
    mom.store.deleteShopping(b);
    await waitFor(dad.store, (s) => s.shopping.length === 0);
    expect(errors).toEqual([]);
  });

  it('建立者移除成員後，對方自動離開家庭', async () => {
    const momUid = mom.store.getState().uid!;
    expect(() => mom.store.removeMember(dad.store.getState().uid!)).toThrow(/只有家庭建立者/);
    expect(() => dad.store.leaveFamily()).toThrow(/建立者不能離開/);
    dad.store.removeMember(momUid);
    await waitFor(mom.store, (s) => s.familyId === null);
    await waitFor(dad.store, (s) => s.members.length === 1);
    // 重新加入需要密碼；改密碼後舊密碼失效
    await dad.store.changePassword('newpw');
    await expect(mom.store.joinFamily({ code, password: 'pw1234', nickname: '媽媽' })).rejects.toMatchObject({
      code: 'wrong-code-or-password',
    });
    await mom.store.joinFamily({ code, password: 'newpw', nickname: '媽媽' });
    await waitFor(mom.store, (s) => s.loaded && s.members.length === 2);
    errors.length = 0; // 移除時對方會收到「已不在家庭」的通知，這是預期的
  });
});
