from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public" / "assets" / "ayakashi" / "generated" / "natsume-map-background-v4.png"
OUT = ROOT / "public" / "assets" / "ayakashi" / "generated" / "natsume-landmarks-v4.png"
ARCHIVE = ROOT / "archive" / "imagegen" / "production" / "natsume-landmarks-v4.png"


def scaled(points, width, height):
    return [(round(x * width), round(y * height)) for x, y in points]


with Image.open(SOURCE).convert("RGBA") as source:
    width, height = source.size
    mask = Image.new("L", source.size, 0)
    draw = ImageDraw.Draw(mask)

    # These regions follow the ancient tree, Fujiwara house, bridge, shrine,
    # and mountain hut in the generated v4 background. Keeping the pixels from
    # the same source guarantees a perfectly registered foreground layer.
    landmark_regions = [
        [(0.00, 0.00), (0.35, 0.00), (0.35, 0.38), (0.26, 0.50), (0.00, 0.56)],
        [(0.20, 0.25), (0.52, 0.25), (0.57, 0.52), (0.49, 0.62), (0.21, 0.58)],
        [(0.42, 0.49), (0.73, 0.48), (0.76, 0.68), (0.64, 0.77), (0.43, 0.67)],
        [(0.68, 0.22), (0.91, 0.21), (0.94, 0.49), (0.78, 0.57), (0.67, 0.43)],
        [(0.76, 0.57), (1.00, 0.54), (1.00, 0.92), (0.76, 0.89)],
    ]
    for region in landmark_regions:
        draw.polygon(scaled(region, width, height), fill=255)

    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.1))
    layer = source.copy()
    layer.putalpha(mask)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    ARCHIVE.parent.mkdir(parents=True, exist_ok=True)
    layer.save(OUT, optimize=True)
    layer.save(ARCHIVE, optimize=True)
