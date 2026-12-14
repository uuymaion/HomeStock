# HomeStock 網頁版（PWA）— 底層

這個資料夾是 HomeStock 網頁版的**底層**：資料結構、Firebase 讀寫、家庭功能、PWA 骨架與離線快取。
**還沒有 UI 畫面**；`index.html` 目前只顯示連線狀態。設計好的畫面只要呼叫 `src/index.ts` 匯出的 API 就能讀寫資料。

- 語言／工具：TypeScript、Vite、Firebase JS SDK 12、vite-plugin-pwa
- 不綁 UI 框架：React、Vue、Svelte 或原生 JS 都能接
- 和 iOS 版（`../HomeStock/`）是不同的資料結構，兩者不共用資料

## 目錄

| 檔案 | 內容 |
|---|---|
| `src/index.ts` | **UI 端唯一要 import 的地方**，匯出下面全部 |
| `src/store.ts` | `HomeStore`：所有資料的讀寫、家庭、同步、搜尋 |
| `src/types.ts` | 資料型別（物品、房間、櫃子、盒子、標籤、家庭、成員） |
| `src/logic.ts` | 純計算：物品狀態、位置文字、家庭代碼、日期 |
| `src/photos.ts` | 照片壓縮、轉成 `<img>` 網址 |
| `src/pwa.ts` | Service worker 註冊、離線狀態 |
| `src/firebase.ts` | Firebase 初始化（離線快取、模擬器） |
| `src/main.ts` | 暫時的入口，UI 做好後替換 |
| `firestore.rules` | 資料庫安全規則 |
| `tests/` | 測試（純邏輯、規則、完整流程） |

## 開發

```bash
cd web
npm install
npm run dev          # 開發伺服器（需要先設定 .env.local，或用下面的模擬器）
npm test             # 純邏輯測試
npm run test:rules   # 在 Firebase 模擬器上測安全規則和完整流程（需要 Java 21+）
npm run build        # 產生 dist/（正式版，含 service worker）
```

不想碰正式資料時，用本機模擬器：

```bash
npm run emulators                       # 一個終端機
VITE_USE_EMULATOR=true npm run dev      # 另一個終端機
```

開發模式下，瀏覽器主控台可以用 `window.homestock` 直接呼叫所有 API 測試。

## 連接 Firebase（之後做）

