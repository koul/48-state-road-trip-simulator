import concurrent.futures
import json

import numpy as np
import shapefile
from download import codes


def convert(st):
    f = shapefile.Reader("tiger/" + st + ".zip", encodingErrors="replace")
    out = open("tiger/" + st + ".bin", "wb")
    names = []
    n = 0
    for rec in f.iterShapeRecords():
        _, name, kind, typ = rec.record
        rank = (
            0
            if kind == "I"
            else 1
            if typ == "S1100"
            else 2
            if kind == "U"
            else 3
            if kind == "S"
            else 4
        )
        for part in (
            rec.shape.parts_points
            if hasattr(rec.shape, "parts_points")
            else [
                rec.shape.points[i:j]
                for i, j in zip(
                    rec.shape.parts, list(rec.shape.parts[1:]) + [len(rec.shape.points)]
                )
            ]
        ):
            if len(part) < 2:
                continue
            names.append(name)
            out.write(np.array([rank, len(part)], dtype="i4").tobytes())
            out.write(np.rint(np.asarray(part) * 1e6).astype("i4").tobytes())
            n += len(part)
    json.dump(names, open("tiger/" + st + ".json", "w"))
    print(st, n, flush=True)


if __name__ == "__main__":
    with concurrent.futures.ProcessPoolExecutor(2) as pool:
        list(pool.map(convert, codes))
