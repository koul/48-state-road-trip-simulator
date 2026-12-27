import json
from collections import Counter, defaultdict

import numpy as np
import shapefile
import shapely
import shapely.geometry as sg
from download import codes
from scipy.sparse import csgraph, csr_matrix
from scipy.spatial import cKDTree

sts = sorted(codes)
xy = np.loadtxt("vertices") / 1e6
a, b, d, s, r, k = np.loadtxt("edges").astype(int).T
d = d / 10


def matrix(a, b, c):
    x = np.minimum(a, b)
    y = np.maximum(a, b)
    sort = np.lexsort((c, y, x))
    z = np.r_[True, (np.diff(x[sort]) != 0) | (np.diff(y[sort]) != 0)]
    i = sort[z]
    A = csr_matrix((c[i], (x[i], y[i])), shape=(len(xy),) * 2)
    return A + A.T


A = matrix(a, b, d)
nc, comp = csgraph.connected_components(A)
print(len(xy), len(a), nc, Counter(comp).most_common(5), flush=True)
largest = np.bincount(comp).argmax()
hi = np.zeros(len(xy), int)
lo = np.full(len(xy), 999)
for x in [a, b]:
    np.maximum.at(hi, x, s)
    np.minimum.at(lo, x, s)
shared = np.where(hi > lo)[0]
print(
    "shared",
    len(shared),
    Counter(sts[i] + "-" + sts[j] for i, j in zip(lo[shared], hi[shared])).most_common(
        20
    ),
)
shapes = {
    x.record["STUSPS"]: sg.shape(x.shape.__geo_interface__)
    for x in shapefile.Reader("tiger/US.zip").iterShapeRecords()
    if x.record["STUSPS"] in sts
}
for poly in shapes.values():
    shapely.prepare(poly)
roads = defaultdict(list)
names = {}
candidates = []
for st in sts:
    names[st] = json.load(open("tiger/" + st + ".json"))
for i in np.flatnonzero(((hi[a] > lo[a]) | (hi[b] > lo[b]))):
    for z, w in [(a[i], b[i]), (b[i], a[i])]:
        if hi[z] > lo[z] and comp[z] == largest:
            roads[z].append((k[i], sts[s[i]], r[i], w))
# Walk along the actual feature from each shared vertex to a point inside each state.
wanted = defaultdict(set)
for z, links in roads.items():
    for rank, st, rid, w in links:
        wanted[st].add(rid)
lines = {}
for st in sorted(wanted):
    with open("tiger/" + st + ".bin", "rb") as f:
        for i in range(len(names[st])):
            rank, n = np.fromfile(f, dtype="i4", count=2)
            if i not in wanted[st]:
                f.seek(n * 8, 1)
                continue
            lines[st, i] = np.fromfile(f, dtype="i4", count=2 * n).reshape(-1, 2) / 1e6


def inside(st, point):
    return shapely.contains_xy(shapes[st], *point)


for z, links in roads.items():
    ends = {}
    for rank, st, rid, w in sorted(set(links)):
        if st in ends or st == "DC":
            continue
        line = lines[st, rid]
        start = np.flatnonzero((line == xy[z]).all(axis=1))[0]
        finish = np.flatnonzero((line == xy[w]).all(axis=1))[0]
        leg = line[start:] if finish > start else line[: start + 1][::-1]
        lengths = np.r_[
            0,
            np.cumsum(
                np.linalg.norm(
                    np.diff(leg, axis=0)
                    * [111200 * np.cos(np.deg2rad(xy[z, 1])), 111200],
                    axis=1,
                )
            ),
        ]
        if lengths[-1] < 80:
            continue

        def at(d):
            return [round(float(np.interp(d, lengths, leg[:, j])), 6) for j in range(2)]

        point = at(360)
        if not inside(st, point) or not inside(st, at(64)):
            continue
        if shapely.distance(shapes[st].boundary, sg.Point(point)) < 0.0004:
            continue
        ends[st] = [point, names[st][rid] or "State line", int(rank)]
    if len(ends) != 2:
        continue
    pair = sorted(ends)
    candidates.append(
        [max(x[2] for x in ends.values()), int(z), xy[z].tolist(), pair, ends]
    )
print(
    len(candidates),
    "sites",
    Counter(st for row in candidates for st in row[3]),
    flush=True,
)
# Merge divided lanes and closely spaced roads, preferring controlled access.
selected = []
for cand in sorted(candidates):
    rank, z, (x, y), pair, ends = cand
    if any(
        pair == row[3] and (x - row[2][0]) ** 2 * 0.62 + (y - row[2][1]) ** 2 < 0.006**2
        for row in selected
    ):
        continue
    selected.append(cand)
print(len(selected), "clusters", len(set(tuple(x[3]) for x in selected)), flush=True)
json.dump(selected, open("sites.json", "w"))
indices = [row[1] for row in selected]
# Include the original checkpoint nodes so a locked start works anywhere.
locations = [list(map(float, line.split()[1:3][::-1])) for line in open("expanded")]
valid = np.flatnonzero(comp == largest)
near = valid[cKDTree(xy[valid]).query(locations)[1]]
ids = np.r_[indices, near].astype(np.int32)
ids.tofile("sources.bin")
# approximate highway travel for screening only
for metric, weight in [
    ("distance", d),
    ("time", d * 3.6 / np.array([108, 96, 84, 73, 55])[k]),
]:
    graph = matrix(a, b, np.maximum(weight, 0.1))
    with open(metric + ".bin", "wb") as f:
        for block in [
            [len(xy), len(ids), graph.nnz],
            graph.indptr,
            graph.indices,
            np.maximum(1, np.rint(graph.data * 10)),
        ]:
            np.asarray(block, dtype="i4").tofile(f)
