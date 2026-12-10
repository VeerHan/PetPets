import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


TAILS = {
    "dog": (
        [(.764, .323), (.809, .344), (.853, .374), (.894, .412), (.927, .462), (.950, .520),
         (.958, .582), (.951, .640), (.935, .689)],
        [(.788, .268), (.795, .316), (.796, .354), (.802, .391), (.815, .427),
         (.831, .476), (.866, .525), (.888, .594), (.885, .730), (1, .76), (1, .27)],
    ),
    "tiger": (
        [(.878, .365), (.902, .429), (.926, .515), (.936, .608), (.930, .688),
         (.907, .758), (.875, .828), (.847, .895), (.827, .940), (.817, .958)],
        [(.908, .325), (.889, .407), (.887, .455), (.888, .485), (.89, .514), (.909, .581), (.899, .66),
         (.879, .722), (.856, .779), (.83, .817), (.794, .884), (.799, .961), (1, .98), (1, .30)],
    ),
    "tiger-white": (
        [(.805, .339), (.850, .373), (.889, .416), (.925, .471), (.950, .531),
         (.963, .589), (.956, .651), (.933, .722), (.894, .764), (.848, .775),
         (.821, .754), (.816, .727), (.820, .691)],
        [(.827, .272), (.820, .318), (.812, .354), (.815, .390), (.850, .432),
         (.862, .588), (.813, .664), (.782, .716), (.784, .820), (1, .844), (1, .264)],
    ),
    "tiger-belly": (
        [(.827, .483), (.867, .500), (.909, .531), (.942, .574), (.963, .627),
         (.968, .683), (.953, .739), (.924, .793), (.886, .832), (.853, .857),
         (.838, .872), (.818, .879)],
        [(.847, .425), (.840, .461), (.846, .501), (.836, .534), (.854, .589),
         (.874, .724), (.835, .785), (.816, .822), (.813, .900), (1, .914), (1, .400)],
    ),
    "lion": (
        [(.888, .319), (.918, .392), (.939, .472), (.951, .56), (.948, .643),
         (.934, .723), (.912, .79), (.88, .847), (.841, .899), (.823, .921)],
        [(.917, .283), (.905, .385), (.900, .443), (.903, .471), (.906, .507),
         (.915, .554), (.923, .593), (.907, .674),
         (.886, .753), (.851, .805), (.829, .852), (.80, .903), (.807, .956), (1, .985), (1, .28)],
    ),
    "rabbit": (
        [(.846, .541), (.869, .549), (.896, .563), (.922, .589), (.951, .616), (.975, .636)],
        [(.900, .455), (.900, .502), (.896, .555), (.903, .61), (.901, .644), (.884, .682), (1, .706), (1, .459)],
    ),
    "panda": (
        [(.881, .391), (.904, .402), (.924, .414), (.945, .427), (.968, .445), (.984, .446), (.996, .445)],
        [(.932, .331), (.934, .369), (.926, .416), (.932, .456), (.935, .470), (.923, .491), (.916, .510), (1, .527), (1, .334)],
    ),
    "panda-belly": (
        [(.877, .577), (.898, .585), (.919, .597), (.939, .614), (.960, .638), (.977, .650), (.998, .660)],
        [(.918, .539), (.911, .572), (.921, .606), (.918, .642), (.898, .677), (1, .711), (1, .538)],
    ),
    "otter": (
        [(.786, .411), (.824, .427), (.865, .468), (.907, .518), (.935, .568),
         (.944, .620), (.936, .679), (.918, .739), (.888, .799), (.852, .861), (.839, .874)],
        [(.804, .306), (.799, .351), (.793, .395), (.795, .446), (.787, .481), (.795, .507),
         (.826, .537), (.838, .690), (.818, .806), (.831, .893), (1, .901), (1, .287)],
    ),
    "red-panda": (
        [(.713, .277), (.773, .304), (.833, .349), (.889, .420), (.916, .508), (.919, .592),
         (.894, .680), (.850, .761), (.803, .824), (.755, .88), (.710, .915)],
        [(.724, .202), (.736, .27), (.737, .344), (.747, .399), (.767, .439), (.790, .49),
         (.802, .551), (.787, .643), (.758, .718), (.710, .789), (.671, .873), (.68, .99), (1, .99), (1, .185)],
    ),
    "raccoon": (
        [(.713, .339), (.769, .365), (.823, .406), (.876, .466), (.910, .539),
         (.918, .614), (.899, .679), (.87, .745), (.830, .803), (.795, .848), (.782, .857)],
        [(.725, .25), (.732, .314), (.735, .36), (.735, .42), (.733, .471), (.737, .487), (.771, .511),
         (.796, .557), (.797, .623), (.775, .687), (.744, .756), (.747, .904), (1, .92), (1, .22)],
    ),
}

