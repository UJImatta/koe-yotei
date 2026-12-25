import { toBase64 } from './logic.mjs';

const LONG_SIDE = 2048;
const QUALITY = 0.85;

/**
 * Redraws the picture in a smaller size. The copy holds only pixels, so the place, the time and
 * the phone's name written in the file never leave the device. Rejects when it is not a picture.
 */
export async function shrink(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext('2d');
  // A see-through picture would turn black as JPEG.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', QUALITY); });
  return { canvas, photo: { mime: 'image/jpeg', data: toBase64(new Uint8Array(await blob.arrayBuffer())) } };
}
