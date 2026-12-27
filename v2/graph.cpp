// Convert TIGER road vertices into a compressed, undirected screening graph.
// Exact shared vertices across states are prospective border crossings.
#include <bits/stdc++.h>
using namespace std;
struct Pt {
  int x, y;
};
struct Node {
  Pt p;
  int a = -1, b = -1;
  int state = -1;
  bool keep = false;
  void visit(int j, int s) {
    if (state != -1 && s != state)
      keep = true;
    state = s;
    if (j == a || j == b)
      return;
    if (a < 0)
      a = j;
    else if (b < 0)
      b = j;
    else
      keep = true;
  }
};
double dist(Pt p, Pt q) {
  return .111195 *
         hypot((p.x - q.x) * cos((p.y + q.y) * M_PI / 360e6), p.y - q.y);
}
struct Road {
  int st, id, rank;
  vector<int> v;
};
int main(int argc, char **argv) {
  vector<Node> N;
  N.reserve(26000000);
  vector<Road> R;
  unordered_map<long long, int> ids;
  ids.reserve(26000000);
  for (int s = 1; s < argc; s++) {
    FILE *f = fopen(("tiger/" + string(argv[s]) + ".bin").c_str(), "rb");
    assert(f);
    int rank, n, k = 0;
    while (fread(&rank, 4, 1, f)) {
      fread(&n, 4, 1, f);
      Road r{s - 1, k++, rank, {}};
      r.v.reserve(n);
      for (int i = 0; i < n; i++) {
        Pt p;
        fread(&p, 8, 1, f);
        long long key = (long long)p.x * 100000000 + p.y;
        auto [it, added] = ids.emplace(key, N.size());
        if (added)
          N.push_back(Node{p});
        int id = it->second;
        if (!r.v.empty()) {
          int j = r.v.back();
          if (j == id)
            continue;
          N[id].visit(j, s);
          N[j].visit(id, s);
        }
        r.v.push_back(id);
      }
      N[r.v.front()].keep = N[r.v.back()].keep = true;
      R.push_back(move(r));
    }
    fclose(f);
  }
  cerr << N.size() << " vertices, " << R.size() << " road lines\n";
  vector<int> idx(N.size(), -1);
  int m = 0;
  ofstream nodes("vertices");
  for (int i = 0; i < N.size(); i++)
    if (N[i].keep) {
      idx[i] = m++;
      nodes << N[i].p.x << " " << N[i].p.y << "\n";
    }
  ofstream out("edges");
  for (auto &r : R) {
    double d = 0;
    int a = r.v[0];
    for (int i = 1; i < r.v.size(); i++) {
      int b = r.v[i];
      d += dist(N[b].p, N[r.v[i - 1]].p);
      if (idx[b] >= 0) {
        if (a != b)
          out << idx[a] << " " << idx[b] << " " << round(d * 10) << " " << r.st
              << " " << r.id << " " << r.rank << "\n";
        a = b;
        d = 0;
      }
    }
  }
  cerr << m << " retained nodes\n";
}
