"""Extract and palette-clean the coordinated Milestone 12 warning family."""

from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-12-warning-family-source.png"
PULSE_OUTPUT = ROOT / "assets/visual/effects/sensor_pulse.png"
SHADOW_OUTPUT = ROOT / "assets/visual/effects/moving_shadow.png"
BADGE_OUTPUT = ROOT / "assets/visual/ui/warning_signals.png"
GLITCH_OUTPUT = ROOT / "assets/visual/effects/glitch_strips.png"
LIGHT_OUTPUT = ROOT / "assets/visual/effects/warning_light.png"
SCANLINE_OUTPUT = ROOT / "assets/visual/effects/warning_scanlines.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-12-warning-asset-review.png"

PALETTE = tuple(
    tuple(bytes.fromhex(value.removeprefix("#")))
    for value in (
        "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
        "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd",
        "#f2e7c1", "#263f35", "#3c5b3e", "#5f7843", "#8c9550", "#5a3a2a",
        "#8b5230", "#bd6b32", "#c7c29e", "#e8e1b5", "#fff1ce", "#2f7f8c",
        "#55b6b8", "#8de1d2", "#8a2f24", "#c04b2b", "#e76d32", "#f19a3e",
        "#ffd166", "#fff5d6",
    )
)
COLOR = {"#" + "".join(f"{channel:02x}" for channel in value): value for value in PALETTE}
COOL = tuple(COLOR[value] for value in (
    "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
    "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd",
    "#2f7f8c", "#55b6b8", "#8de1d2", "#fff1ce",
))
SHADOW = tuple(COLOR[value] for value in (
    "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
    "#263f35", "#3c5b3e", "#2f7f8c", "#536775",
))

PULSE_CROPS = (
    (68, 134, 260, 326), (320, 134, 512, 326), (566, 134, 758, 326),
    (812, 134, 1004, 326), (1058, 134, 1250, 326), (1296, 134, 1488, 326),
)
SHADOW_CROPS = (
    (64, 350, 304, 542), (340, 342, 660, 550),
    (676, 342, 1028, 550), (1050, 334, 1490, 558),
)
BADGE_CROPS = (
    (194, 600, 386, 792), (502, 600, 694, 792),
    (800, 600, 992, 792), (1112, 600, 1304, 792),
)
GLITCH_CROPS = (
    (48, 848, 304, 976), (288, 848, 528, 976),
    (512, 848, 752, 976), (720, 848, 960, 976),
    (896, 848, 1136, 976), (1088, 848, 1296, 976),
    (1248, 848, 1488, 976), (48, 848, 304, 976),
)


def is_chroma(pixel: tuple[int, int, int]) -> bool:
    red, green, blue = pixel
    return red > 170 and blue > 170 and green < 115 and abs(red - blue) < 110


def nearest_color(pixel: tuple[int, int, int], palette: tuple[tuple[int, int, int], ...]):
    return min(
        palette,
        key=lambda color: sum((component - target) ** 2 for component, target in zip(pixel, color)),
    )


def extract(source, crop, size, palette=PALETTE):
    sampled = source.crop(crop).resize(size, Image.Resampling.NEAREST)
    frame = Image.new("RGBA", size, (0, 0, 0, 0))
    for y in range(size[1]):
        for x in range(size[0]):
            pixel = sampled.getpixel((x, y))
            if not is_chroma(pixel):
                frame.putpixel((x, y), (*nearest_color(pixel, palette), 255))
    return frame


def pack_horizontal(source, crops, size, palette=PALETTE):
    sheet = Image.new("RGBA", (size[0] * len(crops), size[1]), (0, 0, 0, 0))
    for index, crop in enumerate(crops):
        sheet.alpha_composite(extract(source, crop, size, palette), (index * size[0], 0))
    return sheet


def make_glitches(source):
    sheet = Image.new("RGBA", (480, 64), (0, 0, 0, 0))
    positions = (12, 54, 104, 158, 214, 272, 318, 300)
    for index, crop in enumerate(GLITCH_CROPS):
        fragment = extract(source, crop, (156, 8), PALETTE)
        if index == 7:
            fragment = ImageOps.mirror(fragment)
        sheet.alpha_composite(fragment, (positions[index], index * 8))
    return sheet


