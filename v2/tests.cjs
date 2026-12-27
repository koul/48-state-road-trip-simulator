// No libraries or web requests required. Run with Node.js 20+.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const read = (file) =>
  fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const source = [
  "data.js",
  "network.js",
  "verified.js",
  "solver.js",
  "crossings.js",
  "coverage.js",
]
  .map(read)
  .join("\n");
function tests(assert) {
  assert.equal(new Set(groupOf).size, 48);
  assert.equal(sites.length, 1203);
  assert.equal(new Set(sites.map((s) => [s[3][0], s[4][0]].join())).size, 103);
  const startChoices = new Set();
  for (let i = 0; i < sites.length; i++) {
    for (const side of [0, 1]) {
      const id = crossingStart(i, side);
      assert.equal(nodes[id], i);
      assert.equal(crossingFromLink(String(i + 1), groupOf[id]), id);
      assert.equal(region(locations[id].slice(3)), groupOf[id]);
      startChoices.add(id);
    }
  }
  assert.equal(startChoices.size, 2406);
  assert.equal(crossingFromLink("0", 0), -1);
  assert.equal(crossingFromLink("1", 7), -1);
  console.log("All 2,406 crossing starts and link IDs passed");
  for (const [i, side, finish] of [
    [0, 0, -1],
    [17, 1, 7],
    [1202, 1, 13],
  ]) {
    const lock = crossingStart(i, side),
      start = groupOf[lock];
    const seed = [
      lock,
      ...DATA.order.filter((g) => g !== start && g !== finish),
      ...(finish < 0 ? [] : [start === finish ? lock : finish]),
    ];
    const step = crossSearch(seed, start, finish, "meters", lock);
    for (let f = 0; f < 108; f++) {
      const r = step(f);
      for (const path of [r.best, r.current]) {
        assert.equal(path[0], lock);
        assert.equal(new Set(path.map((id) => groupOf[id])).size, 48);
        if (start === finish) assert.equal(path.at(-1), lock);
        if (finish >= 0) assert.equal(groupOf[path.at(-1)], finish);
      }
    }
  }
  for (const metric of ["times", "meters"]) {
    const M = screeningCost(metric);
    assert(
      M.every(
        (row, i) =>
          row[i] === 0 && row.every((v, j) => v === M[j][i] && v >= 0),
      ),
    );
  }
  for (const [key, variants] of Object.entries(VERIFIED)) {
    for (const [seq, legs] of variants) {
      const lines = legs.map((row) => decode(row[2]));
      const result = audit(
        seq,
        lines,
        legs.map(([distance, duration]) => ({ distance, duration })),
      );
      assert(result, key);
      const trip = arrivals(result, !["fl", "loop"].includes(key));
      assert.equal(new Set(trip.waypoints.map((w) => w[0])).size, 48);
      assert.equal(trip.waypoints[0][0], groupOf[seq[0]]);
      assert.equal(trip.parts.length, trip.totals.length);
      assert(trip.totals.every((x) => x.distance >= 0 && x.duration >= 0));
      for (const [g, name, x, y] of trip.waypoints)
        assert.equal(region([x, y]), g, key + " " + name);
      if (key === "loop")
        assert.deepEqual(
          trip.waypoints[0].slice(2),
          trip.waypoints.at(-1).slice(2),
        );
    }
  }
  for (const [key, metric, locked] of [
    ["ca", "times", -1],
    ["miles", "meters", -1],
    ["needles", "times", 7],
    ["fl", "times", -1],
    ["loop", "times", -1],
  ]) {
    const reference = VERIFIED[key][0][0];
    const start = groupOf[reference[0]],
      end = ["loop", "fl"].includes(key) ? groupOf[reference.at(-1)] : -1;
    const national = optimizer(start, end, metric, locked);
    let r;
    for (let i = 0; i < 180; i++) r = national(i);
    const step = crossSearch(r.best, start, end, metric, locked);
    let best = Infinity;
    for (let i = 0; i < 108; i++) {
      r = step(i);
      assert(r.score <= best);
      best = r.score;
    }
    assert.equal(r.active.length, 1203);
    assert.deepEqual(r.best, reference, key);
    console.log(key, "passed");
  }
  // Recompute the displayed results from the same stored alternatives as the UI.
  const rows = [];
  for (const [goal, origin, miles, minutes] of [
    ["meters", -1, 6799, 8037],
    ["times", -1, 7240, 7991],
    ["meters", 48, 6857, 8085],
    ["meters", 7, 6999, 8256],
    ["times", 7, 7202, 8022],
  ]) {
    const selected = bundled(7, -1, goal, origin);
    assert(selected);
    const trip = arrivals(selected, true);
    const distance = Math.round(sumLegs(selected, "distance") / 1609.344);
    const time = Math.round(sumLegs(selected, "duration") / 60);
    assert.equal(distance, miles);
    assert.equal(time, minutes);
    if (origin >= 0) assert.equal(selected.seq[0], origin);
    for (const field of ["distance", "duration"]) {
      const total = trip.totals.reduce((n, leg) => n + leg[field], 0);
      assert(Math.abs(total - sumLegs(selected, field)) < 0.01);
    }
    rows.push({
      goal,
      start: locations[selected.seq[0]][2],
      finish: locations[trip.waypoints.at(-1)[0]][0],
      miles: distance,
      minutes: time,
      waypoints: selected.seq.length,
      states: selected.seen.size,
    });
  }
  console.table(rows);
  const [seq, legs] = VERIFIED.miles.at(-1);
  const lines = legs.map((a) => decode(a[2]));
  assert.equal(
    audit(
      seq,
      lines.map((line) => [line[0], line.at(-1)]),
      legs,
    ),
    null,
  );
  console.log("All coverage checks passed");
}
new Function("assert", source + "\n" + "\n(" + tests.toString() + ")(assert)")(
  assert,
);
