"""Bake the CC0 MakeHuman base and body targets for the static INK ATLAS viewer."""
from collections import defaultdict
from pathlib import Path
import json
import struct
import sys
import numpy as np

source, output = map(Path, sys.argv[1:])
output.mkdir(exist_ok=True, parents=True)
vertices = []
faces = defaultdict(list)
for line in (source / "base.obj").read_text().splitlines():
    parts = line.split()
    if not parts:
        continue
    if parts[0] == "v":
        vertices.append([float(value) for value in parts[1:4]])
    elif parts[0] == "g":
        group = parts[1]
    elif parts[0] == "f":
        faces[group].append([int(token.split("/")[0]) - 1 for token in parts[1:]])
base = np.array(vertices)
body_vertices = {i for face in faces["body"] for i in face}
eye_groups = ("helper-l-eye", "helper-r-eye")
triangles = {
    group: np.array([(face[0], face[i], face[i + 1]) for face in faces[group]
                     for i in range(1, len(face) - 1)])
    for group in ("body", *eye_groups)
}

def load_target(name, weight):
    for line in (source / (name + ".target")).read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            index, *delta = line.split()
            yield int(index), np.array(delta, dtype=float) * weight

def shape_anatomy(points, height, female):
    """Model soft anatomical landmarks without embossing lines onto the skin."""
    x = np.abs(points[:, 0])
    y = (points[:, 1] - .17) / height
    z = points[:, 2].copy()

    def contour(cx, cy, sx, sy):
        distance = ((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2
        return np.exp(-distance) * np.clip(1 - distance / 9, 0, 1)

    front = np.clip((z - .025) / .15, 0, 1)
    back = np.clip((-z - .032) / .14, 0, 1)
    strength = .68 if female else 1.0

    # Deltoids and collarbones on both models. Male pectorals and abdominal definition
    # stay shallow enough for the decal projection to follow the same continuous surface.
    collarbone = contour(.155, .803, .108, .011)
    sternum = contour(0, .764, .028, .035)
    pectoral = contour(.171, .773, .096, .024)
    oblique = contour(.158, .649, .045, .058)
    abdomen = sum(contour(.064, level, .046, .019) for level in (.682, .645, .609))
    points[:, 2] += front * (
        .011 * collarbone + .009 * oblique
        + (0 if female else .025 * pectoral - .009 * sternum + .013 * abdomen)
    )

    # Two scapular planes and a shallow spinal channel follow the back curvature.
    shoulder_blade = contour(.157, .766, .089, .043)
    latissimus = contour(.187, .699, .072, .054)
    spinal_channel = contour(0, .707, .032, .100)
    calf = contour(.298 if female else .324, .211, .088, .058)
    points[:, 2] -= back * strength * (
        .022 * shoulder_blade + .017 * latissimus - .018 * spinal_channel + .016 * calf
    )

    shoulder = contour(.350 if female else .397, .811, .075, .028)
    points[:, 0] += np.sign(points[:, 0]) * shoulder * (.013 if female else .022)


# Horizontal slices from the reference views, normalized to model height.
# Front and back guide width. Both side profiles guide depth.
PROFILE_HEIGHT = np.array([.47, .51, .54, .58, .61, .64, .67, .71, .75, .79, .82, .86, .89, .93])
REFERENCE_PROFILES = {
    "female": (
        [1, 1.02, 1, .97, .94, .95, .87, .94, .96, .94, .93, 1.02, .95, 1],
        [1, .96, .96, 1.02, 1.06, 1.10, 1.10, 1.02, 1.02, 1.01, 1.01, .92, .94, 1],
        [.025, .028, .044, .096, .112, .123, .124, .118, .089, .040, .021, .056, .132, .1],
        [.36, .28, .33, .43],
    ),
    "male": (
        [1, .98, 1, .98, .93, .97, .96, .99, 1.03, .94, .93, .96, .96, 1],
        [1, 1.15, 1.12, 1.06, 1.09, 1.13, 1.08, 1.06, 1.02, .96, 1, .95, .94, 1],
        [.025, .030, .035, .069, .089, .078, .069, .056, .053, .029, .019, .071, .132, .1],
        [.37, .33, .38, .47],
    ),
}


def fit_reference(points, height, model):
    width, depth, centers, torso_edges = map(np.asarray, REFERENCE_PROFILES[model])
    level = (points[:, 1] - .17) / height
    # Ease between measurements to avoid ridges in the silhouette.
    segment = np.clip(np.searchsorted(PROFILE_HEIGHT, level) - 1,
                      0, len(PROFILE_HEIGHT) - 2)
    start = PROFILE_HEIGHT[segment]
    end = PROFILE_HEIGHT[segment + 1]
    t = np.clip((level - start) / (end - start), 0, 1)
    t = t * t * (3 - 2 * t)

    def sample(values):
        return values[segment] + (values[segment + 1] - values[segment]) * t

    # Gradually release the adjustment into the arms at the shoulder joint.
    edge = np.interp(level, [.54, .67, .73, .82], torso_edges)
    torso = np.clip((edge + .10 - np.abs(points[:, 0])) / .10, 0, 1)
    influence = torso * torso * (3 - 2 * torso)
    points[:, 0] *= 1 + (sample(width) - 1) * influence
    center = sample(centers)
    points[:, 2] += (points[:, 2] - center) * (sample(depth) - 1) * influence


def bake(model):
    female = model == "female"
    points = base.copy()
    for target, weight in ((model, 1.0), (model + "-athletic", .86 if female else .72)):
        for index, delta in load_target(target, weight):
            points[index] += delta

    def joint(name):
        indices = sorted({i for f in faces["joint-" + name] for i in f})
        return points[indices].mean(0)

    body_points = points[sorted(body_vertices)]
    bottom, top = body_points[:, 1].min(), body_points[:, 1].max()
    points[:, 1] -= bottom
    variant_height = 3.16 if female else 3.28
    points *= variant_height / (top - bottom)
    points[:, 1] += .17

    # Rotate upper limbs down gently around the shoulder. Preserve fingers and smooth armpit attachment.
    for side, sign in (("l", 1), ("r", -1)):
        pivot = joint(side + "-shoulder")
        outward = sign * (points[:, 0] - pivot[0])
        above_hip = points[:, 1] > 1.72
        influence = np.where(above_hip, np.clip((outward + .025) / .27, 0, 1), 0)
        influence = influence * influence * (3 - 2 * influence)
        theta = (-.23 if female else -.22) * influence
        dy = points[:, 1] - pivot[1]
        points[:, 0] = pivot[0] + sign * (outward * np.cos(theta) - dy * np.sin(theta))
        points[:, 1] = pivot[1] + outward * np.sin(theta) + dy * np.cos(theta)
        # Match the full-front reference arm span while leaving the torso intact.
        points[:, 0] -= sign * np.maximum(outward, 0) * influence * (.033 if female else .012)

    shape_anatomy(points, variant_height, female)
    fit_reference(points, variant_height, model)

    normals = np.zeros_like(points)
    for tris in triangles.values():
        a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
        area_normals = np.cross(b - a, c - a)
        for i in range(3):
            np.add.at(normals, tris[:, i], area_normals)
    norm = np.linalg.norm(normals, axis=1)
    normals /= np.where(norm > 0, norm, 1)[:, None]

    # Analytic garment edges are clipped through triangles for smooth hems.
    x = abs(points[:, 0])
    y = (points[:, 1] - .17) / variant_height
    z = points[:, 2]
    hem = .429 if female else .413
    shorts = np.minimum.reduce([y - hem - .022 * x, .562 - .029 * x - y, .63 - x])
    if female:
        front = np.clip((z + .04) / .35, 0, 1)
        neckline = .765 - .025 * front
        band = np.minimum.reduce([y - .685, neckline - y, .285 - x])
        straps = np.minimum.reduce([y - .72, .845 - y, x - .142, .229 - x])
        back_panel = np.minimum.reduce([y - .697, .844 - y, .105 + 2.3 * (y - .778) ** 2 - x])
        bra = np.maximum(band, np.where(z > -.015, straps, np.maximum(straps, back_panel)))
    else:
        bra = np.full(len(points), -1.0)
    clothes = np.maximum(shorts, bra)
    front_scalp = np.clip((z + .04) / .32, 0, 1)
    temple = .028 * np.clip((x - .135) / .085, 0, 1)
    sweep = .010 * np.tanh((points[:, 0] + .028) / .082) * front_scalp
    hairline = (.898 if female else .908) + .049 * front_scalp + temple + sweep
    hair = y - hairline

    packed = []
    nodes = {}
    groups = [[] for _ in range(5)]  # Skin, charcoal clothing, hair, sclera and irises.
    def node(index):
        if index not in nodes:
            nodes[index] = len(packed)
            packed.append((*points[index], *normals[index]))
        return nodes[index]

    def cut(a, b, field, key):
        edge = (key, min(a, b), max(a, b))
        if edge not in nodes:
            t = field[a] / (field[a] - field[b])
            point = points[a] + (points[b] - points[a]) * t
            normal = normals[a] + (normals[b] - normals[a]) * t
            normal /= max(np.linalg.norm(normal), 1e-8)
            nodes[edge] = len(packed)
            packed.append((*point, *normal))
        return nodes[edge]

    def emit(tri, field, key, positive, destination):
        polygon = []
        for a, b in zip(tri, (tri[1], tri[2], tri[0])):
            a_inside = (field[a] >= 0) == positive
            b_inside = (field[b] >= 0) == positive
            if a_inside:
                polygon.append(node(a))
            if a_inside != b_inside:
                polygon.append(cut(a, b, field, key))
        for i in range(1, len(polygon) - 1):
            destination.extend((polygon[0], polygon[i], polygon[i + 1]))

    for tri in triangles["body"]:
        if np.any(clothes[tri] >= 0):
            emit(tri, clothes, "clothes", True, groups[1])
            emit(tri, clothes, "clothes", False, groups[0])
        elif np.any(hair[tri] >= 0):
            emit(tri, hair, "hair", True, groups[2])
            emit(tri, hair, "hair", False, groups[0])
        else:
            groups[0].extend(map(node, tri))

    for group in eye_groups:
        indices = np.unique(triangles[group])
        eye = points[indices]
        iris = points[:, 2] - (eye[:, 2].max() - .008)
        for tri in triangles[group]:
            emit(tri, iris, group, True, groups[4])
            emit(tri, iris, group, False, groups[3])

    def mid(first, second, t=.5):
        a, b = joint("l-" + first), joint("l-" + second)
        return list(np.round(a + (b - a) * t, 5))

    regions = {
        "arm": mid("elbow", "hand", .48),
        "upper": mid("shoulder", "elbow", .35),
        "calf": mid("knee", "ankle", .34),
        "back": [.17 if female else 0, round(.17 + variant_height * (.656 if female else .742), 5), 0],
    }
    positions = {
        "shoulder": (.31 if female else .35, .813),
        "chest": (.086 if female else .16, .789),
        "ribs": (.20 if female else .22, .635),
        "lowerBack": (.08, .602),
        "thigh": (.245 if female else .265, .384),
        "ankle": (.39 if female else .42, .098),
    }
    for region, (x, proportion) in positions.items():
        regions[region] = [x, round(.17 + variant_height * proportion, 5), 0]
    x, y, z = regions["arm"]
    regions["wrist"] = [round(x + .082, 5), round(y - .125, 5), z]
    counts = [len(indices) for indices in groups]
    assert len(packed) < 65536 and counts[0] > 0
    indices = np.array([i for group in groups for i in group], dtype="<u2")
    blob = struct.pack("<6I", len(packed), *counts) + np.array(packed, dtype="<f4").tobytes() + indices.tobytes()
    (output / (model + ".bin")).write_bytes(blob)
    return regions

regions = {model: bake(model) for model in ("female", "male")}
(output / "regions.json").write_text(json.dumps(regions, separators=(",", ":")) + "\n")
