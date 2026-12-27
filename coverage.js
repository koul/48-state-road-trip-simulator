// Latitude buckets keep point-in-polygon checks local. Boundaries are from
// the 2024 Census TIGER state polygons, simplified before packing.
const stateIndex = NETWORK.bounds.map((rings) => {
  const rows = new Map();
  for (const encoded of rings) {
    const ring = unpack(encoded, Int32Array);
    for (let i = 2; i < ring.length; i += 2) {
      const x = ring[i - 2],
        y = ring[i - 1],
        u = ring[i],
        v = ring[i + 1];
      for (
        let row = Math.floor(Math.min(y, v) / 2500);
        row <= Math.floor(Math.max(y, v) / 2500);
        row++
      ) {
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(x, y, u, v);
      }
    }
  }
  return rows;
});
function insideState(g, x, y) {
  const edges = stateIndex[g].get(Math.floor(y / 2500));
  if (!edges) return false;
  let inside = false;
  for (let i = 0; i < edges.length; i += 4) {
    const a = edges[i],
      b = edges[i + 1],
      c = edges[i + 2],
      d = edges[i + 3];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
function region([lon, lat], prev = -1) {
  const x = lon * 1e5,
    y = lat * 1e5;
  if (prev >= 0 && insideState(prev, x, y)) return prev;
  for (let g = 0; g < 48; g++) if (g !== prev && insideState(g, x, y)) return g;
  return -1;
}
function separation([x, y], [u, v]) {
  return (
    111195 * Math.hypot((u - x) * Math.cos(((v + y) * Math.PI) / 360), v - y)
  );
}
function audit(seq, lines, legs) {
  const start = groupOf[seq[0]],
    finish = groupOf[seq.at(-1)];
  if (region(lines[0][0]) !== start || region(lines.at(-1).at(-1)) !== finish)
    return null;
  let seen = new Map(),
    hits = Array.from({ length: 48 }, () => new Set()),
    prev = -1;
  const cumulative = [];
  const record = (g, k, j) => {
    if (!seen.has(g)) seen.set(g, [k, j]);
    hits[g].add(k);
  };
  record(start, 0, 0);
  let run = 0;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k],
      sizes = [0];
    for (let j = 1; j < line.length; j++) {
      const gap = separation(line[j - 1], line[j]);
      sizes.push(sizes.at(-1) + gap);
      const g = region(line[j], prev);
      run = g === prev ? run + gap : 0;
      prev = g;
      // Ignore tiny tangencies. A waypoint itself must be inside its state.
      if (
        g >= 0 &&
        (run >= 90 || (j === line.length - 1 && g === groupOf[seq[k + 1]]))
      )
        record(g, k, j);
    }
    cumulative.push(sizes);
  }
  if (seen.size !== 48) return null;
  return { seq, lines, legs, seen, hits, cumulative };
}
// A stop can be omitted when another, unaffected leg already enters its state.
// Protect those legs and independently check the replacement geometry.
function shortcut(result) {
  const { seq, hits } = result,
    protect = new Set([0, seq.length - 1]),
    drop = new Set();
  for (let i = 1; i < seq.length - 1; i++) {
    if (protect.has(i)) continue;
    const witness = [...hits[groupOf[seq[i]]]].find(
      (k) => k !== i && k + 1 !== i && !drop.has(k) && !drop.has(k + 1),
    );
    if (witness === undefined) continue;
    protect.add(witness);
    protect.add(witness + 1);
    drop.add(i);
  }
  return seq.filter((_, i) => !drop.has(i));
}
function sumLegs(result, key) {
  return result.legs.reduce((sum, leg) => sum + leg[key], 0);
}
function verifiedWinner(original, next, metric) {
  if (!next) return original;
  if (!original) return next;
  const key = metric === "times" ? "duration" : "distance";
  return sumLegs(next, key) < sumLegs(original, key) ? next : original;
}
// Keep one leg boundary per first state visit. Within an OSRM leg, divide
// time and distance in proportion to the traced length, retaining exact totals.
function arrivals(result, auto) {
  const { seq, seen, cumulative, lines, legs } = result;
  const last = groupOf[seq.at(-1)];
  const events = [...seen].map(([g, [k, j]]) => ({ g, k, j }));
  const end = { g: last, k: lines.length - 1, j: lines.at(-1).length - 1 };
  if (events.at(-1).g === last) events[events.length - 1] = end;
  else if (!auto) events.push(end);
  else {
    // With a free finish, stop at the end of the leg that completes coverage.
    const e = events.at(-1);
    if (region(lines[e.k].at(-1)) === e.g) e.j = lines[e.k].length - 1;
    else
      events.push({
        g: groupOf[seq[e.k + 1]],
        k: e.k,
        j: lines[e.k].length - 1,
      });
  }
  const parts = [],
    totals = [],
    waypoints = [];
  for (let m = 0; m < events.length; m++) {
    const { g, k, j } = events[m],
      p = lines[k][j];
    const match = seq.find((i) => groupOf[i] === g);
    let name = match === undefined ? "Pass-through" : locations[match][2];
    if (match !== undefined && separation(p, locations[match].slice(3)) > 7000)
      name = "Road entry";
    if (name === "Pass-through" || name === "Road entry") {
      let nearest = 1250,
        road = "";
      for (const site of sites) {
        const side = site.slice(3).find((item) => item[0] === g);
        if (!side) continue;
        const distance = separation(p, site.slice(1, 3));
        if (distance < nearest) {
          nearest = distance;
          road = side[1];
        }
      }
      if (road) name = match === undefined ? road + " · Pass-through" : road;
    }
    if (m === events.length - 1 && m >= 48)
      name =
        groupOf[seq[0]] === g
          ? "Return to start"
          : match === undefined
            ? "Finish"
            : locations[match][2];
    waypoints.push([g, name, ...p]);
    if (!m) continue;
    const from = events[m - 1];
    let distance = 0,
      duration = 0,
      coords = [];
    for (let leg = from.k; leg <= k; leg++) {
      const begin = leg === from.k ? from.j : 0,
        stop = leg === k ? j : lines[leg].length - 1;
      const lengths = cumulative[leg],
        fraction = (lengths[stop] - lengths[begin]) / (lengths.at(-1) || 1);
      distance += legs[leg].distance * fraction;
      duration += legs[leg].duration * fraction;
      coords = coords.concat(lines[leg].slice(begin, stop + 1));
    }
    parts.push(coords);
    totals.push({ distance, duration });
  }
  return { waypoints, parts, totals };
}

