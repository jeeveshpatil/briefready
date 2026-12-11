// Improvement 2, browser side: turn a screenshot into a small JPEG for upload,
// and turn Gemini's transcript back into text the freelancer can check.

export const MAX_FILE_BYTES = 12 * 1024 * 1024;
export const ACCEPTED = ["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"];
const MAX_SIDE = 2000;   // tall phone screenshots stay readable
const MAX_WIDTH = 1200;

/** Plain checks before any work, with the message to show. Returns "" when fine. */
export function checkFile(file) {
  if (!file) return "No file was chosen.";
  const type = String(file.type || "").toLowerCase();
  const heicByName = /\.(heic|heif)$/i.test(file.name || "");
  if (!ACCEPTED.includes(type) && !heicByName) return "That isn't a screenshot BriefReady can read. Use a PNG, JPEG or WebP image.";
  if (file.size > MAX_FILE_BYTES) return "That image is over 12 MB. Crop it to the messages and try again.";
  if (file.size === 0) return "That file is empty.";
  return "";
}

/** Fit width and height inside the limits, keeping the shape. */
export function fitSize(w, h) {
  const scale = Math.min(1, MAX_WIDTH / w, MAX_SIDE / h);
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

/** Browser only. Resolves { mimeType, base64, thumb } or throws an Error with a plain message. */
export async function prepareImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // HEIC can't be decoded by most browsers: send it as it is, if it's small enough.
    if (/heic|heif/i.test(file.type || file.name) && file.size < 2.8 * 1024 * 1024) {
      return { mimeType: file.type || "image/heic", base64: await toBase64(file), thumb: "" };
    }
    throw new Error("This image couldn't be opened. Take a normal screenshot (PNG or JPEG) and try again.");
  }
  const [w, h] = fitSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const [tw, th] = [88, Math.round(88 * h / w)];
  const t = document.createElement("canvas");
  t.width = tw; t.height = Math.min(th, 200);
  t.getContext("2d").drawImage(canvas, 0, 0, tw, th);
  return { mimeType: "image/jpeg", base64: dataUrl.split(",")[1], thumb: t.toDataURL("image/jpeg", 0.7) };
}

function toBase64(file) {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => fail(new Error("The image couldn't be read."));
    r.readAsDataURL(file);
  });
}

/**
 * Text for the box from Gemini's transcript. The client's messages are kept;
 * the freelancer's own messages are left out unless includeMine, because the
 * brief is about what the CLIENT said.
 */
export function transcriptToText(messages, { includeMine = false } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const kept = list.filter((m) => m && typeof m.text === "string" && m.text.trim() && (includeMine || m.from !== "me"));
  const text = kept.map((m) => (includeMine && m.from === "me" ? `Me: ${m.text.trim()}` : m.text.trim())).join("\n");
  return { text, mine: list.filter((m) => m?.from === "me" && m.text?.trim()).length, kept: kept.length };
}
