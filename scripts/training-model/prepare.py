"""Bake the pinned DFKI MiR250 visual into a small, instancing-ready GLB.

See public/models/training-amr.txt for the upstream BSD-3-Clause notice.
Run in a scratch folder containing the original mir_250_base.stl. The mesh
uses ROS XYZ until the final conversion to glTF. Added details are in mm.
Build dependencies: numpy 2.6, trimesh 5.2.6, scipy 1.18.1, networkx 3.7,
fast-simplification 0.2.0, embreex 4.4.0.post1. No runtime dependency.
"""

import hashlib
import json
import struct
from pathlib import Path

import numpy as np
import trimesh as tm
from trimesh.ray.ray_pyembree import RayMeshIntersector

source = Path("mir_250_base.stl")
assert hashlib.sha256(source.read_bytes()).hexdigest() == (
    "4c9979fdf96bf03157b417a5858394bfe6bc2aff6ecb465619c52711033c96a4"
)
# Metallic, roughness, optional emissive factor. Geometry batches share one
# material each, with individual part finishes baked into linear COLOR_0.
finishes = {
    "Powdercoat": (0.29, 0.36, None),
    "Machined": (0.66, 0.32, None),
    "Rubber": (0.04, 0.67, None),
    "Optics": (0.42, 0.13, None),
    "Status": (0.11, 0.22, [0.008, 0.48, 1.0]),
}
parts = {key: [] for key in finishes}
silver, steel, graphite, black = "f4f4f3", "a2aaaf", "31363e", "181b20"
lens, cyan = "112e42", "38deff"


def add(mesh, finish, paint):
    parts[finish].append((mesh, paint))


def plate(center, size, paint, finish="Rubber", yaw=0):
    shape = tm.creation.box(extents=size)
    if yaw:
        shape.apply_transform(tm.transformations.rotation_matrix(yaw, [0, 0, 1]))
    add(shape.apply_translation(center), finish, paint)


def drum(center, radius, depth, paint, finish="Machined", axis="z", n=16):
    shape = tm.creation.cylinder(radius=radius, height=depth, sections=n)
    if axis != "z":
        normal = [0, 1, 0] if axis == "y" else [1, 0, 0]
        shape.apply_transform(tm.geometry.align_vectors([0, 0, 1], normal))
    add(shape.apply_translation(center), finish, paint)


# Independent simplification keeps shell gaps and small recessed details.
base = tm.load_mesh(source).apply_scale(1000)
shell = sorted(base.split(only_watertight=False), key=lambda m: -len(m.faces))
assert len(shell) == 21
budgets = [1030, 1030, 980, 940, 340, 330, 330, 330, 600, 330, 290, 95, 95, 95, 95]
for i, body in enumerate(shell[:20]):  # Last component is a detached zero-volume face.
    if i < len(budgets):
        body = body.simplify_quadric_decimation(face_count=budgets[i])
    if i == 2:
        # Close the one triangular gap below the left camera cassette.
        body.fill_holes()
    if i < 4:
        # Lower skirt, the middle recessed sensor belt, and upper fairing.
        centers = body.triangles_center
        band = np.select([centers[:, 2] < 176, centers[:, 2] < 216], [0, 1], default=2)
        for k, paint in enumerate([graphite, black, silver]):
            add(
                body.submesh([band == k], append=True, repair=False),
                "Powdercoat",
                paint,
            )
    elif i < 8:
        add(body, "Powdercoat", silver)
    elif i == 8:
        add(body, "Powdercoat", silver)
    elif i < 16:
        add(body, "Rubber", black)
    elif i < 18:
        add(body, "Machined", "edb54a")
    else:
        add(body, "Rubber", black)

# A dark rounded inset and a pale border around the original bolted deck.
ring = []
for i, (x, y) in enumerate([(322, 210), (-322, 210), (-322, -210), (322, -210)]):
    for a in np.linspace(i * np.pi / 2, (i + 1) * np.pi / 2, 7):
        ring.extend([[x + 32 * np.cos(a), y + 32 * np.sin(a), z] for z in (298, 300.5)])
