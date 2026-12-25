// スマホの写真と同じ付帯情報(機種名、向き、位置)を JPEG に付ける。位置は架空。
const MARKER = Buffer.from('Exif\0\0', 'latin1');

export function withExif(jpeg, orientation) {
  const ascii = (text) => Buffer.from(`${text}\0`, 'latin1');
  const degrees = (...values) => {
    const buffer = Buffer.alloc(24);
    values.forEach((value, i) => {
      buffer.writeUInt32LE(value, i * 8);
      buffer.writeUInt32LE(1, i * 8 + 4);
    });
    return buffer;
  };
  const short = Buffer.from([orientation, 0, 0, 0]);
  const place = [[1, 2, ascii('N')], [2, 5, degrees(12, 34, 56)], [3, 2, ascii('E')], [4, 5, degrees(123, 45, 6)]];
  const ifd = (entries, start) => {
    const sizes = { 2: 1, 3: 2, 4: 4, 5: 8 };
    const table = Buffer.alloc(2 + entries.length * 12 + 4);
    const extra = [];
    let at = start + table.length;
    table.writeUInt16LE(entries.length, 0);
    entries.forEach(([tag, type, value], i) => {
      const entry = 2 + i * 12;
      table.writeUInt16LE(tag, entry);
      table.writeUInt16LE(type, entry + 2);
      table.writeUInt32LE(type === 3 ? 1 : value.length / sizes[type], entry + 4);
      if (value.length <= 4) return value.copy(table, entry + 8);
      table.writeUInt32LE(at, entry + 8);
      extra.push(value);
      at += value.length;
    });
    return Buffer.concat([table, ...extra]);
  };
  const main = (placeAt) => {
    const pointer = Buffer.alloc(4);
    pointer.writeUInt32LE(placeAt);
    return ifd([[0x010f, 2, ascii('TestPhone')], [0x0112, 3, short], [0x8825, 4, pointer]], 8);
  };
  const placeAt = 8 + main(0).length;
  const tiff = Buffer.concat([Buffer.from('II*\0\x08\0\0\0', 'latin1'), main(placeAt), ifd(place, placeAt)]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(2 + MARKER.length + tiff.length, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, MARKER, tiff, jpeg.subarray(2)]);
}

/** JPEG の画素より前にある区画の名前。`Exif` があれば、位置が残っているかもしれない。 */
export function segments(jpeg) {
  const names = [];
  for (let at = 2; jpeg[at] === 0xff && jpeg[at + 1] !== 0xda; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const isApp = jpeg[at + 1] >= 0xe0 && jpeg[at + 1] <= 0xef;
    names.push(isApp ? jpeg.toString('latin1', at + 4, jpeg.indexOf(0, at + 4)) : jpeg[at + 1].toString(16));
  }
  return names;
}
