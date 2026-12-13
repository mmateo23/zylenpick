export function isTransparentMarkerPng(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
  if (bytes.length < 45 || !signature.every((byte, index) => byte === bytes[index])) return false;
  if (![view.getUint32(16), view.getUint32(20)].every((edge) => edge > 0 && edge <= 1024)) return false;

  let hasTransparency = bytes[25] === 4 || bytes[25] === 6;
  let hasImageData = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = view.getUint32(offset);
    if (length > bytes.length - offset - 12) return false;
    const type = view.getUint32(offset + 4);
    if (type === 0x74524e53 && length > 0 && !hasImageData) hasTransparency = true; // tRNS
    if (type === 0x49444154 && length > 0) hasImageData = true; // IDAT
    if (type === 0x49454e44) return length === 0 && hasImageData && hasTransparency; // IEND
    offset += length + 12;
  }
  return false;
}
