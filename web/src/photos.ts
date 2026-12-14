// 照片壓縮：在瀏覽器裡把相機或相簿的照片縮小成 JPEG，再存進 Firestore。
// 一份 Firestore 文件上限 1 MiB，所以每張照片控制在約 300KB 以內。

import { Bytes } from 'firebase/firestore';

export const MAX_PHOTOS_PER_ITEM = 5;

/** 照片最長邊 */
const PHOTO_MAX_SIDE = 1280;
/** 列表縮圖最長邊 */
const THUMB_MAX_SIDE = 200;
/** 每張照片壓縮後的上限（位元組） */
const PHOTO_MAX_BYTES = 300 * 1024;

export interface CompressedPhoto {
  data: Bytes;
  width: number;
  height: number;
  /** 封面縮圖，當成封面時會存到物品的 coverThumb */
  thumb: Bytes;
}

/** 把使用者選的圖片檔（File / Blob）壓縮成可以存的照片 */
export async function compressPhoto(file: Blob): Promise<CompressedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    let side = PHOTO_MAX_SIDE;
    let quality = 0.8;
    let result = await encode(bitmap, side, quality);
    // 太大就先降畫質、再縮尺寸
    while (result.blob.size > PHOTO_MAX_BYTES && (quality > 0.5 || side > 640)) {
      if (quality > 0.5) quality -= 0.1;
      else side = Math.round(side * 0.8);
      result = await encode(bitmap, side, quality);
    }
    const thumb = await encode(bitmap, THUMB_MAX_SIDE, 0.7);
    return {
      data: await toBytes(result.blob),
      width: result.width,
      height: result.height,
      thumb: await toBytes(thumb.blob),
    };
  } finally {
    bitmap.close();
  }
}

/** 從照片產生封面縮圖（換封面時用） */
export async function thumbFromPhoto(data: Bytes): Promise<Bytes> {
  const bitmap = await createImageBitmap(bytesToBlob(data));
  try {
    return await toBytes((await encode(bitmap, THUMB_MAX_SIDE, 0.7)).blob);
  } finally {
    bitmap.close();
  }
}

/** 照片資料 → 可以放進 <img src> 的網址。用完記得 URL.revokeObjectURL() */
export function photoUrl(data: Bytes): string {
  return URL.createObjectURL(bytesToBlob(data));
}

export function bytesToBlob(data: Bytes): Blob {
  return new Blob([data.toUint8Array() as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
}

async function encode(bitmap: ImageBitmap, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援圖片處理');
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('照片壓縮失敗'))), 'image/jpeg', quality),
  );
  return { blob, width, height };
}

async function toBytes(blob: Blob): Promise<Bytes> {
  return Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer()));
}
