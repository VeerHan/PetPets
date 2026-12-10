from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import math

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "entry/src/main/resources/rawfile/cat"
SKIN = ((1.13, .82), (1, 1), (.86, 1.12), (.67, 1.18), (.49, 1.19))
SLEEVE = ((0, 0, 1, 1), (.9, 49, .95, .72), (1, 335, 2.1, .84), (.75, 158, 1.15, .65))
LUMA = np.tile([.213, .715, .072], (3, 1))
SEPIA = np.array([[.393, .769, .189], [.349, .686, .168], [.272, .534, .131]])
HUE_SINE = np.array([[-.213, -.715, .928], [.143, .140, -.283], [-.787, .715, .072]])
IDENTITY = np.eye(3)


def saturation(value):
    return LUMA + value * (IDENTITY - LUMA)


def sleeve_matrix(sepia, degrees, chroma, brightness):
    angle = math.radians(degrees)
    hue = LUMA + math.cos(angle) * (IDENTITY - LUMA) + math.sin(angle) * HUE_SINE
    paper = IDENTITY + sepia * (SEPIA - IDENTITY)
    return brightness * saturation(chroma) @ hue @ paper


def make_pose(pose, seam):
    base = Image.open(ROOT / f"hand-{pose}.webp").convert("RGBA")
    limit = 680 if pose == "open" else 520
    base.thumbnail((limit, 2000), Image.Resampling.LANCZOS)
    rgba = np.asarray(base)
    rgb = rgba[:, :, :3].astype(np.float32)
    x = np.arange(base.width) / base.width
    line = ((1 - x) * seam[0] + x * seam[1]) * base.height
    cuff = np.clip((np.arange(base.height)[:, None] - line + 1) / 2, 0, 1)[:, :, None]
    skin = [np.clip(rgb @ saturation(chroma).T * light, 0, 255) for light, chroma in SKIN]
    cloth = [np.clip(rgb @ sleeve_matrix(*value).T, 0, 255) for value in SLEEVE]
    return rgba, cuff, skin, cloth


def bake():
    out = ROOT / "outfits"
    out.mkdir(exist_ok=True)
    poses = {"open": make_pose("open", (.596, .504)), "grip": make_pose("grip", (.366, .368))}

    def save(job):
        pose, tone, sleeve = job
        rgba, cuff, skin, cloth = poses[pose]
        mixed = np.rint(skin[tone] * (1 - cuff) + cloth[sleeve] * cuff).astype(np.uint8)
        result = np.dstack((mixed, rgba[:, :, 3]))
        Image.fromarray(result).save(out / f"hand-{pose}-{tone}-{sleeve}.webp", quality=90, method=5)

    jobs = [(pose, tone, sleeve) for pose in poses for tone in range(len(SKIN))
            for sleeve in range(len(SLEEVE)) if (tone, sleeve) != (1, 0)]
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(save, jobs))
    print(f"{len(jobs)} 张透明衣袖组合")


if __name__ == "__main__":
    bake()
