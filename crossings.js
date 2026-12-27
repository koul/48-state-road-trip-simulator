// The TIGER graph screens proposals. Only OSRM legs are reported as final totals.
const sites = NETWORK.sites,
  legacyCount = DATA.states.length;
const locations = DATA.states.slice(),
  groupOf = DATA.groups.slice(),
  nodes = DATA.states.map((_, i) => sites.length + i);
for (const [index, site] of sites.entries()) {
  for (const [g, name, x, y] of site.slice(3)) {
    locations.push([...DATA.states[g].slice(0, 2), name, x, y]);
    groupOf.push(g);
    nodes.push(index);
  }
}
function unpack(text, type) {
  const raw = atob(text),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new type(bytes.buffer);
}
const matrices = {};
function screeningCost(metric) {
  if (matrices[metric]) return matrices[metric];
  const raw = unpack(NETWORK[metric], Uint16Array),
    size = sites.length + legacyCount;
  const cost = Array.from({ length: size }, () => new Float32Array(size));
  for (let i = 0, k = 0; i < size; i++)
    for (let j = 0; j < i; j++)
      cost[i][j] = cost[j][i] = raw[k++] * (metric === "times" ? 8 : 125);
  return (matrices[metric] = cost);
}
// Spread the early sample over each state's borders, favoring faster highways.
function crossSearch(base, start, end, metric, lock) {
  const M = screeningCost(metric),
    fixed = end >= 0,
    loop = start === end;
  const available = DATA.order.map((_, g) =>
    groupOf.flatMap((c, i) => (c === g && i >= legacyCount ? [i] : [])),
  );
  const tiers = available.map((list) => {
    const pick = [],
      rest = list.slice();
    while (rest.length) {
      let top = -1,
        best = -1;
      for (let j = 0; j < rest.length; j++) {
        const id = nodes[rest[j]];
        let dist = 1e8;
        for (const k of pick) dist = Math.min(dist, M[id][nodes[k]]);
        let benefit = (dist + 1) / (1 + sites[id][0] * 0.3);
        if (benefit > best) {
          best = benefit;
          top = j;
        }
      }
      pick.push(rest.splice(top, 1)[0]);
    }
    return pick;
  });
  let seed = 19231 + start * 1024 + end,
    tested = 0,
    best,
    score = Infinity,
    current,
    currentCost,
    options,
    active,
    first,
    stage;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cost = new Float64Array(nodes.length),
    parent = new Int16Array(nodes.length);
  const orderOf = (p) => p.map((i) => groupOf[i]);
  function evaluate(seq, trace) {
    for (const i of first) cost[i] = 0;
    let previous = first;
    for (let k = 1; k < seq.length; k++) {
      const next = loop && k === seq.length - 1 ? first : options[seq[k]];
      for (let j = 0; j < next.length; j++) {
        const id = next[j],
          row = M[nodes[id]];
        let min = Infinity,
          prev;
        for (let z = 0; z < previous.length; z++) {
          const a = previous[z],
            distance = cost[a] + row[nodes[a]];
          if (distance < min) {
            min = distance;
            prev = a;
          }
        }
        cost[id] = min;
        parent[id] = prev;
      }
      previous = next;
    }
    let last = previous[0];
    for (const i of previous) if (cost[i] < cost[last]) last = i;
    const result = cost[last];
    if (trace || result < score) {
      let path = Array(seq.length);
      for (let k = seq.length - 1; k >= 0; k--) {
        path[k] = last;
        last = parent[last];
      }
      if (result < score) {
        best = path;
        score = result;
      }
      if (trace) trace.push(...path);
    }
    tested++;
    return result;
  }
  const seedOrders = [orderOf(base), DATA.order, ...DATA.seeds];
  function phase(level) {
    stage = level;
    options = tiers.map((list) => list.slice(0, [6, 18, Infinity][stage]));
    first = lock >= 0 ? [lock] : loop ? [base[0]] : options[start];
    active = [
      ...new Set(
        [...options.flat(), ...first]
          .filter((i) => i >= legacyCount)
          .map((i) => nodes[i]),
      ),
    ];
    current = orderOf(best || base);
    currentCost = evaluate(current);
    for (let seq of seedOrders) {
      for (const p of [seq, [...seq].reverse()]) {
        evaluate([
          start,
          ...p.filter((g) => g !== start && g !== end),
          ...(fixed ? [end] : []),
        ]);
      }
    }
    current = orderOf(best);
    currentCost = score;
  }
  // Three increasingly dense searches. The final pass favors changes within
  // nearby corridors and keeps the previous winner available at every level.
  return function step(frame) {
    const f = frame % 36;
    if (f === 0) phase(Math.floor(frame / 36));
    if (f === 12 || f === 24) {
      current = orderOf(best);
      currentCost = score;
    }
    const n = current.length - 1 - Number(fixed);
    const budget = [720, 160, 36][stage];
    for (let j = 0; j < budget; j++) {
      const a = 1 + Math.floor(rand() * n),
        b =
          stage === 2
            ? Math.min(n, Math.max(1, a + Math.floor(rand() * 11) - 5))
            : 1 + Math.floor(rand() * n);
      if (a === b) continue;
      const path = current.slice();
      if (rand() < 0.52) path.splice(a, 0, path.splice(b, 1)[0]);
      else
        for (let i = Math.min(a, b), h = Math.max(a, b); i < h; i++, h--)
          [path[i], path[h]] = [path[h], path[i]];
      const t = evaluate(path);
      const temp =
        ((metric === "times" ? 7200 : 155000) *
          Math.exp(-5 * (((f % 12) + j / budget) / 12))) /
        (stage + 1);
      if (t <= currentCost || rand() < Math.exp((currentCost - t) / temp)) {
        current = path;
        currentCost = t;
      }
    }
    if (stage === 2) {
      const seq = orderOf(best);
      for (let a = f + 1; a <= n; a += 36) {
        for (let b = Math.max(1, a - 4); b <= Math.min(n, a + 4); b++) {
          if (a === b) continue;
          const p = seq.slice();
          p.splice(b, 0, p.splice(a, 1)[0]);
          evaluate(p);
        }
      }
    }
    const trace = [];
    evaluate(current, trace);
    return { best, current: trace, score, tested, stage, active };
  };
}

// Each crossing stores two in-state road anchors. IDs follow the 99 legacy locations.
function crossingStart(index, side) {
  if (!Number.isInteger(index) || !sites[index] || (side !== 0 && side !== 1))
    return -1;
  return legacyCount + 2 * index + side;
}
function crossingFromLink(number, state) {
  const index = Number(number) - 1;
  if (!Number.isInteger(index) || !sites[index]) return -1;
  const side = sites[index].slice(3).findIndex((entry) => entry[0] === state);
  return crossingStart(index, side);
}
function crossingEstimate(seq) {
  const distance = screeningCost("meters"),
    time = screeningCost("times");
  return seq.slice(1).map((to, i) => {
    const a = nodes[seq[i]],
      b = nodes[to];
    if (a === b) {
      const meters = separation(
        locations[seq[i]].slice(3),
        locations[to].slice(3),
      );
      return { distance: meters, duration: meters / 19 };
    }
    return { distance: distance[a][b], duration: time[a][b] };
  });
}
