import { inspect } from "@/lib/coins";
const SIDE = 160, MOST = 6_000; // bytes. Every byte is stored on BNB Chain and paid for
const bytes = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Uint8Array | undefined>((ok) => c.toBlob((b) => { if (!b || b.type !== type) ok(undefined); else void b.arrayBuffer().then((a) => ok(new Uint8Array(a))); }, type, q));
/** Cuts a photo to a small square on this device. What comes out is only pixels, so location and camera data are gone. */
export async function shrink(file: File): Promise<Uint8Array> {
  const img = await createImageBitmap(file).catch(() => { throw new Error("This browser can't read that file. Try a PNG or JPEG picture."); });
  const canvas = document.createElement("canvas"), side = Math.min(img.width, img.height), ctx = canvas.getContext("2d")!;
  for (const size of [SIDE, 128, 96]) {
    canvas.width = canvas.height = size;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size, size); ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    for (const type of ["image/webp", "image/jpeg"]) for (const q of [0.86, 0.7, 0.5, 0.3]) { // Safari can't write WebP
      const b = await bytes(canvas, type, q);
      if (b && b.length <= MOST && inspect(b)) return b;
    }
  }
  throw new Error("That picture stays too large. Try a simpler one.");
}
