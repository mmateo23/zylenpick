export async function qrImage(url: string) {
  const { toDataURL } = await import("qrcode");
  return toDataURL(url, {
    width: 640, margin: 4, errorCorrectionLevel: "M",
    color: { dark: "#741314", light: "#FFF7E8" },
  });
}
