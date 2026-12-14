// 線性圖示（24×24，1.5px 描邊），全部自己畫，不用外部圖示庫。

const P: Record<string, string> = {
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  cart: 'M3 4h2l2.2 10.2a1 1 0 001 .8h8.6a1 1 0 001-.8L19.5 8H6.2M9 19.5h.01M17 19.5h.01',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevR: 'M9 6l6 6-6 6',
  chevL: 'M15 6l-6 6 6 6',
  chevD: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5L13 15l2.5-2.5L20 17M15.5 9.5h.01',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5.5M13.5 11v5.5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c.5-3.5 3-5.5 6-5.5s5.5 2 6 5.5M16 4.5a3.5 3.5 0 010 6.5M18 14.8c1.7.8 2.7 2.5 3 5.2',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  cabinet: 'M5 3h14v18H5zM5 9h14M5 15h14M11 6h2M11 12h2M11 18h2',
  room: 'M4 4h16v16H4zM4 12h7v8M14 4v5',
  door: 'M6 21V3h12v18M4 21h16M14.5 12h.01',
  wall: 'M3 6h18M3 12h18M3 18h18M8 6v6M16 6v6M12 12v6M5 12v6M19 12v6',
  move: 'M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5',
  rotate: 'M19 12a7 7 0 11-2.05-4.95M19 4v4h-4',
  tag: 'M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5zM8 8h.01',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4',
  cycle: 'M19 8a8 8 0 00-14 1M5 16a8 8 0 0014-1M19 3.5V8h-4.5M5 20.5V16h4.5',
  stack: 'M4 9l8-4 8 4-8 4zM4 13l8 4 8-4M4 17l8 4 8-4',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16',
  zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4M8 11h6M11 8v6',
  zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4M8 11h6',
  resize: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  cloudOff: 'M3 3l18 18M7 18h10M17.5 18a4 4 0 00.8-7.9A6 6 0 008.4 7.6M6 10.6A4 4 0 007 18',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 7.5h.01',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  key: 'M8 15a4 4 0 100-8 4 4 0 000 8zM11.5 12H21M18 12v3M15 12v2',
  // 傢俱
  table: 'M3 9h18M5 9v10M19 9v10M7 9v4h10V9',
  bed: 'M4 19V6M20 19v-6H4M4 13h16M7 10.5h4V13M4 17h16',
  chair: 'M7 4h10v8H7zM6 12h12M7 12v8M17 12v8',
  sofa: 'M4 11V8a2 2 0 012-2h12a2 2 0 012 2v3M3 11h3v4h12v-4h3v6H3zM5 17v2M19 17v2',
  fridge: 'M6 3h12v18H6zM6 10h12M9 6v2M9 13v3',
  washer: 'M5 3h14v18H5zM5 7h14M8 5h.01M12 18a4 4 0 100-8 4 4 0 000 8z',
  tv: 'M3 6h18v11H3zM8 20h8M12 17v3',
  lamp: 'M8 4h8l3 7H5zM12 11v8M8 20h8',
  plant: 'M8 14h8l-1 6H9zM12 14V9M12 9c0-3 2-5 5-5 0 3-2 5-5 5zM12 11c0-2.5-1.7-4-4-4 0 2.5 1.7 4 4 4z',
  toilet: 'M7 3h6v6H7zM5 9h14a7 7 0 01-7 7 7 7 0 01-7-7zM9 16l-1 5h8l-1-5',
  bath: 'M3 12h18v3a4 4 0 01-4 4H7a4 4 0 01-4-4zM6 12V6a2 2 0 014 0M7 19l-1 2M17 19l1 2',
  desk: 'M3 8h18M5 8v12M19 8v12M14 8v6h5',
  shelf: 'M5 3v18M19 3v18M5 8h14M5 13h14M5 18h14',
  piano: 'M3 6h18v12H3zM8 6v7M12 6v7M16 6v7M3 13h18',
  bike: 'M6 18a3 3 0 100-6 3 3 0 000 6zM18 18a3 3 0 100-6 3 3 0 000 6zM6 15l4-7h5l3 7M9 8h-2M12 15l3-7',
  cube: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
};

export type IconName = keyof typeof P;

/** 自訂傢俱可以選的圖示 */
export const FURNITURE_ICONS: IconName[] = ['fridge', 'washer', 'sofa', 'tv', 'lamp', 'plant', 'toilet', 'bath', 'desk', 'shelf', 'piano', 'bike', 'table', 'bed', 'chair', 'cube'];

export function Icon({ name, size, class: cls }: { name: IconName | string; size?: 'sm'; class?: string }) {
  const d = P[name as IconName] ?? P.cube;
  return (
    <svg class={`icon ${size ?? ''} ${cls ?? ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
