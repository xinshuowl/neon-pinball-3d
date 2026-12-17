"""Export the collision surfaces in the supplied Open Cadet DAT, not its sprite rectangles.

All positions stay in engine units here. +X points to the player's left, +Y to
the apron, +Z above the deck. Only the renderer changes coordinate systems.
"""

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def records(path):
    b = path.read_bytes()
    offset = 183
    groups = []
    while offset < len(b):
        count = b[offset]
        offset += 1
        group = {"name": "", "id": len(groups), "short": {}, "float": {}}
        for _ in range(count):
            t = b[offset]
            offset += 1
            if t in (0, 2, 13):
                size = 0 if t == 13 else 2
            else:
                (size,) = struct.unpack_from("<I", b, offset)
                offset += 4
            if t == 3:
                group["name"] = b[offset : offset + size - 1].decode("latin1")
            if t == 1:
                _, w, h, x, y, _, _ = struct.unpack_from("<BhhhhIB", b, offset)
                group["sprite"] = (x, y, w, h)
            if t == 10:
                code, *a = struct.unpack_from(f"<{size // 2}h", b, offset)
                group["short"][code] = a
            if t == 11:
                a = struct.unpack_from(f"<{size // 4}f", b, offset)
                group["float"][int(a[0])] = list(a[1:])
                if group["name"] == "camera_info":
                    group["camera"] = a
            offset += size
        groups.append(group)
    assert offset == len(b)
    return groups


def pairs(values):
    return list(zip(values[::2], values[1::2]))


def build():
    groups = records(ROOT / "public/cadet-restored.dat")
    by_name = {g["name"]: g for g in groups if g["name"]}
    assembly = pairs(by_name["table_objects"]["short"][1025])
    models = []
    lamps = []
    circuits = {}
    ramps = []
    table = by_name["table"]
    x0, y0 = table["sprite"][:2]
    for kind, idx in assembly:
        obj = groups[idx]
        name = obj["name"]
        f = obj["float"]
        s = obj["short"]
        attributes = {key: vals[0] for key, vals in s.items() if vals}
        for vals in s.values():
            attributes.update(pairs(vals[1:]))
        field = 1 << attributes.get(602, 0)
        if 1027 in s:
            circuits[name] = [groups[i]["name"] for i in s[1027]]
        if name.startswith("lite") and name[4:].isdigit() and "sprite" in obj:
            x, y, w, h = obj["sprite"]
            lamps.append([x + w / 2 - x0, y + h / 2 - y0, int(name[4:])])
        if 1300 in f:
            n, *planes = f[1300]
            assert n * 13 == len(planes)
            triangles = []
            for j in range(0, len(planes), 13):
                a, b, c = planes[j : j + 3]
                triangles.append(
                    [(x, y, a * x + b * y + c) for x, y in pairs(planes[j + 3 : j + 9])]
                )
            ramps.append({"name": name, "triangles": triangles})
        if 600 not in f and 800 not in f:
            continue
        model = {
            "id": idx,
            "name": name or "wall" + str(idx),
            "kind": kind,
            "field": field,
        }
        if 601 in f:
            model["spawn"] = f[601][:2]
        if 800 in f:
            model["flip"] = [f[i][:3] for i in range(800, 803)]
        else:
            n, *pts = f[600]
            n = int(n)
            if n == 1:
                model["circle"] = pts[:3]
            else:
                model["points"] = pairs(pts[: 2 * n])
                assert len(model["points"]) == n
                if n > 2 and model["points"][0] == model["points"][-1]:
                    model["points"].pop()
        models.append(model)
    return {
        "camera": by_name["camera_info"]["camera"],
        "center": table["float"][700],
        "radius": by_name["ball"]["float"][500][0],
        "models": models,
        "lamps": lamps,
        "circuits": circuits,
        "ramps": ramps,
    }


def tidy(v):
    if isinstance(v, float):
        return round(v, 6)
    if isinstance(v, (list, tuple)):
        return [tidy(x) for x in v]
    if isinstance(v, dict):
        return {k: tidy(x) for k, x in v.items()}
    return v


if __name__ == "__main__":
    data = tidy(build())
    (ROOT / "public/flight-table.json").write_text(
        json.dumps(data, separators=(",", ":")) + "\n"
    )
    print(
        f"{len(data['models'])} colliders, {len(data['lamps'])} lamp sockets, {len(data['ramps'])} ramps"
    )
