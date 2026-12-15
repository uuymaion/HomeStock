// 不碰 Firebase 的純計算：家庭代碼、密碼雜湊、物品狀態、位置文字。UI 可以直接拿來用。

import type { Box, Cabinet, Item, ItemStatus, Placement, Room, UsageUnit } from './types';

// ───────────────────────── 家庭代碼與密碼 ─────────────────────────

/** 不含 0/O、1/I 這類容易看錯的字 */
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function randomFamilyCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 是 32 的倍數，取餘數不會偏向某些字
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

/** 使用者輸入的代碼：去空白、轉大寫 */
export function normalizeFamilyCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function isValidFamilyCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_CHARS.includes(c));
}

/** 密碼雜湊：SHA-256("homestock|代碼|密碼")，十六進位小寫 */
export async function joinKey(code: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`homestock|${code}|${password}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ───────────────────────── 日期工具 ─────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** 兩個日期相差幾個「日曆天」（b − a），不受時區和夏令時間影響 */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / DAY_MS);
}

export function addUsageInterval(from: Date, every: number, unit: UsageUnit): Date {
  const d = new Date(from);
  if (unit === 'day') d.setDate(d.getDate() + every);
  else if (unit === 'week') d.setDate(d.getDate() + every * 7);
  else {
    // 加月份：1/31 + 1 個月 → 2/28（或 2/29），不會跑到 3 月
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + every);
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, lastDay));
  }
  return d;
}

// ───────────────────────── 物品狀態 ─────────────────────────

/** 下次該使用的日期；沒設使用週期回傳 null */
export function nextUseDate(item: Item): Date | null {
  if (!item.usageEvery || item.usageEvery <= 0 || !item.usageUnit) return null;
  const from = (item.lastUsedAt ?? item.createdAt)?.toDate() ?? new Date();
  return addUsageInterval(from, item.usageEvery, item.usageUnit);
}

/** 距離到期還有幾天（負數＝已過期）；沒設有效日期回傳 null */
export function daysUntilExpiry(item: Item, now = new Date()): number | null {
  if (!item.expiryDate) return null;
  return daysBetween(now, item.expiryDate.toDate());
}

export function needsRestock(item: Item): boolean {
  return item.quantity != null && item.restockThreshold != null && item.quantity <= item.restockThreshold;
}

/**
 * 物品目前需要處理的狀態（快過期、該使用、該補貨），可能同時有好幾個。
 * defaultNotifyDays：物品沒自己設提前天數時用的家庭預設值。
 */
export function itemStatuses(item: Item, defaultNotifyDays = 7, now = new Date()): ItemStatus[] {
  const result: ItemStatus[] = [];
  const days = daysUntilExpiry(item, now);
  if (days != null) {
    const notify = item.expiryNotifyDays ?? defaultNotifyDays;
    if (days < 0) result.push({ kind: 'expired', days: -days });
    else if (days <= notify) result.push({ kind: 'expiringSoon', days });
  }
  const next = nextUseDate(item);
  if (next && daysBetween(now, next) <= 0) result.push({ kind: 'useDue' });
  if (needsRestock(item)) result.push({ kind: 'restock' });
  return result;
}

export function statusText(s: ItemStatus): string {
  switch (s.kind) {
    case 'expired':
      return `已過期 ${s.days} 天`;
    case 'expiringSoon':
      return s.days === 0 ? '今天到期' : `剩 ${s.days} 天到期`;
    case 'useDue':
      return '該使用了';
    case 'restock':
      return '該補貨';
  }
}

/** 「最緊急」排序用：最近的到期日或該使用日；都沒有則排最後 */
export function urgencyTime(item: Item): number {
  const dates = [item.expiryDate?.toDate(), nextUseDate(item)].filter((d): d is Date => !!d);
  if (needsRestock(item)) dates.push(startOfDay(new Date()));
  return dates.length ? Math.min(...dates.map((d) => d.getTime())) : Number.POSITIVE_INFINITY;
}

export function usageText(item: Item): string | null {
  if (!item.usageEvery || !item.usageUnit) return null;
  const unit = { day: '天', week: '週', month: '個月' }[item.usageUnit];
  return `每 ${item.usageEvery} ${unit}`;
}

// ───────────────────────── 位置 ─────────────────────────

export const EMPTY_PLACEMENT: Placement = {
  roomId: null,
  cabinetId: null,
  shelf: null,
  slot: null,
  boxId: null,
};

export function placementOf(p: Partial<Placement> | undefined): Placement {
  return { ...EMPTY_PLACEMENT, ...p };
}

/** 櫃子的某一格是否存在 */
export function isValidSlot(cabinet: Cabinet, shelf: number | null, slot: number | null): boolean {
  if (shelf == null || slot == null) return false;
  const cols = cabinet.shelfCols[shelf];
  return Number.isInteger(shelf) && Number.isInteger(slot) && cols != null && slot >= 0 && slot < cols;
}

/** 櫃子格數變少時，把超出範圍的位置移到最接近的格子 */
export function clampSlot(shelfCols: number[], shelf: number, slot: number): { shelf: number; slot: number } {
  const s = Math.max(0, Math.min(shelf, shelfCols.length - 1));
  return { shelf: s, slot: Math.max(0, Math.min(slot, shelfCols[s] - 1)) };
}

/** 檢查可以放東西的傢俱的層格設定：至少 1 層、每層至少 1 格、都是整數 */
export function isValidShelfCols(shelfCols: number[]): boolean {
  return (
    shelfCols.length >= 1 &&
    shelfCols.length <= 50 &&
    shelfCols.every((n) => Number.isInteger(n) && n >= 1 && n <= 50)
  );
}

/** 這件傢俱能不能放東西（有層格設定） */
export function hasStorage(c: Pick<Cabinet, 'shelfCols'>): boolean {
  return Array.isArray(c.shelfCols) && c.shelfCols.length > 0;
}

/** 層的名稱：有自訂就用自訂的，沒有就是「第 N 層」 */
export function shelfLabel(c: Pick<Cabinet, 'shelfNames'>, shelf: number): string {
  return normalizeName(c.shelfNames?.[shelf] ?? '') || `第 ${shelf + 1} 層`;
}

/**
 * 某一格在位置文字裡的每一段。
 * 預設層名：「第 1 層第 2 格」（只有 1 格的層就是「第 1 層」）。
 * 自訂層名：「上層」、「第 2 格」兩段（只有 1 格的層就只有「上層」）。
 */
export function cellParts(c: Pick<Cabinet, 'shelfCols' | 'shelfNames'>, shelf: number, slot: number): string[] {
  const cols = c.shelfCols[shelf] ?? 1;
  const custom = normalizeName(c.shelfNames?.[shelf] ?? '');
  if (custom) return cols > 1 ? [custom, `第 ${slot + 1} 格`] : [custom];
  return [cols > 1 ? `第 ${shelf + 1} 層第 ${slot + 1} 格` : `第 ${shelf + 1} 層`];
}

export function cellName(c: Pick<Cabinet, 'shelfCols' | 'shelfNames'>, shelf: number, slot: number): string {
  return cellParts(c, shelf, slot).join(' › ');
}

export interface LocationLookup {
  room(id: string | null): Room | undefined;
  cabinet(id: string | null): Cabinet | undefined;
  box(id: string | null): Box | undefined;
}

/** 位置的每一段文字，例如 ["臥室", "衣櫃", "上層", "第 1 格", "盒子：襪子"] */
export function placementParts(p: Placement, look: LocationLookup): string[] {
  const box = look.box(p.boxId);
  if (box) {
    return [
      ...placementParts({ ...EMPTY_PLACEMENT, roomId: box.roomId, cabinetId: box.cabinetId, shelf: box.shelf, slot: box.slot }, look),
      `盒子：${box.name}`,
    ];
  }
  const cabinet = look.cabinet(p.cabinetId);
  // 只給櫃子（例如位置選擇器回傳的 cabinetId + 層格）時，房間從櫃子推得
  const room = look.room(p.roomId ?? cabinet?.roomId ?? null);
  if (!room) return [];
  const parts = [room.name];
  if (cabinet) {
    parts.push(cabinet.name);
    if (p.shelf != null && p.slot != null) parts.push(...cellParts(cabinet, p.shelf, p.slot));
  }
  return parts;
}

/** 例如「浴室 › 鏡櫃 › 第 2 層 › 盒子：棉花棒」；未指定位置回傳 null */
export function placementText(p: Placement, look: LocationLookup): string | null {
  const parts = placementParts(p, look);
  return parts.length ? parts.join(' › ') : null;
}

// ───────────────────────── 搜尋 ─────────────────────────

export function normalizeName(s: string): string {
  return s.normalize('NFKC').trim().replace(/\s+/g, ' ');
}

/** 不分大小寫、全半形的包含比對 */
export function matchesText(haystack: string, needle: string): boolean {
  return normalizeName(haystack).toLowerCase().includes(normalizeName(needle).toLowerCase());
}
