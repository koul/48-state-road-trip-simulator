// Each proposal changes the state order. Dynamic programming then chooses the
// best compatible road checkpoints for that order, including both endpoints.
function optimizer(start, end, metric = "times", lockedStart = -1) {
  const { groups, order, seeds } = DATA,
    D = DATA[metric],
    fixed = end >= 0;
  const choices = order.map((_, i) =>
    groups.flatMap((g, k) => (g === i ? [k] : [])),
  );
  const costs = new Float64Array(groups.length),
    parent = new Int16Array(groups.length);
  let seed = (start + 1) * 1111 + end + 3,
    tested = 0,
    best,
    score = Infinity,
    current,
    cost;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const starts = lockedStart < 0 ? choices[start] : [lockedStart];
  const singletons = groups.map((_, i) => [i]);
  function evaluate(seq, trace = null) {
    let min = Infinity,
      chosen;
    // For loops the finish must be the same physical checkpoint as the start.
    for (let s = 0; s < (start === end ? starts.length : 1); s++) {
      const initial = start === end ? singletons[starts[s]] : starts;
      let previous = initial;
      for (const i of initial) costs[i] = 0;
      for (let k = 1; k < seq.length; k++) {
        const ids =
          k === seq.length - 1 && start === end ? initial : choices[seq[k]];
        for (const j of ids) {
          let value = Infinity,
            from;
          for (const i of previous) {
            const t = costs[i] + D[i][j];
            if (t < value) {
              from = i;
              value = t;
            }
          }
          costs[j] = value;
          parent[j] = from;
        }
        previous = ids;
      }
      for (const j of previous)
        if (costs[j] < min) {
          min = costs[j];
          if (min < score || trace) {
            chosen = Array(seq.length);
            let i = j;
            for (let k = seq.length - 1; k >= 0; k--) {
              chosen[k] = i;
              i = parent[i];
            }
          }
        }
    }
    if (min < score) {
      score = min;
      best = chosen;
    }
    if (trace) trace.push(...chosen);
    tested++;
    return min;
  }
  function reset(cycle) {
    if (cycle < 6) {
      let p = [order, ...seeds][cycle >> 1].slice();
      if (cycle % 2) p.reverse();
      current = [
        start,
        ...p.filter((i) => i !== start && i !== end),
        ...(fixed ? [end] : []),
      ];
    } else {
      current = best.map((i) => groups[i]);
      for (let j = 0; j < 3; j++) {
        const i = 1 + Math.floor(random() * (current.length - 9));
        current.splice(i, 7, ...current.slice(i, i + 7).reverse());
      }
    }
    cost = evaluate(current);
  }
  return function step(frame) {
    if (frame % 12 === 0) reset(frame / 12);
    const n = current.length - 1 - Number(fixed);
    for (let j = 0; j < 650; j++) {
      const a = 1 + Math.floor(random() * n),
        b = 1 + Math.floor(random() * n);
      if (a === b) continue;
      const path = current.slice();
      if (random() < 0.5) path.splice(a, 0, path.splice(b, 1)[0]);
      else
        for (let i = Math.min(a, b), k = Math.max(a, b); i < k; i++, k--)
          [path[i], path[k]] = [path[k], path[i]];
      const t = evaluate(path);
      const temp =
        (metric === "times" ? 8500 : 210000) *
        Math.exp(-5 * (((frame % 12) + j / 650) / 12));
      if (t <= cost || random() < Math.exp((cost - t) / temp)) {
        current = path;
        cost = t;
      }
    }
    // Check every single relocation and reversal before reporting the result.
    if (frame === 179) {
      for (let pass = 0; pass < 10; pass++) {
        const before = score,
          base = best.map((i) => groups[i]);
        for (let a = 1; a <= n; a++)
          for (let b = 1; b <= n; b++) {
            if (a === b) continue;
            const path = base.slice();
            path.splice(a, 0, path.splice(b, 1)[0]);
            evaluate(path);
            if (a < b)
              evaluate([
                ...base.slice(0, a),
                ...base.slice(a, b + 1).reverse(),
                ...base.slice(b + 1),
              ]);
          }
        if (score === before) break;
      }
    }
    // Reconstruct the current proposal for the search animation.
    const trace = [];
    evaluate(current, trace);
    return { best, score, tested, current: trace };
  };
}
