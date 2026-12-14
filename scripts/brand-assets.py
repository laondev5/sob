"""Derive the brand assets from the artwork the office supplied.

Both sources are RGBA with the surround already cut away, so this is cropping,
keying and resizing:

  mark.png        the three leaves with the cream plate keyed out, so the mark sits
                  on any surface in light or dark mode. Only the plate that connects
                  to the edge is removed, which is what keeps the cream midrib
                  strokes inside the leaves — a plain colour key would erase them too.
  icon-plate.png  the icon exactly as supplied, cream plate and all: the app icon.
  lockup.png      the full horizontal logo, cropped to its content and stripped of
                  the programme tagline the supplied artwork carries.
  src/app/icon.png, apple-icon.png, opengraph-image.png — Next picks these up as the
                  site icon, the touch icon and the social card without any metadata.

Run:  python scripts/brand-assets.py
"""

import os
from collections import deque

from PIL import Image, ImageChops

ICON_SRC = (
    r"C:\Users\USER\.qoder\tmp\C--Users-USER-Desktop-workspace-nextjs-pidgs"
    r"\images\48cfbad4-6e20-4052-8337-d7e85cbceba9\bb2ac2a9-3f5a-47c0-aeb9-13251726acd6.png"
)
LOCKUP_SRC = (
    r"C:\Users\USER\.qoder\tmp\C--Users-USER-Desktop-workspace-nextjs-pidgs"
    r"\images\48cfbad4-6e20-4052-8337-d7e85cbceba9\52e0efac-44e9-4798-b2c9-74bf53c2971b.png"
)

CREAM = (246, 242, 232)
TOL = 30
KEY_AT = 1024  # the flood pass is per-pixel, and every output is smaller than this


def removable(rgb, alpha) -> bool:
    if alpha <= 8:
        return True
    return max(abs(rgb[0] - CREAM[0]), abs(rgb[1] - CREAM[1]), abs(rgb[2] - CREAM[2])) <= TOL


def flood_key_plate(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size

    seen = bytearray(w * h)
    queue = deque()
    for x in range(w):
        queue.append(x)
        queue.append((h - 1) * w + x)
    for y in range(h):
        queue.append(y * w)
        queue.append(y * w + w - 1)

    while queue:
        i = queue.popleft()
        if seen[i]:
            continue
        x, y = i % w, i // w
        if not removable(px[x, y][:3], px[x, y][3]):
            continue
        seen[i] = 1
        if x > 0:
            queue.append(i - 1)
        if x < w - 1:
            queue.append(i + 1)
        if y > 0:
            queue.append(i - w)
        if y < h - 1:
            queue.append(i + w)

    for y in range(h):
        for x in range(w):
            if seen[y * w + x]:
                px[x, y] = (0, 0, 0, 0)
    return rgba


def strip_tagline(image: Image.Image) -> Image.Image:
    """Drop the "A PIGD PROGRAMME" rule and caption from the supplied lockup.

    The office's artwork bakes a programme tagline under the wordmark, which
    contradicts the school's standalone identity. The orange rule sits at a
    predictable height on the right of the mark; erase everything right of the
    leaves from that row down, leaving the three-leaf mark intact.
    """
    rgba = image.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    x0 = int(w * 0.37)
    need = max(20, int(w * 0.02))
    cut = None
    for y in range(h):
        hits = 0
        for x in range(x0, w):
            r, g, b, a = px[x, y]
            if a > 128 and r > 200 and 90 < g < 160 and b < 90:
                hits += 1
                if hits >= need:
                    cut = y
                    break
        if cut is not None:
            break
    if cut is None:
        return rgba
    for y in range(cut - 1, h):
        for x in range(x0, w):
            px[x, y] = (0, 0, 0, 0)
    return rgba


def trim(image: Image.Image, pad: int = 8) -> Image.Image:
    box = ImageChops.invert(image.split()[3]).getbbox()
    if not box:
        return image
    return image.crop(
        (max(0, box[0] - pad), max(0, box[1] - pad), min(image.width, box[2] + pad), min(image.height, box[3] + pad))
    )


def square_canvas(image: Image.Image, size: int) -> Image.Image:
    side = max(image.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2), image)
    return canvas.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs("public/brand", exist_ok=True)

    icon = Image.open(ICON_SRC)
    lockup = Image.open(LOCKUP_SRC)

    mark = square_canvas(trim(flood_key_plate(icon.resize((KEY_AT, KEY_AT), Image.LANCZOS))), 512)
    mark.save("public/brand/mark.png")

    plate = trim(icon.convert("RGBA")).resize((512, 512), Image.LANCZOS)
    plate.save("public/brand/icon-plate.png")

    word = trim(strip_tagline(lockup.convert("RGBA")))
    word = word.resize((1200, round(word.height * 1200 / word.width)), Image.LANCZOS)
    word.save("public/brand/lockup.png")

    # The wordmark is dark forest green, which disappears on the near-black dark
    # mode. Same silhouette, filled with the brand's own cream: the standard
    # knockout, so one component can show the real logo in either theme.
    knockout = Image.new("RGBA", word.size, CREAM + (255,))
    knockout.putalpha(word.split()[3])
    knockout.save("public/brand/lockup-knockout.png")

    # The tab icon is the plate, not the keyed leaves: at 16–32 css px a transparent
    # green leaf against a dark browser chrome stops being a shape.
    plate.resize((128, 128), Image.LANCZOS).save("src/app/icon.png")
    plate.resize((180, 180), Image.LANCZOS).save("src/app/apple-icon.png")

    card = Image.new("RGB", (1200, 630), CREAM)
    scaled = word.resize((880, round(word.height * 880 / word.width)), Image.LANCZOS)
    card.paste(scaled, ((1200 - scaled.width) // 2, (630 - scaled.height) // 2), scaled)
    card.save("src/app/opengraph-image.png")

    tile = Image.new("RGB", (600, 600), CREAM)
    small = mark.resize((400, 400), Image.LANCZOS)
    tile.paste(small, ((600 - 400) // 2, (600 - 400) // 2), small)
    tile.save("public/brand/card-square.png")

    print("mark", mark.size, "plate", plate.size, "lockup", word.size)


if __name__ == "__main__":
    main()
