export type Sheet = HTMLImageElement | ImageBitmap;

export function closeSheet(image: Sheet) {
  if ("close" in image) image.close();
}

// Decode before the first visible frame. Pixi uses premultiplied colors,
// while the skeletal renderer's shader expects straight alpha.
export async function decodeSheet(
  url: string,
  alpha: "premultiply" | "none" | "dom",
  signal?: AbortSignal,
): Promise<Sheet> {
  signal?.throwIfAborted();
  if (alpha !== "dom" && typeof createImageBitmap === "function") {
    try {
      const response = await fetch(url, { signal });
      if (response.ok)
        return await createImageBitmap(await response.blob(), { premultiplyAlpha: alpha });
    } catch {
      signal?.throwIfAborted();
      // Some WebViews support the image URL but not fetch or ImageBitmap.
    }
  }
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  return image;
}
