"""Import dish art PNGs into the game.

    python tools/import_dish_art.py <folder-with-pngs>

For every <dish-id>.png in the folder whose id is in src/data/chef-catalog.json
(regular dishes or unlockables), this writes the same two files the original 90
dishes use:

    public/dishes/<id>.webp      512 x 512, WebP with alpha
    public/dishes/sm/<id>.webp   256 x 256

and sets the dish's imageSrc to "dishes/<id>.webp" and artStatus to "ready".
The image is fitted into the square without cropping (transparent padding if
it is not square). It warns when a PNG has no transparency, since the game
draws the plates over a painted table.
"""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "src" / "data" / "chef-catalog.json"
OUT = ROOT / "public" / "dishes"


def square(img: Image.Image, size: int) -> Image.Image:
    img = img.convert("RGBA")
    # Trim fully transparent borders first, then fit with a small even margin,
    # so plates sit at a similar size to the existing art.
    bbox = img.getchannel("A").getbbox()
    if bbox:
        img = img.crop(bbox)
    inner = round(size * 0.86)
    img.thumbnail((inner, inner), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(img, ((size - img.width) // 2, (size - img.height) // 2), img)
    return canvas


def contact_sheet(new_ids, catalog) -> Path:
    """New art (top row) next to existing dishes of the same courses (bottom row), on the
    game's linen background, so the style can be checked before anything is deployed."""
    by_course = {}
    for d in catalog["dishes"]:
        if d.get("imageSrc"):
            by_course.setdefault(d["course"], []).append(d)
    dishes = {d["id"]: d for d in catalog["dishes"] + catalog.get("unlockables", [])}
    cell, pad = 256, 16
    cols = len(new_ids)
    sheet = Image.new("RGBA", (cols * (cell + pad) + pad, 2 * (cell + pad) + pad), (239, 223, 210, 255))
    for i, nid in enumerate(new_ids):
        course = dishes[nid]["course"]
        ref = by_course[course][len(by_course[course]) // 2]
        for row, did in enumerate((nid, ref["id"])):
            im = Image.open(OUT / "sm" / f"{did}.webp").convert("RGBA").resize((cell, cell))
            sheet.paste(im, (pad + i * (cell + pad), pad + row * (cell + pad)), im)
    path = ROOT / "references" / "reward-art-preview.png"
    sheet.convert("RGB").save(path)
    return path


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    folder = Path(sys.argv[1])
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    dishes = {d["id"]: d for d in catalog["dishes"] + catalog.get("unlockables", [])}
    done = []
    for png in sorted(folder.glob("*.png")):
        dish = dishes.get(png.stem)
        if not dish:
            print(f"skip {png.name}: no dish with id {png.stem}")
            continue
        img = Image.open(png)
        alpha = img.convert("RGBA").getchannel("A")
        if alpha.getextrema()[0] == 255:
            print(f"WARNING {png.name}: no transparent pixels; the plate will sit on a solid background")
        for size, path in ((512, OUT / f"{dish['id']}.webp"), (256, OUT / "sm" / f"{dish['id']}.webp")):
            path.parent.mkdir(parents=True, exist_ok=True)
            square(img, size).save(path, "WEBP", quality=86, method=6)
        dish["imageSrc"] = f"dishes/{dish['id']}.webp"
        dish["artStatus"] = "ready"
        done.append(dish["id"])
        print(f"ok   {png.name} -> dishes/{dish['id']}.webp ({(OUT / (dish['id'] + '.webp')).stat().st_size // 1024} KB)")
    if done:
        CATALOG.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if done:
        sheet = contact_sheet(done, catalog)
        print(f"preview sheet: {sheet}")
    missing = [d["id"] for d in catalog.get("unlockables", []) if d.get("artStatus") != "ready"]
    print(f"imported {len(done)}; reward dishes still without art: {', '.join(missing) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