def make_warning_light():
    width, height = 448, 192
    sheet = Image.new("RGBA", (width * 3, height), (0, 0, 0, 0))
    colors = (COLOR["#f19a3e"], COLOR["#ffd166"], COLOR["#8a2f24"])
    for frame_index in range(3):
        frame = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        for y in range(height):
            for x in range(width):
                distance = (width - 1 - x) + y // 2
                cluster_x, cluster_y = x // 2, y // 2
                authored_noise = (
                    cluster_x * 374761393 + cluster_y * 668265263 + frame_index * 2246822519
                ) & 0xFFFFFFFF
                authored_noise ^= authored_noise >> 13
                authored_noise = (authored_noise * 1274126177) & 0xFFFFFFFF
                density = 4 + frame_index * 2
                if distance < 250 + frame_index * 36 and authored_noise % 96 < density:
                    color = colors[((authored_noise >> 8) + frame_index) % len(colors)]
                    frame.putpixel((x, y), (*color, 255))
        sheet.alpha_composite(frame, (frame_index * width, 0))
    return sheet


def make_scanlines():
    image = Image.new("RGBA", (16, 12), (0, 0, 0, 0))
    for y in (2, 5, 8, 11):
        for x in range(16):
            image.putpixel((x, y), (*COLOR["#080b17"], 255))
    return image


def validate(path, image, frame_size, vertical=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    pixels = list(image.getdata())
    alpha = {pixel[3] for pixel in pixels}
    opaque = {pixel[:3] for pixel in pixels if pixel[3] == 255}
    if not opaque or not alpha.issubset({0, 255}) or any(color not in PALETTE for color in opaque):
        raise ValueError(f"Invalid warning asset: {path}")
    count = image.height // frame_size[1] if vertical else image.width // frame_size[0]
    frames = []
    for index in range(count):
        x = 0 if vertical else index * frame_size[0]
        y = index * frame_size[1] if vertical else 0
        frames.append(image.crop((x, y, x + frame_size[0], y + frame_size[1])))
    if any(not frame.getbbox() for frame in frames):
        raise ValueError(f"Empty frame in {path}")
    if len({frame.tobytes() for frame in frames}) != len(frames):
        raise ValueError(f"Duplicate frame in {path}")
    print(f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, frames={count}")


def main():
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")
    pulse = pack_horizontal(source, PULSE_CROPS, (48, 48), COOL)
    shadow = pack_horizontal(source, SHADOW_CROPS, (96, 64), SHADOW)
    badges = pack_horizontal(source, BADGE_CROPS, (12, 12), PALETTE)
    glitches = make_glitches(source)
    light = make_warning_light()
    scanlines = make_scanlines()
    validate(PULSE_OUTPUT, pulse, (48, 48))
    validate(SHADOW_OUTPUT, shadow, (96, 64))
    validate(BADGE_OUTPUT, badges, (12, 12))
    validate(GLITCH_OUTPUT, glitches, (480, 8), vertical=True)
    validate(LIGHT_OUTPUT, light, (448, 192))
    validate(SCANLINE_OUTPUT, scanlines, (16, 12))

    preview = Image.new("RGBA", (800, 480), (*COLOR["#101626"], 255))
    preview.alpha_composite(pulse.resize((576, 96), Image.Resampling.NEAREST), (16, 16))
    preview.alpha_composite(shadow.resize((576, 96), Image.Resampling.NEAREST), (16, 128))
    preview.alpha_composite(badges.resize((192, 48), Image.Resampling.NEAREST), (16, 248))
    for row in range(8):
        strip = glitches.crop((0, row * 8, 480, row * 8 + 8))
        preview.alpha_composite(strip, (304, 248 + row * 16))
    preview.alpha_composite(light.crop((448 * 2, 0, 448 * 3, 192)).resize((224, 96)), (16, 352))
    preview.alpha_composite(scanlines.resize((128, 96), Image.Resampling.NEAREST), (256, 352))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


if __name__ == "__main__":
    main()