ROOT = Path(__file__).resolve().parent
RUNTIME = ROOT.parent / "entry/src/main/resources/rawfile/cat"


def path_by_length(points, count):
    points = np.array(points, dtype=float)
    padded = np.concatenate([points[:1], points, points[-1:]])
    t = np.linspace(0, 1, 24, endpoint=False)[:, None]
    spans = []
    for i in range(len(points) - 1):
        a, b, c, d = padded[i:i + 4]
        spans.extend(.5 * ((2 * b) + (-a + c) * t +
                     (2 * a - 5 * b + 4 * c - d) * t**2 +
                     (-a + 3 * b - 3 * c + d) * t**3))
    spans = np.array([*spans, points[-1]])
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(spans, axis=0), axis=1))])
    at = np.linspace(0, arc[-1], count)
    return np.stack([np.interp(at, arc, spans[:, i]) for i in range(2)], axis=1), arc[-1]


def unwrap(image, points, length, radius):
    wide = max(96, round(length))
    samples, _ = path_by_length(points, wide)
    direction = np.gradient(samples, axis=0)
    direction /= np.linalg.norm(direction, axis=1)[:, None]
    normals = np.stack([-direction[:, 1], direction[:, 0]], axis=1)
    strip = samples[None, :, :] + np.linspace(-radius, radius, int(2 * radius) + 1)[:, None, None] * normals[None, :, :]
    x, y = strip[:, :, 0], strip[:, :, 1]
    w, h = image.size
    in_frame = (x >= 0) & (x < w) & (y >= 0) & (y < h)
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[:, :, None], (y - j)[:, :, None]
    pixels = np.asarray(image.convert("RGBa"), dtype=float)
    result = (1 - v) * ((1 - u) * pixels[j, i] + u * pixels[j, i + 1]) + v * (
        (1 - u) * pixels[j + 1, i] + u * pixels[j + 1, i + 1])
    result *= in_frame[:, :, None]
    return Image.frombytes("RGBa", (result.shape[1], result.shape[0]), np.rint(result).astype("uint8").tobytes()).convert("RGBA")


ROOT_FRINGE = {
    "dog": (.30, .21), "lion": (.27, .183), "tiger": (.25, .19),
    "tiger-white": (.12, .205), "tiger-belly": (.12, .254),
    "rabbit": (.66, .265), "panda": (.78, .225), "panda-belly": (.38, .205),
    "raccoon": (.28, .217),
}


