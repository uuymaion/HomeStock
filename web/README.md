# HomeStock 網頁版（PWA）

HomeStock 網頁版：全部畫面 + 資料結構、Firebase 讀寫、家庭功能、PWA 離線快取。
預設是**示範模式**：不用 Firebase、不用網路，假資料存在瀏覽器裡，打開就能試。

## 在自己電腦上跑（示範模式）

需要先裝 [Node.js](https://nodejs.org)（20 以上）。

```bash
cd HomeStock/web          # 換成你 clone 下來的位置
npm install
npm run dev
```

打開 http://localhost:5173 ，按「直接進入示範家庭」（代碼 `HSTK26`、密碼 `1234`）。
Windows PowerShell 如果出現「無法載入 npm.ps1」，把 `npm` 改成 `npm.cmd`（例如 `npm.cmd install`、`npm.cmd run dev`）。
設定 → 資料 →「重設示範資料」可以回到第一次開啟的狀態。

- 語言／工具：TypeScript、Vite、Preact、Firebase JS SDK 12、vite-plugin-pwa
- 和 iOS 版（`../HomeStock/`）是不同的資料結構，兩者不共用資料

## 目錄

| 檔案 | 內容 |
|---|---|
| `src/index.ts` | **UI 端唯一要 import 的地方**，匯出下面全部 |
| `src/store.ts` | `HomeStore`：所有資料的讀寫、家庭、同步、搜尋 |
| `src/types.ts` | 資料型別（物品、房間、傢俱、盒子、標籤、家庭、成員） |
| `src/logic.ts` | 純計算：物品狀態、位置文字、家庭代碼、日期 |
| `src/photos.ts` | 照片壓縮、轉成 `<img>` 網址 |
| `src/pwa.ts` | Service worker 註冊、離線狀態 |
| `src/firebase.ts` | Firebase 初始化（離線快取、模擬器） |
| `src/main.tsx` | 入口：載入樣式、註冊 service worker、掛上 App |
| `src/ui/` | 畫面：`App.tsx`（路由、導覽）、`screens/`（各頁）、`RoomMap.tsx`（木地板網格地圖）、`LocationPicker.tsx`（同頁選位置）、`styles.css`（配色與元件） |
| `src/db.ts` | 資料存取轉接層：同一套程式可以接 Firebase 或示範用的假資料庫 |
| `src/fake/` | 示範模式：`fakeDb.ts`（存在 localStorage 的假 Firestore）、`seed.ts`（示範家庭資料） |
| `firestore.rules` | 資料庫安全規則 |
| `tests/` | 測試（純邏輯、規則、完整流程） |

## 開發

```bash
cd web
npm install
npm run dev          # 開發伺服器（預設示範模式；連 Firebase 見下方）
npm test             # 純邏輯測試
npm run test:rules   # 在 Firebase 模擬器上測安全規則和完整流程（需要 Java 21+）
npm run build        # 產生 dist/（正式版，含 service worker）
```

不想碰正式資料時，用本機模擬器：

```bash
npm run emulators                       # 一個終端機
VITE_USE_EMULATOR=true npm run dev      # 另一個終端機
```

## 切換資料模式

`VITE_DATA_MODE` 決定資料存哪裡（寫在 `.env.local`）：

| 值 | 資料 |
|---|---|
| `demo` | 假資料，只存在這個瀏覽器，不連網路 |
| `firebase` | 連 Firebase（要填好下面的設定） |
| 不設定 | 有填 Firebase 設定（或開模擬器）就用 Firebase，否則用示範模式 |

## 正式版網址

https://uuymaion.github.io/HomeStock/

合併到 `main` 時，`.github/workflows/deploy.yml` 會自動建置並部署到 GitHub Pages。正式版用的 Firebase 設定在 `.env.production`（專案 `homestock-c4642`）。

## 連接 Firebase（已完成，換專案時參考）

1. [Firebase 主控台](https://console.firebase.google.com) → 專案設定 → 你的應用程式 → 新增 **Web** 應用程式，複製 `firebaseConfig`
2. 把 `.env.example` 複製成 `.env.local`，填入 `firebaseConfig` 的值，並把 `VITE_DATA_MODE` 改成 `firebase`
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
| `…/cabinets/{id}` | 傢俱（櫃子、床、桌子……都在這裡）：所在房間、`kind`（外觀）、`name`、`shelfCols`（每層格數，例如 `[3,2,2]`；空陣列＝只當擺設，不能放東西）、`shelfNames`（每層名稱，`null`＝「第 N 層」）、地圖位置 |
| `…/boxes/{id}` | 盒子：在房間地上，或傢俱的某一層某一格 |
| `…/items/{id}` | 物品：見 `src/types.ts` 的 `Item` |
| `…/items/{id}/photos/{id}` | 物品照片（壓縮過的 JPEG，最多 5 張） |

**私人房間**：房間、傢俱、盒子、物品、照片都有 `shared` 和 `ownerUid`。`shared == false` 的資料只有 `ownerUid` 本人讀得到，由 `firestore.rules` 在伺服器端擋住，不是只在畫面上隱藏。
傢俱、盒子、物品的 `shared` 和 `ownerUid` 會自動跟著所在房間，切換房間的共用或私人時，裡面所有東西會一起切換。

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

寫入會**立刻**反映在 state 上，沒網路也可以，連線後自動同步。參數不合法時會直接丟出 `HomeError`（例如名稱空白、傢俱沒有那一格），`err.message` 是可以直接顯示的中文。

| 類別 | 方法 |
|---|---|
| 家庭（需要網路） | `createFamily({ familyName, nickname, password })` → 代碼、`joinFamily({ code, password, nickname })`、`changePassword(pw)` |
| 家庭 | `leaveFamily()`、`removeMember(uid)`、`updateNickname()`、`renameFamily()`、`updateFamilySettings({ notifyTime, defaultExpiryNotifyDays })`、`isFamilyOwner`、`memberName(uid)` |
| 標籤 | `addTag(name, kind)`（同名直接回傳既有的 ID）、`renameTag`、`deleteTag`、`tagsOfKind(kind)` |
| 房間 | `addRoom({ name, shared })`、`updateRoom(id, { name, shared, gridW, gridH })`、`deleteRoom(id)`、`roomsByRecent()` |
| 傢俱 | `addFurniture(roomId, kind | { templateId }, { name? })`、`rotateCabinet(id, 1 | -1)`（順／逆時針 90°）、`nudgeCabinet(id, dx, dy)`（移一格）、`addCabinet({ roomId, name, shelfCols, shelfNames? })`、`updateCabinet(id, { name, kind, shelfCols, shelfNames })`（`shelfCols: []`＝不再放東西，裡面的東西移到房間地上）、`moveCabinet(id, roomId)`、`deleteCabinet(id)`、`updateCabinetLayout`、`canPlace`、`freeSpot` |
| 盒子 | `addBox({ name, placement })`、`renameBox`、`moveBox(id, placement)`、`deleteBox(id)` |
| 物品 | `addItem(input)`、`updateItem(id, patch)`、`deleteItem(id)`、`markUsed(id)`（已使用）、`changeQuantity(id, ±1)`、`setQuantity` |
| 照片 | `addPhoto(itemId, file)`（自動壓縮）、`removePhoto`、`reorderPhotos(itemId, ids)`、`getPhotos(itemId)` |

`placement`（位置）的寫法：

```ts
{ roomId }                          // 直接放在房間地上（點空地板）
{ cabinetId, shelf: 0, slot: 2 }    // 傢俱第 1 層第 3 格（從 0 開始編號）
{ boxId }                           // 放在盒子裡
{}                                  // 未指定位置
```

### 查詢

| 方法 | 用途 |
|---|---|
| `searchItems({ text, categoryId, tagIds, brandId, roomId, attentionOnly, sort })` | 主頁：搜尋、篩選、排序（`newest`／`name`／`urgent`）；`categoryId: 'uncategorized'` 只看未分類 |
| `statuses(item)` | 狀態標記陣列：`expired`、`expiringSoon`、`useDue`、`restock`；用 `statusText()` 轉成文字 |
| `placementText(item)` | 「浴室 › 鏡櫃 › 第 2 層 › 盒子：棉花棒」 |
| `cabinetsIn`（房間裡所有傢俱）、`storageIn`（可以放東西的）、`looseBoxesIn`、`boxesAt`、`looseItemsIn`、`itemsAt`、`itemsInBox`、`itemCountInCabinet` | 選位置、地圖、傢俱內部畫面用 |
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

## 畫面

| 網址 | 畫面 |
|---|---|
| `#/` | 首頁：搜尋、分類、篩選／排序、需要處理、全部物品 |
| `#/item/new`、`#/item/{id}`、`#/item/{id}/edit` | 新增（同頁選位置、照片）、詳情、編輯 |
| `#/map/{roomId}` | 地圖：檢視／編輯（移動、畫牆、畫門）、傢俱（俯視圖，可以放東西的右上角有件數） |
| `#/locations`、`#/locations/room/{id}` | 位置清單、房間內容 |
| `#/cabinet/{id}`、`#/box/{id}` | 傢俱內部（層格，層名可自訂）、盒子 |
| `#/furniture` | 自訂傢俱樣板（外觀、大小、收納設定） |
| `#/shopping` | 待採購（手機滑動；有滑鼠時顯示按鈕） |
| `#/settings`、`#/settings/tags`、`#/settings/family` | 設定、標籤管理、家庭管理 |

地圖、傢俱、牆門、待採購的 API：`BUILTIN_FURNITURE`（內建種類、預設大小和層格）、`addFurnitureTemplate({ name, kind, w, h, shelfCols, shelfNames })`、`deleteFurnitureTemplate`、`addWall`、`addDoor`（門的畫法和牆一樣，畫在牆上會換掉那一段牆）、`edgeAt`、`deleteEdge`、`minRoomSize`、`addShopping({ name } | { itemId })`、`updateShopping`、`deleteShopping`、`restockSuggestions()`。

## 之後才做

- 提醒通知：打算用 GitHub Actions 每天檢查，發到 Discord；設定頁的通知時間已經會存起來，`onRestockNeeded()` 已經會在數量降到門檻時通知
- AI 拍照辨識：新增物品頁有入口（標示「即將推出」），設定頁有預留的 API 金鑰欄位