1. [Firebase 主控台](https://console.firebase.google.com) → 專案設定 → 你的應用程式 → 新增 **Web** 應用程式，複製 `firebaseConfig`
2. 把 `.env.example` 複製成 `.env.local`，填入 `firebaseConfig` 的值
3. **Authentication** → 登入方式 → 啟用「匿名」
4. **Firestore Database** → 建立資料庫（台灣建議 `asia-east1`，正式版模式）
5. Firestore → **規則**：貼上 `firestore.rules` 的內容並發布
6. 部署：iPhone 加到主畫面需要 HTTPS 網址，可以用 Firebase Hosting（免費）：`npx firebase deploy --only hosting,firestore:rules`

照片存在 Firestore 裡（壓縮過），**不需要 Storage，免費的 Spark 方案就夠**。

## 資料結構

全部在 `families/{家庭代碼}/` 底下：

| 路徑 | 內容 |
|---|---|
| `families/{code}` | 家庭名稱、建立者、設定（通知時間、預設提醒天數） |
| `…/keys/{joinKey}` | 密碼雜湊，只有建立者能讀；加入家庭時規則用它驗證密碼 |
| `…/members/{uid}` | 暱稱、加入時間 |
| `…/tags/{id}` | 標籤：`kind` 為 `category`（大分類）、`tag`（小標籤）、`brand`（品牌） |
| `…/rooms/{id}` | 房間：名稱、共用或私人、地板大小 |
| `…/cabinets/{id}` | 櫃子：所在房間、`shelfCols`（每層格數，例如 `[3,2,2]`）、地圖位置 |
| `…/boxes/{id}` | 盒子：在房間地上，或櫃子的某一層某一格 |
| `…/items/{id}` | 物品：見 `src/types.ts` 的 `Item` |
| `…/items/{id}/photos/{id}` | 物品照片（壓縮過的 JPEG，最多 5 張） |

**私人房間**：房間、櫃子、盒子、物品、照片都有 `shared` 和 `ownerUid`。`shared == false` 的資料只有 `ownerUid` 本人讀得到，由 `firestore.rules` 在伺服器端擋住，不是只在畫面上隱藏。
櫃子、盒子、物品的 `shared` 和 `ownerUid` 會自動跟著所在房間，切換房間的共用或私人時，裡面所有東西會一起切換。

**家庭代碼**：6 碼，只用不容易看錯的字（不含 0、O、1、I）。密碼不會存原文，只存 `SHA-256("homestock|代碼|密碼")`。

## UI 端怎麼用

```ts
import { createHomeStore, itemStatuses, statusText, photoUrl, registerPWA } from './src';

registerPWA();                       // App 外殼離線快取
const store = createHomeStore();
store.subscribe((state) => render(state));   // 資料一變就重畫
store.onError((err) => showToast(err.message));
await store.start();                 // 匿名登入，並接回上次的家庭

if (!store.getState().familyId) showWelcome();   // 首次開啟：建立／加入家庭
```

React 的話：`const state = useSyncExternalStore(store.subscribe, store.getState);`

### 狀態 `store.getState()`

| 欄位 | 說明 |
|---|---|
| `ready` | 登入完成 |
| `familyId` | 家庭代碼；`null` 表示要顯示「建立／加入家庭」畫面 |
| `family`, `members`, `tags` | 家庭、成員、標籤 |
| `rooms`, `cabinets`, `boxes`, `items` | **只包含自己看得到的**（共用的 + 自己的私人資料） |
| `loaded` | 加入家庭後，資料第一次讀完（還沒讀完時可以顯示載入中） |
| `hasPendingWrites` | 有資料還沒同步到雲端（沒網路時） |

### 寫入

寫入會**立刻**反映在 state 上，沒網路也可以，連線後自動同步。參數不合法時會直接丟出 `HomeError`（例如名稱空白、櫃子沒有那一格），`err.message` 是可以直接顯示的中文。

| 類別 | 方法 |
|---|---|
| 家庭（需要網路） | `createFamily({ familyName, nickname, password })` → 代碼、`joinFamily({ code, password, nickname })`、`changePassword(pw)` |
| 家庭 | `leaveFamily()`、`removeMember(uid)`、`updateNickname()`、`renameFamily()`、`updateFamilySettings({ notifyTime, defaultExpiryNotifyDays })`、`isFamilyOwner`、`memberName(uid)` |
| 標籤 | `addTag(name, kind)`（同名直接回傳既有的 ID）、`renameTag`、`deleteTag`、`tagsOfKind(kind)` |
| 房間 | `addRoom({ name, shared })`、`updateRoom(id, { name, shared, gridW, gridH })`、`deleteRoom(id)`、`roomsByRecent()` |
| 櫃子 | `addCabinet({ roomId, name, shelfCols })`、`updateCabinet(id, { name, shelfCols })`、`moveCabinet(id, roomId)`、`deleteCabinet(id)`、`updateCabinetLayout`、`canPlace`、`freeSpot` |
| 盒子 | `addBox({ name, placement })`、`renameBox`、`moveBox(id, placement)`、`deleteBox(id)` |
| 物品 | `addItem(input)`、`updateItem(id, patch)`、`deleteItem(id)`、`markUsed(id)`（已使用）、`changeQuantity(id, ±1)`、`setQuantity` |
| 照片 | `addPhoto(itemId, file)`（自動壓縮）、`removePhoto`、`reorderPhotos(itemId, ids)`、`getPhotos(itemId)` |

`placement`（位置）的寫法：

```ts
{ roomId }                          // 直接放在房間地上（點空地板）
{ cabinetId, shelf: 0, slot: 2 }    // 櫃子第 1 層第 3 格（從 0 開始編號）
{ boxId }                           // 放在盒子裡
{}                                  // 未指定位置
```

### 查詢

| 方法 | 用途 |
|---|---|
| `searchItems({ text, categoryId, tagIds, brandId, roomId, attentionOnly, sort })` | 主頁：搜尋、篩選、排序（`newest`／`name`／`urgent`）；`categoryId: 'uncategorized'` 只看未分類 |
| `statuses(item)` | 狀態標記陣列：`expired`、`expiringSoon`、`useDue`、`restock`；用 `statusText()` 轉成文字 |
| `placementText(item)` | 「浴室 › 鏡櫃 › 第 2 層 › 盒子：棉花棒」 |
| `cabinetsIn`、`looseBoxesIn`、`boxesAt`、`looseItemsIn`、`itemsAt`、`itemsInBox`、`itemCountInCabinet` | 選位置、地圖、櫃子內部畫面用 |
| `room(id)`、`cabinet(id)`、`box(id)`、`item(id)`、`tag(id)` | 依 ID 查 |

### 照片

```ts
<input type="file" accept="image/*" capture="environment">   // 現場拍
<input type="file" accept="image/*" multiple>                // 從相簿選

await store.addPhoto(itemId, file);            // 壓縮成最長邊 1280px、約 100–300KB
const url = photoUrl(item.coverThumb);         // 列表封面小圖（約 200px），記得 URL.revokeObjectURL
const photos = await store.getPhotos(itemId);  // 詳情頁看全部
```

## 注意事項

- **iPhone 加到主畫面後**，App 的資料和 Safari 是分開的。如果刪掉主畫面上的 App，就要用代碼和密碼重新加入，會變成一個新成員，**原本的私人房間就看不到了**。
- 刪除標籤時，**別人私人房間裡**的物品如果用了這個標籤，因為看不到所以無法一起移除；UI 遇到找不到的標籤 ID 直接略過即可（`store.tag(id)` 會回傳 `undefined`）。
- 使用週期的「月」是真正的日曆月（1/31 加 1 個月是 2/28）。
- 「最近用過的房間」記在各自的裝置上，不同步。

## 之後才做

- 地圖：傢俱、自訂傢俱樣板、牆和門（櫃子已經有地圖位置欄位）
- 提醒通知：打算用 GitHub Actions 每天檢查，發到 Discord；`onRestockNeeded()` 已經會在數量降到門檻時通知
- 待採購清單
- AI 拍照辨識
