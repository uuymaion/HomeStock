// HomeStock 資料結構。全部存在 Firestore 的 families/{familyId}/... 底下。
//
// 誰看得到：每份房間、櫃子、盒子、物品（以及物品照片）都帶 shared 和 ownerUid。
//   shared == true  → 全家看得到
//   shared == false → 只有 ownerUid 本人看得到（私人房間和裡面的東西）
// 櫃子、盒子、物品的 shared / ownerUid 一律跟著所在房間，由 HomeStore 自動維護。

import type { Bytes, Timestamp } from 'firebase/firestore';

/** 讀進來的文件都會補上 id（Firestore 文件 ID） */
export interface WithId {
  id: string;
}

// ───────────────────────── 家庭 ─────────────────────────

/** families/{familyId}；familyId 就是 6 碼家庭代碼 */
export interface Family extends WithId {
  name: string;
  ownerUid: string; // 建立者
  settings: FamilySettings;
  createdAt: Timestamp;
}

export interface FamilySettings {
  /** 每天的通知時間，"HH:mm"（之後 Discord 提醒會用到） */
  notifyTime: string;
  /** 新物品預設在到期前幾天提醒 */
  defaultExpiryNotifyDays: number;
}

/** families/{familyId}/members/{uid} */
export interface Member extends WithId {
  nickname: string;
  /** 加入時用的密碼雜湊；規則用它驗證密碼是否正確 */
  joinKey: string;
  joinedAt: Timestamp;
}

// ───────────────────────── 標籤 ─────────────────────────

/** category＝大分類（每個物品最多一個），tag＝小標籤（多選），brand＝品牌（一個） */
export type TagKind = 'category' | 'tag' | 'brand';

/** families/{familyId}/tags/{id}，全家共用 */
export interface Tag extends WithId {
  name: string;
  kind: TagKind;
  createdAt: Timestamp;
}

// ───────────────────────── 位置 ─────────────────────────

interface Visibility {
  shared: boolean;
  ownerUid: string;
}

interface Stamped {
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** families/{familyId}/rooms/{id} */
export interface Room extends WithId, Visibility, Stamped {
  name: string;
  /** 網格地板大小（地圖用） */
  gridW: number;
  gridH: number;
}

/** families/{familyId}/cabinets/{id} */
export interface Cabinet extends WithId, Visibility, Stamped {
  roomId: string;
  name: string;
  /**
   * 每一層有幾格，陣列長度就是層數。
   * 例如 [3, 2, 2]：第 1 層 3 格、第 2、3 層各 2 格。
   * 層和格都從 0 開始編號（顯示時再 +1）。
   */
  shelfCols: number[];
  // 以下是在網格地板上的位置和大小（地圖用）
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

/** families/{familyId}/boxes/{id}：放在櫃子某一格，或直接放在房間 */
export interface Box extends WithId, Visibility, Stamped {
  name: string;
  roomId: string;
  /** 三個都是 null → 直接放在房間地上 */
  cabinetId: string | null;
  shelf: number | null;
  slot: number | null;
}

/**
 * 物品或盒子放在哪裡。
 * - 全部 null：未指定位置
 * - 只有 roomId：直接放在房間
 * - roomId + cabinetId + shelf + slot：櫃子的某一格
 * - boxId：放在盒子裡（roomId 由盒子決定，其他欄位為 null）
 */
export interface Placement {
  roomId: string | null;
  cabinetId: string | null;
  shelf: number | null;
  slot: number | null;
  boxId: string | null;
}

// ───────────────────────── 物品 ─────────────────────────

export type UsageUnit = 'day' | 'week' | 'month';

/** families/{familyId}/items/{id} */
export interface Item extends WithId, Visibility, Stamped, Placement {
  /** 唯一必填 */
  name: string;
  /** 大分類（Tag.kind == 'category'），null＝未分類 */
  categoryId: string | null;
  /** 小標籤（Tag.kind == 'tag'） */
  tagIds: string[];
  /** 品牌（Tag.kind == 'brand'） */
  brandId: string | null;

