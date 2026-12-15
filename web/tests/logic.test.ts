import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  addUsageInterval,
  cellName,
  clampSlot,
  CODE_CHARS,
  daysBetween,
  hasStorage,
  isValidFamilyCode,
  isValidShelfCols,
  isValidSlot,
  itemStatuses,
  joinKey,
  matchesText,
  nextUseDate,
  normalizeFamilyCode,
  placementParts,
  placementText,
  randomFamilyCode,
  shelfLabel,
  statusText,
  urgencyTime,
  usageText,
} from '../src/logic';
import type { Box, Cabinet, Item, Room } from '../src/types';

const ts = (d: Date) => Timestamp.fromDate(d);

function item(patch: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    name: '牙刷',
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
    shared: true,
    ownerUid: 'u1',
    createdBy: 'u1',
    createdAt: ts(new Date(2026, 0, 1)),
    updatedAt: ts(new Date(2026, 0, 1)),
    ...patch,
  };
}

describe('家庭代碼與密碼', () => {
  it('產生 6 碼、只用不易混淆的字', () => {
    for (let i = 0; i < 200; i++) {
      const code = randomFamilyCode();
      expect(code).toHaveLength(6);
      expect(isValidFamilyCode(code)).toBe(true);
      expect([...code].every((c) => CODE_CHARS.includes(c))).toBe(true);
    }
  });

  it('輸入的代碼會去空白、轉大寫', () => {
    expect(normalizeFamilyCode(' ab c2 3d ')).toBe('ABC23D');
    expect(isValidFamilyCode('ABC10O')).toBe(false);
  });

  it('joinKey 是 SHA-256("homestock|代碼|密碼")', async () => {
    const expected = createHash('sha256').update('homestock|ABCDEF|1234').digest('hex');
    expect(await joinKey('ABCDEF', '1234')).toBe(expected);
    const a = await joinKey('ABCDEF', '1234');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await joinKey('ABCDEF', '1235')).not.toBe(a);
    expect(await joinKey('ABCDEG', '1234')).not.toBe(a);
  });
});

describe('日期', () => {
  it('日曆天差距', () => {
    expect(daysBetween(new Date(2026, 0, 1, 23, 0), new Date(2026, 0, 2, 1, 0))).toBe(1);
    expect(daysBetween(new Date(2026, 0, 5), new Date(2026, 0, 1))).toBe(-4);
  });

  it('使用週期：天、週、月（月底不會跑到下個月）', () => {
    expect(addUsageInterval(new Date(2026, 0, 1), 3, 'day')).toEqual(new Date(2026, 0, 4));
    expect(addUsageInterval(new Date(2026, 0, 1), 2, 'week')).toEqual(new Date(2026, 0, 15));
    expect(addUsageInterval(new Date(2026, 0, 31), 1, 'month')).toEqual(new Date(2026, 1, 28));
    expect(addUsageInterval(new Date(2026, 10, 15), 3, 'month')).toEqual(new Date(2027, 1, 15));
  });
});