add(tm.convex.convex_hull(np.array(ring)), "Powdercoat", "3f454d")
plate((0, 0, 155), (626, 404, 256), black)
for side in (-1, 1):
    # Drive wheels and casters use the URDF axle distances and tyre radii.
    drum((4.5, 201.5 * side, 100), 100, 38, black, "Rubber", "y", 28)
    drum((4.5, 221 * side, 100), 68, 4, steel, "Machined", "y", 20)
    for x in (265.5, -334.2):
        drum((x, 188 * side, 62.5), 62.5, 32, black, "Rubber", "y", 20)
        drum((x, 205 * side, 62.5), 37, 4, steel, "Machined", "y")
        plate((x, 207 * side, 103), (26, 7, 103), graphite, "Machined")

    # Paired diagonal laser scanner windows and polished trim.
    for height, radius, depth, color, mat in (
        (172, 48, 8, graphite, "Rubber"),
        (177.5, 46, 4, "ffc041", "Powdercoat"),
        (195, 45, 31, lens, "Optics"),
        (212, 46, 4, steel, "Machined"),
        (216, 47, 4, black, "Rubber"),
    ):
        drum((315 * side, 205 * side, height), radius, depth, color, mat, n=24)
    drum((315 * side, -205 * side, 195), 43, 48, graphite, "Rubber")
    drum((315 * side, -205 * side, 197), 44, 9, black, "Optics")

    # Camera cassette, lens, LED and rear service controls.
    plate((386, 163 * side, 247), (12, 90, 28), black)
    for y in (138, 185):
        drum((393, y * side, 247), 9, 3, steel, axis="x")
        drum((395, y * side, 247), 7, 2, lens, "Optics", "x")
        drum((396.2, y * side, 247), 3.5, 1, "3384b4", "Optics", "x")
    plate((394, 161 * side, 247), (3, 10, 3), cyan, "Status")
    drum((-380, 141 * side, 248), 18, 17, "eab441", "Powdercoat", "x")
    drum((-392, 141 * side, 248), 13, 9, "cb2522", "Powdercoat", "x")

    # Side seals, finned intake, and support frame.
    plate((0, 263 * side, 212), (382, 10, 16), black)
    for x in (-147, -74, 0, 74, 147):
        plate((x, 269 * side, 216), (68, 3, 7), cyan, "Status")
    for end in (-1, 1):
        # Smoke-tinted corner visors and the segmented light band.
        drum((349 * end, 239 * side, 247), 48, 45, "171b24", "Optics", n=28)
        plate((270 * end, 279 * side, 216), (126, 4, 7), cyan, "Status")
        plate((389 * end, 166 * side, 216), (4, 110, 7), cyan, "Status")
        for step in range(5):
            angle = (step + 0.5) * np.pi / 10
            plate(
                (
                    (337 + 52 * np.cos(angle)) * end,
                    (227 + 52 * np.sin(angle)) * side,
                    216,
                ),
                (4, 16.5, 7),
                cyan,
                "Status",
                angle * end * side,
            )

    plate((0, 269 * side, 97), (235, 9, 55), black)
    for x in range(-98, 99, 14):
        plate((x, 274 * side, 97), (6, 3, 40), "475568", "Machined")
    for x in (-273, 273):
        plate((x, 220 * side, 103), (122, 18, 111), graphite, "Powdercoat")
        plate((x, 230 * side, 97), (86, 3, 26), black)
        for xx in (-27, 27):
            drum((x + xx, 232 * side, 97), 6, 2, steel, axis="y", n=8)

    # Recessed deck connectors and fasteners in source mounting apertures.
    ports = (
        [(123.5, 13), (156, 16.5), (192, 16.5)] if side > 0 else [(130, 16), (177, 16)]
    )
    for x, r in ports:
        drum((x, 134.5 * side, 301), r, 4, steel)
        drum((x, 134.5 * side, 303), r - 2, 1, black, "Rubber")
        drum((x, 134.5 * side, 303.5), r - 6, 1, graphite, "Machined", n=6)
    for x in (-235, 235):
        drum((x, 145 * side, 300), 9, 2, steel, n=12)
        drum((x, 145 * side, 301), 5.3, 1, black, "Rubber", n=6)
    for x in (-302, 302):
        for y in (70, 213):
            drum((x, y * side, 300.7), 5.5, 1.5, graphite, "Rubber", n=8)
            drum((x, y * side, 301.5), 3.7, 1, silver, n=6)
    # Anti-slip pads, directional markers and safety striping.
    plate((0, 215 * side, 301), (506, 30, 3), black)
    for x in range(-229, 230, 32):
        plate((x, 215 * side, 302.6), (2, 28, 1), graphite)
    for x, color in [(309, silver), (333, "05aaff")]:
        plate((x, 18 * side, 300.8), (43, 13, 1.4), color, "Powdercoat", -side * 1.02)
    for x in (-328, 301):
        for offset in range(3):
            plate((x + 12 * offset, side * 184, 300.7), (6, 27, 1), steel, yaw=0.47)

# Flush front panel, proximity sensor and four recessed status markers.
plate((377, 0, 251), (12, 115, 24), graphite, yaw=0)
plate((384, 0, 251), (4, 101, 18), lens, "Optics")
for y in (-32, -18, 18, 32):
    plate((387, y, 251), (2, 6, 4), cyan, "Status")
drum((387, 0, 251), 7, 3, steel, axis="x")
drum((389, 0, 251), 5, 2, lens, "Optics", "x")
for y in (-62, 0, 62):
    plate((385, y, 216), (5, 56, 7), cyan, "Status")
plate((-156, 0, 301), (123, 85, 2), graphite)
plate((-156, 0, 302.3), (110, 75, 1), steel, "Machined")
for y in range(-25, 26, 10):
    plate((-156, y, 303), (86, 5, 1), black)
