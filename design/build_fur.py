import argparse
import base64
import io
import math
from pathlib import Path
import zlib

import numpy as np
from PIL import Image, ImageFilter


LONG_HAIR = ("forest", "siberian", "ragdoll", "animal-dog", "animal-lion", "animal-panda", "animal-red-panda", "animal-raccoon")


def bake_coats(root, selected=()):
    out = root / "fur"
    out.mkdir(exist_ok=True)
    data = []

    def blur(a, r):
        return np.asarray(
            Image.fromarray(np.uint8(np.clip(a, 0, 255))).filter(
                ImageFilter.GaussianBlur(r)
            )
        ).astype("f")

    def sample(im, x, y):
        x = np.clip(x, 0, im.shape[1] - 1.001)
        y = np.clip(y, 0, im.shape[0] - 1.001)
        i = x.astype(int)
        j = y.astype(int)
        u = (x - i)[:, :, None]
        v = (y - j)[:, :, None]
        return ((1 - u) * im[j, i] + u * im[j, i + 1]) * (1 - v) + (
            (1 - u) * im[j + 1, i] + u * im[j + 1, i + 1]
        ) * v

    for path in sorted((root / "coats").glob("*.webp")):
        key = path.stem
        if selected and key not in selected:
            continue
        image = Image.open(path).convert("RGBA")
        image.thumbnail(
            (1024 if key == "forest" else 800, 700), Image.Resampling.LANCZOS
        )
        rgba = np.asarray(image)
        src = rgba[:, :, :3].astype("f")
        alpha = rgba[:, :, 3]
        h, w = alpha.shape
        long = key.startswith(LONG_HAIR)
        rng = np.random.default_rng(zlib.crc32(key.encode()))
        lum = src @ np.array([0.24, 0.61, 0.15], dtype="f")
        gy, gx = np.gradient(blur(lum, 0.8))
        norm = gx * gx + gy * gy + 1

        vcos = (blur((gy * gy - gx * gx) / norm * 125 + 128, 5) - 128) / 125
        vsin = (blur(-2 * gx * gy / norm * 125 + 128, 5) - 128) / 125
        aligned = np.zeros((h, w, 4), dtype="f")
        lifted = aligned.copy()
        anchors = bytearray()
        pitch = w / (76 if long else 85)
        cells = [
            (x, y)
            for y in np.arange(pitch / 2, h, pitch)
            for x in np.arange(pitch / 2, w, pitch)
        ]
        rng.shuffle(cells)
        for sx, sy in cells:
            cx = int(np.clip(sx + rng.uniform(-0.42, 0.42) * pitch, 0, w - 1))
            cy = int(np.clip(sy + rng.uniform(-0.42, 0.42) * pitch, 0, h - 1))
            if alpha[cy, cx] < 236:
                continue

            u = cx / w
            v = cy / h
            prior = math.atan2(np.clip((v - 0.47) * 3.3, -1.35, 1.35), 0.85)
            a = 0.5 * math.atan2(
                vsin[cy, cx] + 0.20 * math.sin(2 * prior),
                vcos[cy, cx] + 0.20 * math.cos(2 * prior),
            )
            if math.cos(a - prior) < 0:
                a += math.pi
            length = (
                w
                * (rng.uniform(0.020, 0.044) if long else rng.uniform(0.012, 0.027))
                * (0.67 if u < 0.16 else 1)
            )
            width = length * rng.uniform(0.14, 0.23)
            sweep = math.sin(
                cx / w * 31 + math.sin(cy / w * 23) * 1.5
            ) + 0.52 * math.sin(cy / w * 47 - cx / w * 11)
            sd = 1 if sweep + rng.uniform(-0.22, 0.22) > 0 else -1
            curve = rng.uniform(0.85, 1.15)
            if rng.random() < 0.66:
                color = np.clip(src[cy, cx], 0, 255).astype("uint8")
                anchors.extend(
                    [
                        round(u * 255),
                        round(v * 255),
                        round((a % (2 * np.pi)) / (2 * np.pi) * 255),
                        round(np.clip(length / w / 0.052, 0, 1) * 255),
                        *map(int, color),
                    ]
                )
            for target, raised in [(aligned, False), (lifted, True)]:
                dest = a + sd * (rng.uniform(0.51, 1.04) if raised else 0.13)
                if not raised:
                    dest = 0.42 * math.sin(a) * 1.4 + 0.21 * math.sin(prior)
                d = (math.cos(dest), math.sin(dest))
                n = (-d[1], d[0])
                q = (math.cos(a), math.sin(a))
                k = (-q[1], q[0])
                endx = cx + d[0] * length
                endy = cy + d[1] * length
                x0 = max(0, int(min(cx, endx) - 2 * width - 1))
                x1 = min(w, int(max(cx, endx) + 2 * width + 2))
                y0 = max(0, int(min(cy, endy) - 2 * width - 1))
                y1 = min(h, int(max(cy, endy) + 2 * width + 2))
                ys, xs = np.mgrid[y0:y1, x0:x1]
                dx = xs - cx
                dy = ys - cy
                t = (dx * d[0] + dy * d[1]) / length
                valid = (t >= 0) & (t < 1)
                t = np.clip(t, 0, 1)
                taper = 0.18 + 0.82 * (1.0 - t) ** 0.66
                drift = sd * width * (t * t) * curve
                cross = (dx * n[0] + dy * n[1] - drift) / (width * taper)
                envelope = (
                    np.clip((1 - np.abs(cross)) * 4.4, 0, 1)
                    * np.clip(t * 6, 0, 1)
                    * np.clip((1 - t) * 8, 0, 1)
                    * valid
                )
                source_l = t * length * (1.18 if raised else 0.85)
                source_w = cross * width * taper
                ox = cx + source_l * q[0] + source_w * k[0]
                oy = cy + source_l * q[1] + source_w * k[1]
                visibility = (
                    alpha[
                        np.int32(np.clip(oy, 0, h - 1)), np.int32(np.clip(ox, 0, w - 1))
                    ]
                    / 255
                )
                edge = np.clip((visibility - 0.9) * 10, 0, 1) * (
                    alpha[y0:y1, x0:x1] > 215
                )

                shade = (
                    (
                        0.059 * np.exp(-(((cross + 0.44) / 0.54) ** 2))
                        - 0.072 * np.exp(-(((cross - 0.59) / 0.42) ** 2))
                    )
                    if raised
                    else (0.025 * (0.5 - cross))
                )
                mix = envelope * edge
                destfield = target[y0:y1, x0:x1]
                destfield[:, :, 0] += (ox - xs) * mix
                destfield[:, :, 1] += (oy - ys) * mix
                destfield[:, :, 2] += shade * mix
                destfield[:, :, 3] += mix
        atlas = Image.new("RGBA", (w * 2, h))
        for j, layer in enumerate([aligned, lifted]):
            ys, xs = np.mgrid[0:h, 0:w]
            weight = layer[:, :, 3]

            denom = 0.66 + weight
            dx = layer[:, :, 0] / denom
            dy = layer[:, :, 1] / denom

            def smoothmap(field, sigma, limit):
                return (blur(field / limit * 90 + 128, sigma) - 128) * limit / 90

            sx = (
                0.08 * dx
                + 0.39 * smoothmap(dx, 2.2, 40)
                + 0.72 * smoothmap(dx, 4.3, 40)
            )
            sy = (
                0.08 * dy
                + 0.39 * smoothmap(dy, 2.2, 40)
                + 0.72 * smoothmap(dy, 4.3, 40)
            )
            warped = sample(src, xs + sx, ys + sy)
            visible = (
                alpha[
                    np.int32(np.clip(ys + sy, 0, h - 1)),
                    np.int32(np.clip(xs + sx, 0, w - 1)),
                ]
                / 255
            )
            blend = np.clip((visible - 0.80) * 5, 0, 1)[:, :, None]
            warped = src * (1 - blend) + warped * blend
            lighting = 0.60 * layer[:, :, 2] / denom
            warped = (
                warped * (1 + lighting[:, :, None])
                + np.maximum(lighting, 0)[:, :, None] * 16
            )
            tile = Image.fromarray(
                np.dstack((np.clip(warped, 0, 255).astype("uint8"), alpha))
            )
            atlas.paste(tile, (j * w, 0))
        atlas.save(out / (key + ".webp"), "WEBP", quality=83 if long else 80, method=5)
        data.append("  '" + key + "': '" + base64.b64encode(anchors).decode() + "'")
        print(key, len(anchors) // 7, flush=True)
    if selected:
        (root / "animal-fur-data.js").write_text(
            "Object.assign(CAT_FUR_ANCHORS, {\n"
            + ",\n".join(data)
            + "\n});\n"
        )
    else:
        (root / "fur-data.js").write_text(
            "const CAT_FUR_ANCHORS = {\n"
            + ",\n".join(data)
            + "\n};\n"
        )
        (root / "animal-fur-data.js").write_text("")


def bake_pixels(root, selected=()):
    out = root / "pixels"
    out.mkdir(exist_ok=True)
    for f in (root / "coats").glob("*.webp"):
        if selected and f.stem not in selected:
            continue
        raw = Image.open(f).convert("RGBA")
        w = min(
            raw.width,
            800 if f.stem.startswith(LONG_HAIR) else 660,
        )
        h = round(w * raw.height / raw.width)
        photo = raw.resize((w, h), Image.Resampling.LANCZOS)
        furs = (
            Image.open(root / "fur" / f.name)
            .convert("RGBA")
            .resize((w * 2, h), Image.Resampling.LANCZOS)
        )
        atlas = Image.new("RGBA", (3 * w, h))
        atlas.paste(photo, (0, 0))
        atlas.paste(furs, (w, 0))
        buf = io.BytesIO()
        atlas.save(buf, format="WEBP", quality=86, method=5)
        (out / (f.stem + ".js")).write_text(
            "CatRenderer.acceptPixels('"
            + f.stem
            + "','"
            + base64.b64encode(buf.getvalue()).decode()
            + "');\n"
        )
    print(sum(p.stat().st_size for p in out.glob("*.js")))


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "entry/src/main/resources/rawfile/cat"
    parser = argparse.ArgumentParser(description="生成毛发纹理、毛束锚点和像素数据")
    parser.add_argument("--animals", action="store_true", help="只更新猫以外的动物")
    selected = tuple(path.stem for path in (root / "coats").glob("animal-*.webp")) if parser.parse_args().animals else ()
    bake_coats(root, selected)
    bake_pixels(root, selected)
