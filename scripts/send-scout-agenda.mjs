import { createReadStream } from "node:fs";

const MAX_BYTES = 512 * 1024;
const receiptKeys = ["inserted", "updated", "unchanged", "stale", "withdrawn"];

async function send() {
  const file = process.argv[2];
  const token = process.env.PICKYALO_SCOUT_AGENDA_TOKEN;
  const origin = process.env.PICKYALO_URL;
  if (!file || !origin || !token || !/^[A-Za-z0-9_-]{32,}$/.test(token)) {
    throw new Error("Configura PICKYALO_URL, el secreto de importación y la ruta al JSON auditado.");
  }

  let url;
  try { url = new URL("/api/scout/agenda", origin); } catch { throw new Error("URL de Pickyalo inválida."); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))) {
    throw new Error("Usa HTTPS para enviar el lote fuera del equipo local.");
  }

  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of createReadStream(file, { end: MAX_BYTES })) {
      bytes += chunk.length;
      chunks.push(chunk);
    }
  } catch {
    throw new Error("No se pudo leer el JSON auditado.");
  }
  if (bytes > MAX_BYTES) throw new Error("El JSON auditado supera 512 KiB.");

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
      body: Buffer.concat(chunks, bytes),
    });
  } catch {
    throw new Error("Falló la conexión con Agenda. Puedes reenviar el mismo lote.");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Agenda respondió HTTP ${response.status}.`);
  }

  let result;
  try { result = await response.json(); } catch { throw new Error("La respuesta de Agenda no es JSON."); }
  if (!result || !receiptKeys.every((key) => Number.isSafeInteger(result[key]) && result[key] >= 0)) {
    throw new Error("El recibo de Agenda no es válido.");
  }
  console.log(JSON.stringify(Object.fromEntries(receiptKeys.map((key) => [key, result[key]]))));
}

send().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
