// 示範家庭的假資料：第一次在示範模式開啟時寫進假資料庫。
// 加入方式：歡迎畫面按「進入示範家庭」，或手動輸入代碼 DEMO_CODE、密碼 DEMO_PASSWORD。

import { Bytes, Timestamp } from 'firebase/firestore';
import { joinKey } from '../logic';
import type { FakeDb } from './fakeDb';

export const DEMO_CODE = 'HSTK26';
export const DEMO_PASSWORD = '1234';
const MOM = 'demo-mom';

type Data = Record<string, unknown>;

export async function seedDemoFamily(db: FakeDb): Promise<void> {
  const fam = `families/${DEMO_CODE}`;
  if (db.docs.has(fam)) return;

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const ts = (offsetDays: number) => Timestamp.fromMillis(now + offsetDays * day);
  const midnight = (offsetDays: number) => {
    const d = new Date(now + offsetDays * day);
    return Timestamp.fromDate(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
  };
  const put = (path: string, data: Data) => db.docs.set(`${fam}/${path}`, data);
  const shared = { shared: true, ownerUid: MOM };
  const stamp = (offsetDays: number) => ({ createdAt: ts(offsetDays), updatedAt: ts(offsetDays) });

  const key = await joinKey(DEMO_CODE, DEMO_PASSWORD);
  db.docs.set(fam, {
    name: '示範之家',
    ownerUid: MOM,
    settings: { notifyTime: '09:00', defaultExpiryNotifyDays: 7 },
    createdAt: ts(-60),
  });
  put(`keys/${key}`, { createdAt: ts(-60) });
  put(`members/${MOM}`, { nickname: '媽媽', joinKey: key, joinedAt: ts(-60) });

  // 標籤
  const tags: [string, string, string][] = [
    ['c-wash', 'category', '洗漱用品'],
    ['c-hyg', 'category', '衛生用品'],
    ['c-elec', 'category', '電子用品'],
    ['c-food', 'category', '食品'],
    ['c-clean', 'category', '清潔用品'],
    ['t-tissue', 'tag', '衛生紙'],
    ['t-cloth', 'tag', '抹布'],
    ['t-battery', 'tag', '電池'],
    ['t-spare', 'tag', '備品'],
    ['t-med', 'tag', '常備藥'],
    ['b-kleenex', 'brand', '舒潔'],
    ['b-darlie', 'brand', '好來'],
    ['b-panasonic', 'brand', '國際牌'],
    ['b-3m', 'brand', '3M'],
  ];
  tags.forEach(([id, kind, name], i) => put(`tags/${id}`, { name, kind, createdAt: ts(-60 + i * 0.01) }));

  // 自訂傢俱樣板
  put('furnitureTemplates/fridge', { name: '冰箱', icon: 'fridge', w: 1, h: 1, createdAt: ts(-50) });
  put('furnitureTemplates/sofa', { name: '沙發', icon: 'sofa', w: 3, h: 1, createdAt: ts(-50) });
  put('furnitureTemplates/washer', { name: '洗衣機', icon: 'washer', w: 1, h: 1, createdAt: ts(-50) });

  // 房間
  const room = (id: string, name: string, w: number, h: number, vis = shared, at = -55) =>
    put(`rooms/${id}`, { name, gridW: w, gridH: h, ...vis, ...stamp(at) });
  room('bath', '浴室', 6, 5);
  room('kitchen', '廚房', 8, 6, shared, -54);
  room('living', '客廳', 10, 8, shared, -53);
  room('storage', '儲藏室', 5, 4, shared, -52);
  room('mom', '媽媽的房間', 8, 6, { shared: false, ownerUid: MOM }, -51);

  // 櫃子：shelfCols 每層格數
  const cab = (id: string, roomId: string, name: string, shelfCols: number[], x: number, y: number, w: number, h: number, rotated = false) =>
    put(`cabinets/${id}`, { roomId, name, shelfCols, x, y, w, h, rotated, ...shared, ...stamp(-50) });
  cab('mirror', 'bath', '鏡櫃', [3, 2, 2], 0, 0, 2, 1);
  cab('sink', 'bath', '洗手台下', [2], 3, 0, 2, 1);
  cab('pantry', 'kitchen', '櫥櫃', [3, 3, 2], 0, 0, 3, 1);
  cab('tv', 'living', '電視櫃', [2, 2], 3, 0, 3, 1);
  cab('shelf', 'storage', '層架', [2, 2, 2, 2], 0, 0, 1, 3, false);

  // 傢俱
  const fur = (id: string, roomId: string, kind: string, x: number, y: number, w: number, h: number, extra: Data = {}) =>
    put(`furniture/${id}`, { roomId, kind, name: null, icon: null, x, y, w, h, rotated: false, ...shared, ...stamp(-49), ...extra });
  fur('f-fridge', 'kitchen', 'custom', 6, 0, 1, 1, { name: '冰箱', icon: 'fridge' });
  fur('f-ktable', 'kitchen', 'table', 3, 3, 2, 1);
  fur('f-chair1', 'kitchen', 'chair', 3, 4, 1, 1);
  fur('f-chair2', 'kitchen', 'chair', 4, 4, 1, 1);
  fur('f-sofa', 'living', 'custom', 3, 6, 3, 1, { name: '沙發', icon: 'sofa' });
  fur('f-ltable', 'living', 'table', 3, 4, 2, 1);
  fur('f-washer', 'bath', 'custom', 5, 3, 1, 1, { name: '洗衣機', icon: 'washer' });

  // 牆和門（浴室圍出 L 形，其他房間只有門）
  const edge = (id: string, roomId: string, kind: string, x: number, y: number, horizontal: boolean, length: number) =>
    put(`edges/${id}`, { roomId, kind, x, y, horizontal, length, ...shared, createdAt: ts(-48) });
  edge('w1', 'bath', 'wall', 0, 0, true, 6);
  edge('w2', 'bath', 'wall', 0, 0, false, 5);
  edge('w3', 'bath', 'wall', 6, 0, false, 3);
  edge('w4', 'bath', 'wall', 4, 3, true, 2);
  edge('w5', 'bath', 'wall', 4, 3, false, 2);
  edge('w6', 'bath', 'wall', 0, 5, true, 1);
  edge('w7', 'bath', 'wall', 2, 5, true, 2);
  edge('d1', 'bath', 'door', 1, 5, true, 1);
  edge('d2', 'kitchen', 'door', 0, 4, false, 1);
  edge('d3', 'living', 'door', 9, 8, true, 1);

  // 盒子
  put('boxes/medbox', { name: '藥盒', roomId: 'bath', cabinetId: 'mirror', shelf: 1, slot: 0, ...shared, ...stamp(-45) });
  put('boxes/battbox', { name: '電池盒', roomId: 'storage', cabinetId: null, shelf: null, slot: null, ...shared, ...stamp(-45) });

  // 物品
  const base = {
    categoryId: null,
    tagIds: [],
    brandId: null,
    roomId: null,
    cabinetId: null,
    shelf: null,
    slot: null,
    boxId: null,
    expiryDate: null,
    expiryNotifyDays: null,
    usageEvery: null,
    usageUnit: null,
    lastUsedAt: null,
    quantity: null,
    restockThreshold: null,
    photoIds: [],
    coverThumb: null,
    createdBy: MOM,
    ...shared,
  };
  const item = (id: string, at: number, data: Data) => put(`items/${id}`, { ...base, ...stamp(at), ...data });
  const inCab = (cabinetId: string, roomId: string, shelf: number, slot: number) => ({ roomId, cabinetId, shelf, slot });

  item('toothpaste', -40, { name: '牙膏', categoryId: 'c-wash', tagIds: ['t-spare'], brandId: 'b-darlie', ...inCab('mirror', 'bath', 0, 1), quantity: 3, restockThreshold: 1 });
  item('toothbrush', -39, { name: '電動牙刷刷頭', categoryId: 'c-wash', brandId: 'b-panasonic', ...inCab('mirror', 'bath', 0, 2), usageEvery: 3, usageUnit: 'month', lastUsedAt: ts(-95), quantity: 2 });
  item('tissue', -38, { name: '抽取式衛生紙', categoryId: 'c-hyg', tagIds: ['t-tissue'], brandId: 'b-kleenex', ...inCab('sink', 'bath', 0, 0), quantity: 1, restockThreshold: 2 });
  item('cold', -37, { name: '感冒藥', categoryId: null, tagIds: ['t-med'], roomId: 'bath', boxId: 'medbox', expiryDate: midnight(4), expiryNotifyDays: 14, quantity: 1 });
  item('bandage', -36, { name: 'OK 繃', tagIds: ['t-med'], brandId: 'b-3m', roomId: 'bath', boxId: 'medbox', expiryDate: midnight(-3) });
  item('aa', -35, { name: '三號電池', categoryId: 'c-elec', tagIds: ['t-battery'], brandId: 'b-panasonic', roomId: 'storage', boxId: 'battbox', quantity: 8, restockThreshold: 4 });
  item('aaa', -34, { name: '四號電池', categoryId: 'c-elec', tagIds: ['t-battery'], brandId: 'b-panasonic', roomId: 'storage', boxId: 'battbox', quantity: 2, restockThreshold: 4 });
  item('filter', -33, { name: '淨水器濾心', categoryId: 'c-clean', ...inCab('pantry', 'kitchen', 2, 0), usageEvery: 6, usageUnit: 'month', lastUsedAt: ts(-170), quantity: 1 });
  item('soy', -30, { name: '醬油', categoryId: 'c-food', ...inCab('pantry', 'kitchen', 0, 0), expiryDate: midnight(120) });
  item('noodle', -28, { name: '泡麵', categoryId: 'c-food', tagIds: ['t-spare'], ...inCab('pantry', 'kitchen', 1, 2), expiryDate: midnight(25), quantity: 6, restockThreshold: 2 });
  item('cloth', -20, { name: '超細纖維抹布', categoryId: 'c-clean', tagIds: ['t-cloth'], brandId: 'b-3m', ...inCab('shelf', 'storage', 1, 0), usageEvery: 2, usageUnit: 'week', lastUsedAt: ts(-5), quantity: 5 });
  item('remote', -15, { name: '冷氣遙控器電池', categoryId: 'c-elec', tagIds: ['t-battery'], ...inCab('tv', 'living', 0, 1) });
  item('hdmi', -10, { name: 'HDMI 線', categoryId: 'c-elec', ...inCab('tv', 'living', 1, 0) });
  item('umbrella', -5, { name: '折疊傘', roomId: 'living' });
  item('jewel', -4, { name: '首飾盒', roomId: 'mom', shared: false, ownerUid: MOM });

  // 照片：畫幾張簡單的示意圖
  await addPhoto(db, fam, 'toothpaste', '#3d6b8c', '牙膏');
  await addPhoto(db, fam, 'aa', '#8c6a3d', 'AA');
  await addPhoto(db, fam, 'soy', '#5a3d2b', '醬油');

  // 待採購
  put('shopping/s1', { name: '抽取式衛生紙', itemId: 'tissue', note: '買大包裝', ...shared, createdBy: MOM, createdAt: ts(-1) });
  put('shopping/s2', { name: '洗碗精', itemId: null, note: null, ...shared, createdBy: MOM, createdAt: ts(-0.5) });

  db.commit([]); // 通知畫面並存起來
}

async function addPhoto(db: FakeDb, fam: string, itemId: string, color: string, label: string) {
  if (typeof document === 'undefined') return;
  const draw = async (size: number) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.fillRect(0, 0, size, size);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.font = `600 ${Math.round(size / 4)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, size / 2, size / 2);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.8));
    return Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer()));
  };
  const photoId = `p-${itemId}`;
  db.docs.set(`${fam}/items/${itemId}/photos/${photoId}`, {
    data: await draw(640),
    width: 640,
    height: 640,
    shared: true,
    ownerUid: MOM,
    createdAt: Timestamp.now(),
  });
  const path = `${fam}/items/${itemId}`;
  db.docs.set(path, { ...db.docs.get(path), photoIds: [photoId], coverThumb: await draw(160) });
}
