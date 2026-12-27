# Rebuilding the V2 screening network

Publishing the app does not require this step. The scripts rebuild network.js. The OSRM baseline, cached routes and visual assets are supplied separately in the package.

Run from the extracted project root on Linux with Python 3.11+, Node 20+, curl and g++ with OpenMP. Allow several GB of disk and memory. Run in a clean copy to preserve the packaged snapshot.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r v2/requirements.txt
bash v2/build.sh
```

The build downloads the 2024 US Census TIGER/Line primary and secondary roads for 48 states and DC and the 2024 state polygons. Intermediate files stay in build/. Run the packaged regression tests separately with `node v2/tests.cjs`. Run `python3 v2/package.py` to regenerate the HTML and GitHub archive after editing.

## Data path

- read.py reads each road feature. graph.cpp merges exact shared vertices, compresses chains, and computes approximate lengths on an undirected graph. It preserves feature endpoints, junctions and shared border vertices.
- extract.py looks on the largest component for roads shared between state files. It walks up to 360 m along each side of the feature and checks the state polygons. It requires a second sample inside the same state and a buffer from the border. Candidates less than roughly 670 m apart on the same border are clustered, favoring higher-class roads. Minor streets, ramps, private access, roads without shared geometry and some crossings near complex boundaries can be absent.
- The screening graph uses 108, 96, 84, 73 and 55 km/h respectively for interstates, remaining primary routes, US routes, state routes and other roads. It approximates both directions equally. matrix.cpp runs Dijkstra searches for distance and time separately, with the original 99 anchors included to support locked starts. bundle.py packs the symmetric tables at 125 m or 8 s resolution. It also simplifies state polygons at 0.00022 degrees. The candidate points on either side share a graph node for screening.
- crossings.js spreads initial samples over each border, then evaluates up to 6, 18 and finally all available sites per state. It combines dynamic programming for checkpoint selection with order changes and a focused final search. Round trips keep the baseline starting location fixed. coverage.js audits route geometry and tests whether other legs cover waypoint states. The solver keeps the fastest or lowest-mileage eligible result among checked alternatives.
- The compressed OSRM snapshots in verified.js index into network.js. If you change the candidate order or input data, refresh or invalidate these snapshots too. The tests check their coverage, endpoints and deterministic search matches. Avoid uploading build/ or .venv/ to GitHub.
