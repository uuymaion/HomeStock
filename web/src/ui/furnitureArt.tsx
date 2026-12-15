// 傢俱的俯視圖：從上往下看，加上亮邊和陰影（CSS drop-shadow）讓它有立體感。
// 每個 DRAW 函式拿到傢俱的寬 W、長 H（每格 100 單位，旋轉前），回傳 SVG 內容字串。
// 漸層定義在 <FurnitureDefs />，整個 App 只要放一次。

import type { FurnitureKind } from '../index';

const S = 100;
const r = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${fill}" ${extra}/>`;
const st = (c: string, w = 3) => `stroke="${c}" stroke-width="${w}"`;
const WOOD = 'url(#hsWood)';
const WOOD_D = 'url(#hsWoodD)';
const WHITE = 'url(#hsWhite)';
const WHITE_E = '#9ba19b';
const FAB = 'url(#hsFab)';
const FAB_D = 'url(#hsFabD)';
/** 左上的亮邊：讓表面看起來有厚度 */
const hi = (x: number, y: number, w: number, h: number, rx = 6) =>
  `<rect x="${x + 2}" y="${y + 2}" width="${Math.max(0, w - 4)}" height="${Math.max(0, h - 4)}" rx="${rx}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="3"/>`;

const DRAW: Record<FurnitureKind, (W: number, H: number) => string> = {
  bed(W, H) {
    const m = 6;
    const pil = Math.min(70, H * 0.22);
    const n = W >= 160 ? 2 : 1;
    const pw = (W - 2 * m - 14 - (n - 1) * 8) / n;
    let s = r(m, m, W - 2 * m, H - 2 * m, WOOD_D, 'rx="8"') + r(m + 6, m + 6, W - 2 * m - 12, H - 2 * m - 12, '#e7e0d2', 'rx="6"');
    for (let i = 0; i < n; i++) s += r(m + 7 + i * (pw + 8), m + 10, pw, pil, 'url(#hsPillow)', `rx="12" ${st('#c8bda8', 2)}`);
    const top = m + 14 + pil + 6;
    const fold = Math.min(26, (H - top) * 0.18);
    s += r(m + 6, top, W - 2 * m - 12, H - top - m - 6, 'url(#hsBlanket)', 'rx="6"');
    s += r(m + 6, top, W - 2 * m - 12, fold, '#b4cbb9', 'rx="6"');
    s += `<line x1="${m + 6}" y1="${top + fold}" x2="${W - m - 6}" y2="${top + fold}" ${st('rgba(40,60,45,.35)', 3)}/>`;
    return s;
  },
  table(W, H) {
    const m = 10;
    let s = r(m, m, W - 2 * m, H - 2 * m, WOOD, `rx="6" ${st('#5a3f27', 3)}`) + hi(m, m, W - 2 * m, H - 2 * m);
    for (let x = m + 18; x < W - m - 6; x += 22) s += `<line x1="${x}" y1="${m + 4}" x2="${x}" y2="${H - m - 4}" ${st('rgba(80,50,25,.25)', 2)}/>`;
    return s;
  },
  chair(W, H) {
    const m = 18;
    const b = Math.min(W, H) * 0.16;
    return r(m, m, W - 2 * m, H - 2 * m, WOOD, `rx="8" ${st('#5a3f27', 3)}`) + hi(m, m, W - 2 * m, H - 2 * m) + r(m, m, W - 2 * m, b, WOOD_D, 'rx="6"');
  },
  sofa(W, H) {
    const m = 6;
    const back = Math.min(30, H * 0.3);
    const arm = Math.min(24, W * 0.12);
    let s = r(m, m, W - 2 * m, H - 2 * m, FAB_D, 'rx="12"');
    const seatW = W - 2 * m - 2 * arm;
    const n = Math.max(1, Math.round(seatW / 90));
    const cw = seatW / n;
    for (let i = 0; i < n; i++) {
      const x = m + arm + i * cw + 3;
      const h = H - 2 * m - back - 4;
      s += r(x, m + back, cw - 6, h, FAB, `rx="10" ${st('rgba(20,30,25,.5)', 2)}`) + hi(x, m + back, cw - 6, h, 10);
    }
    return s;
  },
  fridge(W, H) {
    const m = 8;
    return (
      r(m, m, W - 2 * m, H - 2 * m, WHITE, `rx="6" ${st(WHITE_E, 3)}`) +
      hi(m, m, W - 2 * m, H - 2 * m) +
      `<line x1="${m}" y1="${H - m - 16}" x2="${W - m}" y2="${H - m - 16}" ${st(WHITE_E, 3)}/>` +
      r(W / 2 - 18, H - m - 12, 36, 6, '#8d948e', 'rx="3"')
    );
  },
  washer(W, H) {
    const m = 8;
    const rad = Math.max(4, Math.min(W, H) / 2 - m - 12);
    return (
      r(m, m, W - 2 * m, H - 2 * m, WHITE, `rx="8" ${st(WHITE_E, 3)}`) +
      hi(m, m, W - 2 * m, H - 2 * m) +
      `<circle cx="${W / 2}" cy="${H / 2 + 4}" r="${rad}" fill="url(#hsWater)" ${st('#8d948e', 5)}/>` +
      `<circle cx="${W / 2}" cy="${H / 2 + 4}" r="${rad * 0.55}" fill="#aebcc0"/>` +
      `<circle cx="${m + 14}" cy="${m + 12}" r="4" fill="#8d948e"/>`
    );
  },
  tv(W, H) {
    const d = Math.min(H * 0.35, 30);
    return r(8, H - d - 18, W - 16, d + 10, WOOD, `rx="4" ${st('#553b25', 3)}`) + r(W * 0.15, H - d - 34, W * 0.7, 12, 'url(#hsScreen)', 'rx="3"');
  },
  toilet(W, H) {
    const cx = W / 2;
    return (
      r(cx - 34, 10, 68, 26, WHITE, `rx="6" ${st(WHITE_E, 3)}`) +
      `<ellipse cx="${cx}" cy="${H * 0.62}" rx="${Math.min(30, W * 0.3)}" ry="${Math.min(40, H * 0.32)}" fill="${WHITE}" ${st(WHITE_E, 3)}/>` +
      `<ellipse cx="${cx}" cy="${H * 0.64}" rx="${Math.min(18, W * 0.18)}" ry="${Math.min(26, H * 0.2)}" fill="#cfd8da"/>`
    );
  },
  bath(W, H) {
    const m = 8;
    const rr = Math.max(4, Math.min(W, H) / 2 - m - 10);
    return (
      r(m, m, W - 2 * m, H - 2 * m, WHITE, `rx="14" ${st(WHITE_E, 3)}`) +
      hi(m, m, W - 2 * m, H - 2 * m, 14) +
      r(m + 12, m + 12, W - 2 * m - 24, H - 2 * m - 24, 'url(#hsWater)', `rx="${rr}" ${st('#c6ccc6', 3)}`) +
      `<circle cx="${W - m - 26}" cy="${H / 2}" r="5" fill="#8d948e"/>`
    );
  },
  plant(W, H) {
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W, H) / 2 - 8;
    let s = `<circle cx="${cx}" cy="${cy}" r="${R * 0.62}" fill="#a0603a" ${st('#6e3f24', 3)}/>`;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const x = cx + Math.cos(a) * R * 0.45;
      const y = cy + Math.sin(a) * R * 0.45;
      s += `<ellipse cx="${x}" cy="${y}" rx="${R * 0.42}" ry="${R * 0.24}" transform="rotate(${(a * 180) / Math.PI} ${x} ${y})" fill="url(#hsLeaf)" stroke="rgba(30,60,30,.35)" stroke-width="2"/>`;
    }
    return s + `<circle cx="${cx}" cy="${cy}" r="${R * 0.18}" fill="#4f774b"/>`;
  },
  desk(W, H) {
    const m = 8;
    return (
      r(m, m, W - 2 * m, H - 2 * m, WOOD, `rx="4" ${st('#5a3f27', 3)}`) +
      hi(m, m, W - 2 * m, H - 2 * m, 4) +
      r(W * 0.3, m + 10, W * 0.4, 10, '#1c2320', 'rx="3"') +
      r(W * 0.32, H - m - 34, W * 0.36, 16, '#2c3530', 'rx="3"')
    );
  },
  cabinet(W, H) {
    // 木頭頂面，靠房間那一側（下方）是門板，看得到門縫和把手
    const m = 6;
    const front = Math.min(22, H * 0.22);
    let s = r(m, m, W - 2 * m, H - 2 * m, WOOD, `rx="4" ${st('#4f3622', 3)}`) + hi(m, m, W - 2 * m, H - 2 * m - front, 4);
    s += r(m, H - m - front, W - 2 * m, front, WOOD_D, 'rx="3"');
    const n = Math.max(1, Math.round((W - 2 * m) / 60));
    const dw = (W - 2 * m) / n;
    for (let i = 0; i < n; i++) {
      if (i) s += `<line x1="${m + i * dw}" y1="${H - m - front}" x2="${m + i * dw}" y2="${H - m}" ${st('#2f2015', 3)}/>`;
      s += r(m + i * dw + dw / 2 - 9, H - m - front / 2 - 3, 18, 6, '#e2c79a', 'rx="3"');
    }
    return s;
  },
  shelf(W, H) {
    const m = 8;
    const v = W >= H;
    let s = r(m, m, W - 2 * m, H - 2 * m, WOOD_D, 'rx="3"');
    const n = Math.max(2, Math.round((v ? W : H) / 50));
    for (let i = 0; i < n; i++) {
      const c = ['#c98f5a', '#7f9a86', '#c9b37a', '#8c6f9a'][i % 4];
      s += v
        ? r(m + 6 + i * ((W - 2 * m - 12) / n), m + 8, (W - 2 * m - 12) / n - 4, H - 2 * m - 16, c, 'rx="2"')
        : r(m + 8, m + 6 + i * ((H - 2 * m - 12) / n), W - 2 * m - 16, (H - 2 * m - 12) / n - 4, c, 'rx="2"');
    }
    return s;
  },
};

