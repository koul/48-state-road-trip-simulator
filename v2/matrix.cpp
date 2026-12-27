#include <bits/stdc++.h>
using namespace std;
int main(int argc, char **argv) {
  string name = argv[1];
  ifstream in(name + ".bin", ios::binary);
  int n, k, m;
  in.read((char *)&n, 4);
  in.read((char *)&k, 4);
  in.read((char *)&m, 4);
  vector<int> src(k), head(n + 1), to(m), w(m), res(k * k);
  ifstream("sources.bin", ios::binary).read((char *)src.data(), k * 4);
  for (auto v : {&head, &to, &w})
    in.read((char *)v->data(), v->size() * 4);
#pragma omp parallel for schedule(dynamic) num_threads(3)
  for (int i = 0; i < k; i++) {
    vector<int> d(n, INT_MAX);
    d[src[i]] = 0;
    priority_queue<pair<int, int>> q;
    q.emplace(0, src[i]);
    while (!q.empty()) {
      auto [nd, a] = q.top();
      q.pop();
      if (-nd > d[a])
        continue;
      for (int j = head[a]; j < head[a + 1]; j++) {
        int b = to[j], t = w[j] - nd;
        if (t < d[b]) {
          d[b] = t;
          q.emplace(-t, b);
        }
      }
    }
    for (int j = 0; j < k; j++)
      res[i * k + j] = d[src[j]];
  }
  ofstream(name + ".table", ios::binary).write((char *)res.data(), k * k * 4);
}