plate((-375, 0, 243), (8, 132, 43), black)
for i in range(7):
    plate(
        (-380, -48 + 16 * i, 244),
        (4, 12, 6),
        cyan if i < 5 else steel,
        "Status" if i < 5 else "Rubber",
    )

# Bake short-range occlusion before building one indexed batch per finish.
combined = tm.util.concatenate([m for group in parts.values() for m, _ in group])
ray = RayMeshIntersector(combined)
random = np.random.default_rng(250)


def bake(vertices, normals):
    origins = vertices + normals * 0.32
    occlusion = np.zeros(len(vertices))
    for _ in range(32):
        directions = tm.unitize(tm.unitize(random.normal(size=normals.shape)) + normals)
        hit, ix, _ = ray.intersects_location(origins, directions, multiple_hits=False)
        distances = np.linalg.norm(origins[ix] - hit, axis=1)
        occlusion[ix] += np.maximum(0, 1 - distances / 78)
    # Very long roof triangles touch recessed mounting holes. Vertex AO from
    # the hole would otherwise project a false dark patch across the lid.
    occlusion[(normals[:, 2] > 0.97) & (vertices[:, 2] > 299)] = 0
    return np.maximum(0.48, 1 - occlusion / 32 * 0.75)[:, None]


doc = {
    "asset": {
        "version": "2.0",
        "generator": "MAPF-RL / MiR250",
        "copyright": "2018-2026 Martin Günther (DFKI GmbH) and contributors. BSD-3-Clause. See training-amr.txt.",
    },
    "scene": 0,
    "scenes": [{"nodes": list(range(len(parts)))}],
    "materials": [],
    "meshes": [],
    "nodes": [],
    "accessors": [],
    "bufferViews": [],
}
blob = bytearray()


def accessor(values, name, ctype, dtype):
    array = np.ascontiguousarray(values, dtype=dtype)
    item = {
        "bufferView": len(doc["bufferViews"]),
        "componentType": ctype,
        "count": len(array),
        "type": name,
    }
    if ctype == 5121:
        item["normalized"] = True
    if ctype == 5126:
        item.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
    doc["bufferViews"].append(
        {
            "buffer": 0,
            "target": 34963 if ctype == 5123 else 34962,
            "byteOffset": len(blob),
            "byteLength": array.nbytes,
        }
    )
    blob.extend(array.tobytes())
    blob.extend(b"\0" * (-len(blob) % 4))
    doc["accessors"].append(item)
    return len(doc["accessors"]) - 1


def gltf_axes(array):
    return array[:, [0, 2, 1]] * [1, 1, -1]


scale = np.array([0.8, 0.58, 0.30]) / np.array(
    [*combined.extents[:2], combined.bounds[1, 2]]
)
offset = np.array([*combined.bounds.mean(axis=0)[:2], 0])
for i, (name, meshes) in enumerate(parts.items()):
    metal, roughness, emission = finishes[name]
    doc["materials"].append(
        {
            "name": name,
            "pbrMetallicRoughness": {
                "metallicFactor": metal,
                "roughnessFactor": roughness,
            },
            "emissiveFactor": emission or [0, 0, 0],
        }
    )
    colors, geometry = [], []
    for m, paint in meshes:
        m.update_faces(m.nondegenerate_faces())
        m.remove_unreferenced_vertices()
        m = tm.graph.smooth_shade(m, angle=0.61, facet_minarea=None)
        geometry.append(m)
        value = np.array(list(bytes.fromhex(paint))) / 255
        colors.extend(
            [np.where(value < 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)]
            * len(m.vertices)
        )
    batch = tm.util.concatenate(geometry)
    vertices, normals = batch.vertices, batch.vertex_normals
    colors = np.array(colors) * (1 if emission else bake(vertices, normals))
    colors = np.column_stack((colors, np.ones(len(colors))))
    attributes = {
        "POSITION": accessor(
            gltf_axes((vertices - offset) * scale), "VEC3", 5126, "<f4"
        ),
        "NORMAL": accessor(gltf_axes(tm.unitize(normals / scale)), "VEC3", 5126, "<f4"),
        "COLOR_0": accessor(np.rint(colors * 255), "VEC4", 5121, "u1"),
    }
    assert batch.faces.max() < 65535
    indices = accessor(batch.faces.flatten(), "SCALAR", 5123, "<u2")
    doc["meshes"].append(
        {
            "name": name,
            "primitives": [
                {"attributes": attributes, "indices": indices, "material": i}
            ],
        }
    )
    doc["nodes"].append({"name": name, "mesh": i})
    print(name, len(batch.vertices), len(batch.faces))

doc["buffers"] = [{"byteLength": len(blob)}]
header = json.dumps(doc, separators=(",", ":")).encode()
header += b" " * (-len(header) % 4)
out = (
    struct.pack("<4sII", b"glTF", 2, 28 + len(header) + len(blob))
    + struct.pack("<I4s", len(header), b"JSON")
    + header
    + struct.pack("<I4s", len(blob), b"BIN\0")
    + blob
)
Path("training-amr.glb").write_bytes(out)
print(len(out), "bytes", len(combined.faces), "triangles")