def clean_tail_band(strip, name):
    """仅保留贴着尾巴中心线的毛缘，排除展开时误扫进来的腿或臀部。"""
    alpha = np.array(strip.getchannel("A"))
    middle = (strip.height - 1) / 2
    root = ROOT_FRINGE.get(name)
    rows = np.arange(strip.height)
    for index, column in enumerate(alpha.T):
        at = index / (strip.width - 1)
        transitions = np.diff(np.r_[False, column >= 26, False].astype(np.int8))
        runs = list(zip(np.flatnonzero(transitions == 1), np.flatnonzero(transitions == -1)))
        if not runs:
            continue
        start, end = min(runs, key=lambda run: max(run[0] - middle, middle - (run[1] - 1), 0))
        if at > .08 and max(start - middle, middle - (end - 1), 0) > strip.height * .13:
            column[:] = 0
            continue

        before = max((finish for _, finish in runs if finish <= start), default=0)
        after = min((begin for begin, _ in runs if begin >= end), default=strip.height)
        column[:max(0, start - 4, (before + start) // 2 if before else 0)] = 0
        column[min(strip.height, end + 4, (after + end) // 2):] = 0
        if root and at < root[0]:

            width = middle + root[1] * strip.height + 7 * min(1, (at / root[0]) ** 6)
            column[:] = np.rint(column * np.clip((width + 2 - rows) / 4, 0, 1))
    strip.putalpha(Image.fromarray(alpha))


def bake(name, anchors, cut):
    key = "animal-" + name
    source = ROOT / "animal-sources" / (key + ".png")
    if not source.is_file():
        source = source.with_suffix(".webp")
    art = Image.open(source).convert("RGBA")
    art.thumbnail((1050, 760), Image.Resampling.LANCZOS)
    w, h = art.size
    raw_alpha = art.getchannel("A")
    if source.suffix == ".png":

        raw_alpha = raw_alpha.point(lambda a: min(255, max(0, round((a - 12) * 255 / 243))))
        art.putalpha(raw_alpha)
    selection = Image.new("L", art.size)
    ImageDraw.Draw(selection).polygon([(round(x*w), round(y*h)) for x, y in cut], fill=255)
    body = art.copy()
    panda = name in ("panda", "panda-belly")
    seam_blur = 4.5 if panda else (2.5 if name == "rabbit" else 1.3)
    split = np.asarray(selection.filter(ImageFilter.GaussianBlur(seam_blur)), dtype=float) / 255
    alpha = np.asarray(raw_alpha)
    body.putalpha(Image.fromarray(np.rint(alpha * (1 - split)).astype("uint8")))
    moving = art.copy()


    root_overlap = 67 if panda else (45 if name == "rabbit" else 25)
    overlap = np.asarray(selection.filter(ImageFilter.MaxFilter(root_overlap)).filter(ImageFilter.GaussianBlur(1)), dtype=float) / 255
    moving.putalpha(Image.fromarray(np.rint(alpha * overlap).astype("uint8")))
    if panda:

        moving.save(RUNTIME / "tails" / (key + "-rest.webp"), "WEBP", quality=94, method=6)
    points = [(x*w,y*h) for x, y in anchors]
    count = 12 if name in ("rabbit", "panda", "panda-belly") else 31
    path, length = path_by_length(points, count)
    widths = {"dog": .078, "tiger": .068, "tiger-white": .068, "tiger-belly": .068,
              "lion": .074, "rabbit": .080, "panda": .070, "panda-belly": .072, "otter": .090}
    radius = round(w * widths.get(name, .144))
    strip = unwrap(moving, points, length, radius)
    clean_tail_band(strip, name)
    mask = body.getchannel("A").resize((128,64), Image.Resampling.BOX)
    bits = np.packbits(np.asarray(mask).ravel() > 55, bitorder="little")
    edges = []
    alpha = np.asarray(strip.getchannel("A"))
    for col in np.linspace(0, strip.width - 1, count):
        valid = np.flatnonzero(alpha[:, round(col)] >= 52)
        if valid.size:
            edges.append([round(2*valid[0]/(strip.height-1)-1, 4), round(2*valid[-1]/(strip.height-1)-1, 4)])
        else:
            edges.append([-.06, .06])
    metadata = {"radius": round(radius/w, 6),
                "path": np.round(path / np.array([w,h]), 6).tolist(),
                "edges": edges}
    if panda:
        metadata["fixedRoot"] = .28
    body.save(RUNTIME / "coats" / (key + ".webp"), "WEBP", quality=93, method=6)
    strip.save(RUNTIME / "tails" / (key + ".webp"), "WEBP", quality=94, method=6)
    print(key, body.size, strip.size, flush=True)
    return key, metadata, base64.b64encode(bits).decode("ascii")


def main():
    baked = [bake(name, *points) for name, points in TAILS.items()]
    (RUNTIME / "animal-tails.js").write_text(

        "const ANIMAL_TAILS = {\n" +
        ",\n".join(f"  '{key}': {json.dumps(data, separators=(',', ':'))}" for key, data, _ in baked) +
        "\n};\n", encoding="utf-8")
    (RUNTIME / "animal-masks.js").write_text(
        "Object.assign(COAT_MASKS, {\n" +
        ",\n".join(f"  '{key}': atob('{bits}')" for key, _, bits in baked) +
        "\n});\n", encoding="utf-8")


if __name__ == "__main__":
    main()
