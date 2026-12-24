// 貼圖解碼成由上而下的 RGBA，並輸出 PNG。
// BMP 與 TGA 只支援素材用到的格式，其他一律拋錯，避免默默產生壞圖。
import { PNG } from 'pngjs';

export function decodeImage(buf, ext) {
  const type = ext.replace(/^\./, '').toLowerCase();
  if (type === 'bmp') return decodeBMP(buf);
  if (type === 'tga') return decodeTGA(buf);
  if (type === 'png') {
    const { width, height, data } = PNG.sync.read(buf);
    return { width, height, data };
  }
  throw new Error(`不支援的貼圖格式：${ext}`);
}

export const encodePNG = (img) => PNG.sync.write(img);

// 24-bit、未壓縮、由下而上
function decodeBMP(buf) {
  const width = buf.readInt32LE(18);
  const height = buf.readInt32LE(22);
  const supported =
    buf.toString('latin1', 0, 2) === 'BM' &&
    buf.readUInt16LE(28) === 24 &&
    buf.readUInt32LE(30) === 0 &&
    height > 0;
  if (!supported) throw new Error('不支援的 BMP 格式');
  // 每列補齊到 4 bytes
  const stride = Math.ceil((width * 3) / 4) * 4;
  return fromBottomUpBGR(buf, buf.readUInt32LE(10), width, height, 3, stride);
}

// type 2（未壓縮）、32-bit、由下而上
function decodeTGA(buf) {
  const supported = buf[2] === 2 && buf[16] === 32 && (buf[17] & 0x30) === 0;
  if (!supported) throw new Error('不支援的 TGA 格式');
  const width = buf.readUInt16LE(12);
  const height = buf.readUInt16LE(14);
  // 18 bytes 標頭之後可能有一段 ID 欄位
  return fromBottomUpBGR(buf, 18 + buf[0], width, height, 4, width * 4);
}

function fromBottomUpBGR(buf, offset, width, height, pixelSize, stride) {
  if (offset + stride * height > buf.length) throw new Error('貼圖檔案截斷');
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    let from = offset + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++, from += pixelSize) {
      const alpha = pixelSize === 4 ? buf[from + 3] : 255;
      data.set([buf[from + 2], buf[from + 1], buf[from], alpha], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}