describe('物品狀態', () => {
  const now = new Date(2026, 5, 10, 12);

  it('沒設定任何東西就沒有狀態', () => {
    expect(itemStatuses(item(), 7, now)).toEqual([]);
  });

  it('快過期、今天到期、已過期', () => {
    const soon = item({ expiryDate: ts(new Date(2026, 5, 15)) });
    expect(itemStatuses(soon, 7, now)).toEqual([{ kind: 'expiringSoon', days: 5 }]);
    expect(itemStatuses(soon, 3, now)).toEqual([]);
    // 物品自己的提前天數優先於家庭預設
    expect(itemStatuses({ ...soon, expiryNotifyDays: 10 }, 3, now)).toEqual([{ kind: 'expiringSoon', days: 5 }]);
    const today = item({ expiryDate: ts(new Date(2026, 5, 10)) });
    expect(statusText(itemStatuses(today, 7, now)[0])).toBe('今天到期');
    const expired = item({ expiryDate: ts(new Date(2026, 5, 7)) });
    expect(itemStatuses(expired, 7, now)).toEqual([{ kind: 'expired', days: 3 }]);
  });

  it('該使用了：從上次使用（或建立）開始算', () => {
    const it1 = item({ usageEvery: 1, usageUnit: 'month', lastUsedAt: ts(new Date(2026, 4, 10)) });
    expect(nextUseDate(it1)).toEqual(new Date(2026, 5, 10));
    expect(itemStatuses(it1, 7, now)).toEqual([{ kind: 'useDue' }]);
    const it2 = item({ usageEvery: 2, usageUnit: 'week', lastUsedAt: ts(new Date(2026, 5, 1)) });
    expect(itemStatuses(it2, 7, now)).toEqual([]);
    expect(usageText(it2)).toBe('每 2 週');
  });

  it('該補貨：數量 <= 門檻', () => {
    expect(itemStatuses(item({ quantity: 2, restockThreshold: 2 }), 7, now)).toEqual([{ kind: 'restock' }]);
    expect(itemStatuses(item({ quantity: 3, restockThreshold: 2 }), 7, now)).toEqual([]);
    expect(itemStatuses(item({ quantity: 0 }), 7, now)).toEqual([]);
  });

  it('最緊急排序：沒日期的排最後', () => {
    const a = item({ expiryDate: ts(new Date(2026, 5, 20)) });
    const b = item({ expiryDate: ts(new Date(2026, 5, 12)) });
    expect(urgencyTime(b)).toBeLessThan(urgencyTime(a));
    expect(urgencyTime(item())).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('位置', () => {
  const room = { id: 'r1', name: '浴室' } as Room;
  const cabinet = { id: 'c1', roomId: 'r1', name: '鏡櫃', shelfCols: [3, 2, 1] } as Cabinet;
  const box = { id: 'b1', name: '棉花棒', roomId: 'r1', cabinetId: 'c1', shelf: 1, slot: 0 } as Box;
  const look = {
    room: (id: string | null) => (id === 'r1' ? room : undefined),
    cabinet: (id: string | null) => (id === 'c1' ? cabinet : undefined),
    box: (id: string | null) => (id === 'b1' ? box : undefined),
  };
  const empty = { roomId: null, cabinetId: null, shelf: null, slot: null, boxId: null };

  it('每層格數不同', () => {
    expect(isValidSlot(cabinet, 0, 2)).toBe(true);
    expect(isValidSlot(cabinet, 1, 2)).toBe(false);
    expect(isValidSlot(cabinet, 2, 0)).toBe(true);
    expect(isValidSlot(cabinet, 3, 0)).toBe(false);
    expect(isValidSlot(cabinet, null, 0)).toBe(false);
    expect(isValidShelfCols([3, 2, 2])).toBe(true);
    expect(isValidShelfCols([])).toBe(false);
    expect(isValidShelfCols([2, 0])).toBe(false);
    expect(isValidShelfCols([1.5])).toBe(false);
  });

  it('格子變少時移到最接近的格子', () => {
    expect(clampSlot([2, 1], 2, 3)).toEqual({ shelf: 1, slot: 0 });
    expect(clampSlot([3, 2], 0, 2)).toEqual({ shelf: 0, slot: 2 });
  });

  it('位置文字', () => {
    expect(placementText(empty, look)).toBeNull();
    expect(placementText({ ...empty, roomId: 'r1' }, look)).toBe('浴室');
    expect(placementText({ ...empty, roomId: 'r1', cabinetId: 'c1', shelf: 0, slot: 1 }, look)).toBe('浴室 › 鏡櫃 › 第 1 層第 2 格');
    expect(placementText({ ...empty, roomId: 'r1', cabinetId: 'c1', shelf: 2, slot: 0 }, look)).toBe('浴室 › 鏡櫃 › 第 3 層');
    expect(placementText({ ...empty, boxId: 'b1' }, look)).toBe('浴室 › 鏡櫃 › 第 2 層第 1 格 › 盒子：棉花棒');
  });

  it('自訂層名：「上層 › 第 1 格」；只有 1 格的層只顯示層名；空白回到預設', () => {
    const named = { ...cabinet, shelfNames: ['上層', '  ', '抽屜'] } as Cabinet;
    expect(cellName(named, 0, 0)).toBe('上層 › 第 1 格');
    expect(cellName(named, 1, 1)).toBe('第 2 層第 2 格');
    expect(cellName(named, 2, 0)).toBe('抽屜');
    expect(shelfLabel(named, 1)).toBe('第 2 層');
    expect(shelfLabel(cabinet, 0)).toBe('第 1 層');
    const look2 = { ...look, cabinet: (id: string | null) => (id === 'c1' ? named : undefined) };
    expect(placementParts({ ...empty, cabinetId: 'c1', shelf: 0, slot: 1 }, look2)).toEqual(['浴室', '鏡櫃', '上層', '第 2 格']);
    expect(hasStorage(cabinet)).toBe(true);
    expect(hasStorage({ shelfCols: [] })).toBe(false);
  });

  it('搜尋不分大小寫、全半形', () => {
    expect(matchesText('Colgate 牙膏', 'colgate')).toBe(true);
    expect(matchesText('ＡＢＣ', 'abc')).toBe(true);
    expect(matchesText('牙膏', '牙刷')).toBe(false);
  });
});
