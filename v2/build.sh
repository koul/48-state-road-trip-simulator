#!/usr/bin/env bash
# Run from the top-level Route48 directory. The large working files stay in build/.
set -eu
export LC_ALL=C
mkdir -p build
cd build
cp ../v2/expanded .
python3 ../v2/download.py
python3 ../v2/read.py
g++ -std=c++17 -O3 ../v2/graph.cpp -o graph
./graph $(python3 -c 'from pathlib import Path; print(*sorted(p.stem for p in Path("tiger").glob("*.bin")))')
python3 ../v2/extract.py
g++ -std=c++17 -O3 -fopenmp ../v2/matrix.cpp -o matrix
./matrix distance
./matrix time
python3 ../v2/bundle.py
node ../v2/tests.cjs