/**
 * 一件傢俱的 SVG 內容（不含外層 <svg>）。w、h 是旋轉前的格數，rotation 是順時針角度（0、90、180、270）。
 * 外層用 viewBox="0 0 {佔地寬*100} {佔地長*100}"。
 */
export function furnitureSvg(kind: FurnitureKind, w: number, h: number, rotation = 0): { viewBox: string; html: string } {
  const draw = DRAW[kind] ?? DRAW.cabinet;
  const r = ((Math.round(rotation / 90) % 4) + 4) % 4;
  const W = w * S;
  const H = h * S;
  const fw = r % 2 ? H : W;
  const fh = r % 2 ? W : H;
  const inner = draw(W, H);
  // 轉完再平移回 (0, 0) 開始的佔地範圍
  const move = ['', `translate(${fw} 0) rotate(90)`, `translate(${fw} ${fh}) rotate(180)`, `translate(0 ${fh}) rotate(270)`][r];
  return {
    viewBox: `0 0 ${fw} ${fh}`,
    html: move ? `<g transform="${move}">${inner}</g>` : inner,
  };
}

/** 傢俱的圖，填滿外層容器 */
export function FurnitureArt(props: { kind: FurnitureKind; w: number; h: number; rotation?: number; class?: string }) {
  const { viewBox, html } = furnitureSvg(props.kind, props.w, props.h, props.rotation ?? 0);
  return (
    <svg
      class={`furniture-art ${props.class ?? ''}`}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** 共用漸層，放在 App 最外層一次 */
export function FurnitureDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs
        dangerouslySetInnerHTML={{
          __html: `
<linearGradient id="hsWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c99a6a"/><stop offset=".55" stop-color="#a77d55"/><stop offset="1" stop-color="#7f5c3c"/></linearGradient>
<linearGradient id="hsWoodD" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a6544"/><stop offset="1" stop-color="#553b25"/></linearGradient>
<linearGradient id="hsWhite" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e6e8e3"/><stop offset="1" stop-color="#bfc4be"/></linearGradient>
<linearGradient id="hsFab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a8f83"/><stop offset="1" stop-color="#53655a"/></linearGradient>
<linearGradient id="hsFabD" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#55685d"/><stop offset="1" stop-color="#34423a"/></linearGradient>
<radialGradient id="hsPillow" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#efe9dd"/><stop offset="1" stop-color="#d3c9b6"/></radialGradient>
<linearGradient id="hsBlanket" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ab5a1"/><stop offset="1" stop-color="#647f6b"/></linearGradient>
<radialGradient id="hsWater" cx=".4" cy=".4" r=".8"><stop offset="0" stop-color="#d4e6ea"/><stop offset="1" stop-color="#93b3bb"/></radialGradient>
<radialGradient id="hsLeaf" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#8dbb85"/><stop offset="1" stop-color="#4c7748"/></radialGradient>
<linearGradient id="hsScreen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b3531"/><stop offset=".5" stop-color="#121815"/><stop offset="1" stop-color="#2b3531"/></linearGradient>`,
        }}
      />
    </svg>
  );
}

/** 清單裡用的小圖（正方形框，圖等比例縮小放中間） */
export function FurnitureThumb(props: { kind: FurnitureKind; w?: number; h?: number; size?: number }) {
  const size = props.size ?? 24;
  // 太長的傢俱縮成最多 2:1，小圖才看得清楚
  const w = Math.min(props.w ?? 1, 2 * (props.h ?? 1));
  const h = Math.min(props.h ?? 1, 2 * (props.w ?? 1));
  return (
    <span class="furniture-thumb" style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <FurnitureArt kind={props.kind} w={w} h={h} />
    </span>
  );
}
