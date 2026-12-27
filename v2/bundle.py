import base64
import json
import os
import re

import numpy as np
import shapefile
import shapely
import shapely.geometry as sg

S = json.load(open("sites.json"))
D = json.loads(open("../data.js").read()[11:-1])
ab = [s[0] for s in D["states"][:48]]


def enc(a):
    return base64.b64encode(a.tobytes()).decode()


def border():
    # Quantized closed rings for point-in-state checks. Keep islands and holes.
    B = [[] for _ in ab]
    for rec in shapefile.Reader("tiger/US.zip").iterShapeRecords():
        name = rec.record["STUSPS"]
        if name not in ab:
            continue
        poly = sg.shape(rec.shape.__geo_interface__).simplify(0.00022)
        for part in shapely.get_parts(poly):
            for ring in [part.exterior, *part.interiors]:
                xy = np.rint(np.asarray(ring.coords) * 1e5).astype("<i4")
                if len(xy) < 4:
                    continue
                B[ab.index(name)].append(enc(xy))
    json.dump(B, open("boundary.json", "w"))


if not os.path.exists("boundary.json"):
    border()
B = json.load(open("boundary.json"))
sites = []
for rank, z, point, pair, ends in S:
    entry = []
    for st in pair:
        loc, name, _ = ends[st]
        name = (
            re.sub(r"^I- +", "I-", name)
            .replace("US Hwy ", "US-")
            .replace("State Rte ", "Route ")
        )
        entry.append([ab.index(st), name, *loc])
    sites.append([rank, *point, *entry])


def packed(name, unit):
    n = len(S) + 99
    a = np.fromfile(name + ".table", dtype="i4").reshape(n, n) / 10
    print(name, a.max(), np.sum(a == 0))
    assert a.max() / unit < 65535
    return enc(np.rint(a[np.tril_indices(n, -1)] / unit).astype("<u2"))


payload = dict(
    sites=sites, bounds=B, meters=packed("distance", 125), times=packed("time", 8)
)
open("../network.js", "w").write(
    "const NETWORK=" + json.dumps(payload, separators=(",", ":")) + ";"
)
