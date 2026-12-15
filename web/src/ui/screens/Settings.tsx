// 設定：提醒、標籤、家庭、自訂傢俱、AI（進階／預留）、資料模式。

import { useState } from 'preact/hooks';
import { dataMode, resetDemoData } from '../../index';
import { attempt, confirmDialog, go, NumInput, PageHead, store, SyncIndicator, useHome } from '../core';
import { Icon } from '../icons';

const AI_KEY = 'homestock.ai.apiKey';

export function Settings() {
  const state = useHome();
  const s = state.family?.settings ?? { notifyTime: '09:00', defaultExpiryNotifyDays: 7 };
  const [days, setDays] = useState<number | null>(s.defaultExpiryNotifyDays);
  const [aiKey, setAiKey] = useState(localStorage.getItem(AI_KEY) ?? '');
  const [showAdvanced, setShowAdvanced] = useState(!!aiKey);

  const isOwner = store.isFamilyOwner;
  const leave = async () => {
    const ok = await confirmDialog('離開這個家庭？', { message: '離開後就看不到家裡的資料，要重新輸入代碼和密碼才能再加入。你的私人房間會留在家庭裡。', ok: '離開家庭', danger: true });
    if (ok) attempt(() => store.leaveFamily());
  };

  return (
    <div class="detail">
      <PageHead title="設定">
        <SyncIndicator state={state} />
      </PageHead>

      <div class="detail-block stack">
        <h2 class="section-title">提醒</h2>
        <div class="row wrap">
          <label for="set-time" class="grow">
            每天通知時間
          </label>
          <input id="set-time" type="time" class="input" style={{ width: '130px' }} value={s.notifyTime} onChange={(e) => attempt(() => store.updateFamilySettings({ notifyTime: (e.target as HTMLInputElement).value }), '已儲存')} />
        </div>
        <div class="row wrap">
          <label for="set-days" class="grow">
            新物品預設在到期前幾天提醒
          </label>
          <NumInput id="set-days" value={days} min={0} onChange={setDays} invalid={days == null} />
          <span class="muted">天</span>
          <button class="btn small" disabled={days == null || days === s.defaultExpiryNotifyDays} onClick={() => attempt(() => store.updateFamilySettings({ defaultExpiryNotifyDays: days! }), '已儲存')}>
            儲存
          </button>
        </div>
        <p class="small muted" style={{ margin: 0 }}>
          這兩個設定全家共用。推播提醒（Discord）還沒接上，目前先在首頁「需要處理」顯示。
        </p>
      </div>

      <div class="detail-block">
        <ul class="list">
          <LinkRow icon="tag" title="標籤管理" sub="大分類、小標籤、品牌的改名與刪除" to="/settings/tags" />
          <LinkRow icon="users" title="家庭管理" sub={`${state.family?.name ?? ''}・${state.members.length} 位成員・代碼 ${state.familyId}`} to="/settings/family" />
          <LinkRow icon="sofa" title="自訂傢俱" sub={`${state.furnitureTemplates.length} 種樣板`} to="/furniture" />
          <LinkRow icon="list" title="位置清單" sub="房間、傢俱、盒子" to="/locations" />
        </ul>
      </div>

      <div class="detail-block stack">
        <button class="section-head plain-head" onClick={() => setShowAdvanced(!showAdvanced)} aria-expanded={showAdvanced}>
          <h2>進階</h2>
          <span class="tag gray">預留</span>
          <span class="grow" />
          <Icon name="chevD" size="sm" class="chev" />
        </button>
        {showAdvanced && (
          <div class="field">
            <label for="set-ai">AI 拍照辨識 API 金鑰</label>
            <input id="set-ai" class="input" type="password" autoComplete="off" placeholder="之後的拍照辨識功能會用到" value={aiKey} onInput={(e) => setAiKey((e.target as HTMLInputElement).value)} onChange={() => (aiKey ? localStorage.setItem(AI_KEY, aiKey) : localStorage.removeItem(AI_KEY))} />
            <span class="hint">預留欄位：拍照辨識還沒做，目前不會使用這個金鑰。金鑰只存在這台裝置，不會上傳。</span>
          </div>
        )}
      </div>

      <div class="detail-block stack">
        <h2 class="section-title">資料</h2>
        {dataMode === 'demo' ? (
          <>
            <p class="small muted" style={{ margin: 0 }}>
              目前是<b>示範模式</b>：資料只存在這個瀏覽器，不會上傳到雲端。正式使用時改連 Firebase 即可（見 README）。
            </p>
            <div>
              <button
                class="btn danger"
                onClick={async () => {
                  if (await confirmDialog('重設示範資料？', { message: '會清掉這個瀏覽器裡所有示範資料，回到第一次開啟的畫面。', ok: '重設', danger: true })) resetDemoData();
                }}
              >
                <Icon name="cycle" size="sm" />
                重設示範資料
              </button>
            </div>
          </>
        ) : (
          <p class="small muted" style={{ margin: 0 }}>
            資料存在 Firebase，離線時也能使用，連上網路後自動同步。
          </p>
        )}
        {!isOwner && (
          <div>
            <button class="btn danger" onClick={leave}>
              <Icon name="logout" size="sm" />
              離開家庭
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LinkRow(props: { icon: string; title: string; sub: string; to: string }) {
  return (
    <li class="list-row" onClick={() => go(props.to)}>
      <span class="thumb">
        <Icon name={props.icon} size="sm" />
      </span>
      <div class="grow">
        <div class="title">{props.title}</div>
        <div class="sub ellipsis">{props.sub}</div>
      </div>
      <Icon name="chevR" size="sm" class="chev" />
    </li>
  );
}