  /** 有效日期（當天 00:00，裝置時區） */
  expiryDate: Timestamp | null;
  /** 到期前幾天提醒；null＝用家庭預設值 */
  expiryNotifyDays: number | null;

  /** 使用週期：每 usageEvery 個 usageUnit 使用或更換一次；usageEvery 為 null＝沒設定 */
  usageEvery: number | null;
  usageUnit: UsageUnit | null;
  /** 上次按「已使用」的時間；null＝從 createdAt 開始算 */
  lastUsedAt: Timestamp | null;

  quantity: number | null;
  /** 數量 <= 這個值時提醒補貨 */
  restockThreshold: number | null;

  /** 照片 ID，依順序排列，第一張是封面（最多 5 張） */
  photoIds: string[];
  /** 封面縮圖（約 200px JPEG），列表直接顯示，不用另外讀照片 */
  coverThumb: Bytes | null;

  createdBy: string;
}

/** families/{familyId}/items/{itemId}/photos/{photoId}：一張壓縮過的 JPEG */
export interface ItemPhoto extends WithId, Visibility {
  data: Bytes;
  width: number;
  height: number;
  createdAt: Timestamp;
}

/** 新增或編輯物品時傳入的欄位（只有 name 必填） */
export interface ItemInput {
  name: string;
  categoryId?: string | null;
  tagIds?: string[];
  brandId?: string | null;
  placement?: Partial<Placement>;
  /** Date 或 null；會存成當天 00:00 */
  expiryDate?: Date | null;
  expiryNotifyDays?: number | null;
  usageEvery?: number | null;
  usageUnit?: UsageUnit | null;
  quantity?: number | null;
  restockThreshold?: number | null;
}

// ───────────────────────── 狀態 ─────────────────────────

export type ItemStatus =
  | { kind: 'expired'; days: number } // 已過期幾天（>= 1）
  | { kind: 'expiringSoon'; days: number } // 還剩幾天到期（0＝今天到期）
  | { kind: 'useDue' } // 該使用了
  | { kind: 'restock' }; // 該補貨

// ───────────────────────── 地圖 ─────────────────────────

/** 內建傢俱；custom＝從自訂傢俱樣板放上去的 */
export type FurnitureKind = 'table' | 'bed' | 'chair' | 'custom';

/** families/{familyId}/furniture/{id}：地圖上的傢俱（只當擺設，不能放東西） */
export interface Furniture extends WithId, Visibility, Stamped {
  roomId: string;
  kind: FurnitureKind;
  /** 自訂傢俱的名稱和圖示（從樣板複製過來，刪掉樣板也不受影響） */
  name: string | null;
  icon: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 旋轉 90°：佔的格子寬高對調 */
  rotated: boolean;
}

/** families/{familyId}/furnitureTemplates/{id}：自訂傢俱樣板，全家共用 */
export interface FurnitureTemplate extends WithId {
  name: string;
  icon: string;
  w: number;
  h: number;
  createdAt: Timestamp;
}

/**
 * families/{familyId}/edges/{id}：牆或門，畫在格線上、不佔格子。
 * 從格線交叉點 (x, y) 開始，往右（horizontal）或往下延伸 length 格。
 */
export interface Edge extends WithId, Visibility {
  roomId: string;
  kind: 'wall' | 'door';
  x: number;
  y: number;
  horizontal: boolean;
  length: number;
  createdAt: Timestamp;
}

// ───────────────────────── 待採購 ─────────────────────────

/** families/{familyId}/shopping/{id} */
export interface ShoppingEntry extends WithId, Visibility {
  name: string;
  /** 對應家裡已有的物品；null＝家裡原本沒有的新東西 */
  itemId: string | null;
  note: string | null;
  createdBy: string;
  createdAt: Timestamp;
}