// Decode OSRM's compressed road shape, then cut at the snapped waypoints.
function decode(encoded) {
  let pos = 0,
    x = 0,
    y = 0;
  const out = [];
  function delta() {
    let c,
      b = 0,
      shift = 0;
    do {
      c = encoded.charCodeAt(pos++) - 63;
      b |= (c & 31) << shift;
      shift += 5;
    } while (c >= 32);
    return b & 1 ? ~(b >> 1) : b >> 1;
  }
  while (pos < encoded.length) {
    y += delta();
    x += delta();
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

function checked(seq, lines, legs, auto) {
  const result = audit(seq, lines, legs);
  if (!result) return null;
  if (auto) {
    const k = [...result.seen.values()].at(-1)[0];
    if (k + 1 < lines.length) {
      const trimmed = audit(
        seq.slice(0, k + 2),
        lines.slice(0, k + 1),
        legs.slice(0, k + 1),
      );
      if (trimmed) return trimmed;
    }
  }
  return result;
}
function bundled(start, end, goal, lock) {
  let choice = null;
  for (const routes of Object.values(VERIFIED)) {
    for (const [seq, legs] of routes) {
      if (groupOf[seq[0]] !== start || (lock >= 0 && seq[0] !== lock)) continue;
      if (end >= 0 && groupOf[seq.at(-1)] !== end) continue;
      if (start === end && seq[0] !== seq.at(-1)) continue;
      const verified = checked(
        seq,
        legs.map((a) => decode(a[2])),
        legs.map(([distance, duration]) => ({ distance, duration })),
        end < 0,
      );
      choice = verifiedWinner(choice, verified, goal);
    }
  }
  return choice;
}
