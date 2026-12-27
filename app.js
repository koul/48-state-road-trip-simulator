const $ = (id) => document.getElementById(id),
  { order, meters, times, roads, borders } = DATA,
  states = locations.slice(),
  groups = groupOf.slice();
const icon = (n) => ICONS[n] || "";
document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.i)));
const canvas = $("map"),
  ctx = canvas.getContext("2d"),
  terrain = new Image(),
  mobile = () => innerWidth <= 800;
const fmt = (n) => Math.round(n).toLocaleString("en-US"),
  mi = (m) => fmt(m / 1609.344);
function duration(t, html = false) {
  const minutes = Math.round(t / 60);
  return html
    ? Math.floor(minutes / 60) +
        "<span>h</span> " +
        (minutes % 60) +
        "<span>m</span>"
    : (minutes >= 60 ? Math.floor(minutes / 60) + "h " : "") +
        (minutes % 60) +
        "m";
}
const cache = new Map(Object.entries(EXTRA));
for (const [k, seq] of [order, [...order].reverse()].entries()) {
  roads[k].forEach((path, i) => cache.set(seq[i] + "-" + seq[i + 1], path));
}
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let historyPaths = [];
let route = order,
  paths = [],
  stops = [],
  active = -1,
  total = 0,
  playing = false,
  progress = 0,
  autoEnd = true,
  searching = false,
  trial = null,
  outline = false,
  zoom = 1,
  cx = 0,
  cy = 0,
  W,
  H,
  scale,
  centerX,
  centerY;
const rad = Math.PI / 180,
  s1 = Math.sin(29.5 * rad),
  s2 = Math.sin(45.5 * rad),
  n = (s1 + s2) / 2,
  C = 1 - s1 * s1 + 2 * n * s1;
const radius = (y) => (6371 * Math.sqrt(C - 2 * n * Math.sin(y * rad))) / n;
function project([x, y]) {
  const r = radius(y),
    a = n * (x + 96) * rad;
  return [2500 + r * Math.sin(a), 1600 - radius(38) + r * Math.cos(a)];
}
const point = (i) => states[i].slice(3),
  points = states.map((_, i) => project(point(i)));
function xy([x, y]) {
  return [centerX + (x - 2550 - cx) * scale, centerY + (y - 1520 - cy) * scale];
}
function size() {
  const ratio = Math.min(devicePixelRatio, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const inset = mobile()
    ? 0
    : $("list").parentNode.getBoundingClientRect().right;
  centerX = (W + inset) / 2;
  centerY = H / 2 - (mobile() ? 9 : 0);
  draw();
}
let showSites = false,
  selectedSite = -1,
  lastReport = null;
const markers = sites.map((site) => project(site.slice(1, 3)));
const siteCode = (i) => String(i + 1).padStart(4, "0");
const siteRoad = (i) =>
  [...new Set(sites[i].slice(3).map((a) => a[1]))].join(" / ");
const sitePair = (i) =>
  sites[i]
    .slice(3)
    .map((a) => states[a[0]][0])
    .join(" – ");
const siteCoord = (i) =>
  sites[i][2].toFixed(4) + "° N  ·  " + (-sites[i][1]).toFixed(4) + "° W";
const cleanQuery = (text) =>
  text
    .toLowerCase()
    .replace(/([a-z])[- ]+(?=\d)/g, "$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const siteKeys = sites.map((site, i) =>
  cleanQuery(
    [
      "#" + siteCode(i),
      siteRoad(i),
      ...site.slice(3).flatMap((a) => states[a[0]].slice(0, 2)),
    ].join(" "),
  ),
);
let matching = markers.map((_, i) => i),
  pickerView;
function refreshSites() {
  const query = $("siteFilter").value.trim();
  const terms = cleanQuery(query).split(/\s+/);
  const stateIndex = DATA.states
    .slice(0, 48)
    .findIndex(([ab, name]) =>
      [ab, name].some((x) => x.toLowerCase() === query.toLowerCase()),
    );
  matching = markers
    .map((_, i) => i)
    .filter((i) =>
      /^#\d+$/.test(query)
        ? i + 1 === Number(query.slice(1))
        : stateIndex >= 0
          ? sites[i].slice(3).some((side) => side[0] === stateIndex)
          : terms.every((term) => siteKeys[i].includes(term)),
    );
  selectedSite = -1;
  $("siteCard").hidden = true;
  $("matchCount").textContent =
    fmt(matching.length) + (matching.length === 1 ? " crossing" : " crossings");
  const fragment = document.createDocumentFragment();
  if (!matching.length) {
    const p = document.createElement("p");
    p.textContent =
      "No crossings found. Try a state abbreviation or road number.";
    fragment.append(p);
  }
  for (const i of matching) {
    const row = document.createElement("button");
    row.className = "siteRow";
    row.id = "site-" + i;
    const road = document.createElement("strong"),
      pair = document.createElement("span"),
      detail = document.createElement("small");
    road.textContent = siteRoad(i);
    pair.textContent = sitePair(i);
    detail.textContent = "#" + siteCode(i) + "   ·   " + siteCoord(i);
    row.append(road, pair, detail);
    row.onclick = () => selectSite(i);
    fragment.append(row);
  }
  $("siteRows").replaceChildren(fragment);
  $("siteRows").scrollTop = 0;
  resetView();
}
function clearSelection() {
  $("site-" + selectedSite)?.removeAttribute("aria-current");
  selectedSite = -1;
  $("siteCard").hidden = true;
  draw();
}
function selectSite(i) {
  clearSelection();
  selectedSite = i;
  const row = $("site-" + i);
  $("siteCard").hidden = false;
  $("siteTitle").textContent = siteRoad(i);
  $("siteCoords").textContent = "#" + siteCode(i) + " · " + siteCoord(i);
  for (let side = 0; side < 2; side++) {
    const id = crossingStart(i, side),
      button = $(side ? "sideB" : "sideA");
    button.textContent = "Start in " + states[id][0];
    button.title =
      states[id][1] +
      " · " +
      states[id][2] +
      " · " +
      states[id][4].toFixed(5) +
      ", " +
      states[id][3].toFixed(5);
    button.onclick = () => {
      const finish = +$("end").value;
      togglePicker(false);
      selectors(id, finish, id);
      optimize();
    };
  }
  $("siteHint").textContent =
    "Starts just inside the state · " +
    (mode === "times" ? "Fastest time" : "Fewest miles") +
    " · " +
    (+$("end").value < 0
      ? "Auto finish"
      : "Finish in " + states[+$("end").value][0]);
  row.setAttribute("aria-current", "true");
  const rows = $("siteRows");
  rows.scrollTop +=
    row.getBoundingClientRect().top - rows.getBoundingClientRect().top - 8;
  const [x, y] = markers[i];
  cx = x - 2550;
  cy = y - 1520;
  zoom = Math.max(zoom, 6);
  if (mobile()) window.scrollTo(0, $("atlas").parentNode.offsetTop);
  else $("sideA").focus({ preventScroll: true });
  draw();
}
function togglePicker(open) {
  if (searching || open === showSites) return;
  showSites = open;
  $("crossings").setAttribute("aria-pressed", showSites);
  $("crossLabel").textContent = open ? "Back to route" : "1,203 crossings";
  $("picker").hidden = !open;
  document.querySelector("main").classList.toggle("browsing", open);
  $("player").hidden = open;
  $("share").disabled = $("export").disabled = open;
  selectedSite = -1;
  if (open) {
    pause();
    pickerView = { cx, cy, zoom, active };
    $("siteFilter").value = "";
    $("styles").hidden = true;
    refreshSites();
    if (mobile()) window.scrollTo(0, $("atlas").parentNode.offsetTop);
    else $("siteFilter").focus({ preventScroll: true });
  } else {
    ({ cx, cy, zoom, active } = pickerView);
    draw();
    $("crossings").focus({ preventScroll: true });
  }
}
$("crossings").onclick = () => togglePicker(!showSites);
$("exitPicker").onclick = () => togglePicker(false);
$("siteFilter").oninput = refreshSites;
$("clearSite").onclick = clearSelection;
$("showAll").onclick = () => {
  $("siteFilter").value = "";
  refreshSites();
};
document.addEventListener("keydown", (e) => {
  if (showSites && e.key === "Escape" && !dialog.open) {
    e.preventDefault();
    togglePicker(false);
  }
});
function drawSites(small) {
  ctx.fillStyle = "rgba(235,245,249,.24)";
  ctx.fillRect(0, 0, W, H);
  const r = Math.min(6, (small ? 2.05 : 3.35) * Math.sqrt(zoom));
  for (const i of matching) {
    const [x, y] = xy(markers[i]);
    if (x < 0 || x > W || y < 0 || y > H) continue;
    dot(x, y, r, "#006c64", "#ffffffeb", small ? 0.7 : 1.1);
  }
  if (selectedSite >= 0) {
    const [x, y] = xy(markers[selectedSite]);
    dot(x, y, 17, "#ff9e3944");
    dot(x, y, 8, "#ea6429", "white", 3);
    tag(
      x,
      y,
      sitePair(selectedSite) + " · #" + siteCode(selectedSite),
      "#102643",
      y > 66,
    );
  }
}
const labels = {
  WA: [-120, 47.6],
  OR: [-121, 43.75],
  CA: [-120.1, 37],
  NV: [-116.7, 39.2],
  ID: [-114.4, 44.9],
  MT: [-109.5, 47],
  WY: [-107.5, 43.25],
  UT: [-110.8, 39.35],
  AZ: [-111.7, 33.6],
  CO: [-105.6, 39],
  NM: [-106, 33.9],
  TX: [-99.6, 31.2],
  OK: [-97, 35.4],
  KS: [-98.1, 39.25],
  NE: [-99.8, 41.55],
  SD: [-100, 44.4],
  ND: [-100.4, 47.5],
  MN: [-94, 47],
  IA: [-93.8, 42.15],
  MO: [-92.7, 38.4],
  AR: [-92.8, 34.7],
  LA: [-92.3, 31],
  MS: [-89.4, 34],
  AL: [-86.9, 33.2],
  GA: [-83.3, 31.9],
  FL: [-81.6, 27.7],
  SC: [-80.35, 33.55],
  NC: [-77.9, 35.65],
  VA: [-78.2, 37.56],
  WV: [-80.5, 38.7],
  TN: [-86.1, 35.65],
  KY: [-84.1, 37.4],
  IL: [-89.4, 39.9],
  IN: [-86.3, 38.75],
  WI: [-89.4, 44.8],
  MI: [-84.8, 43.8],
  OH: [-82.35, 40.3],
  PA: [-77.9, 41.25],
  NY: [-75.5, 43.15],
  ME: [-69, 45.9],
  NH: [-71.55, 43.9],
  VT: [-72.65, 44.35],
  MA: [-71.3, 42.45],
  CT: [-72.7, 41.55],
  RI: [-71.5, 41.65],
  NJ: [-74.6, 40],
  DE: [-75.4, 38.8],
  MD: [-76.6, 39.23],
};
function trace(ps, color, width, dash = [], pen = ctx) {
  pen.beginPath();
  for (const p of ps) pen.lineTo(...xy(p));
  pen.setLineDash(dash);
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke();
  pen.setLineDash([]);
}
function dot(x, y, r, fill, line, width) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function tag(x, y, text, color, above = true) {
  ctx.font = "bold 13px Inter, sans-serif";
  const w = ctx.measureText(text).width + 24,
    h = 30;
  const left = Math.max(5, Math.min(W - w - 5, x - w / 2)),
    top = above ? y - 48 : y + 16;
  ctx.fillStyle = color;
  ctx.shadowColor = "#11234355";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 8);
  ctx.fill();
  ctx.shadowBlur = ctx.shadowOffsetY = 0;
  ctx.beginPath();
  ctx.moveTo(x - 6, top + (above ? h - 1 : 1));
  ctx.lineTo(x, y + (above ? -11 : 10));
  ctx.lineTo(x + 6, top + (above ? h - 1 : 1));
  ctx.fill();
  ctx.fillStyle = "white";
  ctx.fillText(text, left + w / 2, top + 16);
}
const base = document.createElement("canvas");
let previous = "";
function draw() {
  if (!W) return;
  const small = mobile() && zoom < 1.6;
  scale =
    zoom *
    Math.min(
      (2 * (W - centerX) - (small ? 14 : 40)) / 4640,
      (H - (mobile() ? 62 : 118)) / 2940,
    );
  const key = [
    canvas.width,
    canvas.height,
    centerX,
    centerY,
    scale,
    cx,
    cy,
    outline,
    terrain.naturalWidth,
  ].join();
  if (previous !== key) {
    previous = key;
    base.width = canvas.width;
    base.height = canvas.height;
    const bg = base.getContext("2d");
    bg.setTransform(ctx.getTransform());
    bg.fillStyle = outline ? "#edf1f5" : "#b2d9e8";
    bg.fillRect(0, 0, W, H);
    bg.lineCap = bg.lineJoin = "round";
    bg.textAlign = "center";
    bg.textBaseline = "middle";
    if (terrain.naturalWidth) {
      bg.filter = outline ? "grayscale(1) brightness(1.05)" : "none";
      bg.drawImage(terrain, ...xy([-1800, -900]), 8600 * scale, 5000 * scale);
      bg.filter = "none";
    }
    for (const b of borders)
      trace(b, outline ? "#8c98ab" : "#71847799", small ? 0.55 : 1, [], bg);
  }
  ctx.drawImage(base, 0, 0, W, H);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const shown = showSites ? [] : trial ? trial.best : route;
  const dots = shown.map((i) => xy(points[i]));
  ctx.font =
    "650 " + (small ? 8 : Math.min(15, 11 * zoom)) + "px Inter, sans-serif";
  for (const [code, loc] of Object.entries(labels)) {
    const [x, y] = xy(project(loc));
    if (
      dots.some(
        ([u, v]) => Math.abs(u - x) < (small ? 9 : 16) && Math.abs(y - v) < 12,
      )
    )
      continue;
    ctx.strokeStyle = "#ffffffe0";
    ctx.lineWidth = 2.5;
    ctx.strokeText(code, x, y);
    ctx.fillStyle = "#50605e";
    ctx.fillText(code, x, y);
  }
  if (!small) {
    ctx.letterSpacing = "3px";
    ctx.font = "600 13px Inter";
    ctx.fillStyle = "#617d796e";
    for (const [label, x, y] of [
      ["CANADA", -101, 51.3],
      ["MEXICO", -105, 27.7],
      ["GULF OF MEXICO", -90, 25.9],
    ])
      ctx.fillText(label, ...xy(project([x, y])));
    ctx.letterSpacing = "0px";
  }
  const width = small ? 2.4 : 4.2;
  if (showSites) return drawSites(small);
  if (trial) {
    ctx.fillStyle = "#071e46b8";
    ctx.fillRect(0, 0, W, H);
    if (trial.active) {
      const visible = new Set(trial.active);
      markers.forEach((p, i) => {
        const [x, y] = xy(p);
        dot(
          x,
          y,
          visible.has(i) ? (small ? 1.5 : 2.5) : 1.3,
          visible.has(i) ? "#ffca72e6" : "#83bbdf66",
        );
      });
    }
    if (!reduceMotion) {
      historyPaths.forEach((path, k) =>
        trace(path, "rgba(93,173,255," + (0.035 + k * 0.022) + ")", 1.5),
      );
      ctx.lineDashOffset = -trial.frame * 1.8;
      trace(
        trial.current.map((i) => points[i]),
        "#8ccfffce",
        2,
        [4, 6],
      );
      ctx.lineDashOffset = 0;
    }
    ctx.shadowColor = "#38ffc8";
    ctx.shadowBlur = 10;
    trace(
      shown.map((i) => points[i]),
      "#47f5c5",
      width * 0.75,
    );
    if (!reduceMotion) {
      ctx.shadowColor = "#caffef";
      ctx.shadowBlur = 12;
      for (let j = 0; j < 5; j++) {
        const p = (trial.frame * 0.175 + j * 9.5) % (dots.length - 1),
          i = Math.floor(p),
          u = p - i;
        const [x, y] = dots[i].map((v, k) => v * (1 - u) + dots[i + 1][k] * u);
        dot(x, y, 4, "white", "#80ffeb", 1);
      }
    }
    ctx.shadowBlur = 0;
  } else {
    for (const path of paths)
      if (!path.missing) trace(path.ps, "#ffffffed", width + 3);
    for (const path of paths)
      trace(
        path.ps,
        path.missing ? "#7739b4" : "#2459f5",
        width,
        path.missing ? [5, 7] : [],
      );
  }
  let car;
  if (progress && !trial) {
    const t = progress * total;
    for (const path of paths) {
      if (t < path.start) break;
      let portion = Math.min(1, (t - path.start) / path.time);
      let stop = path.lengths.findIndex(
        (d) => d >= portion * path.lengths.at(-1),
      );
      if (stop < 0) stop = path.ps.length - 1;
      const a = Math.max(0, stop - 1),
        u =
          (portion * path.lengths.at(-1) - path.lengths[a]) /
          (path.lengths[stop] - path.lengths[a] || 1);
      car = path.ps[a].map((v, k) => v + u * (path.ps[stop][k] - v));
      trace(
        [...path.ps.slice(0, stop), car],
        "#00ae85",
        width,
        path.missing ? [5, 7] : [],
      );
    }
  }
  dots.forEach(([x, y], i) =>
    dot(
      x,
      y,
      small ? 2.8 : 5,
      "white",
      trial ? "#1bb695" : "#1a50e0",
      small ? 1.5 : 2.4,
    ),
  );
  if (car) dot(...xy(car), 8, "#102f74", "white", 3);
  for (const j of [0, shown.length - 1]) {
    if (j && shown[0] === shown[j]) continue;
    const [x, y] = dots[j],
      s = states[shown[j]],
      color = j ? "#ee5147" : "#059c71";
    dot(x, y, small ? 5 : 8, color, "white", 2.5);
    if (!trial && active < 0 && !progress)
      tag(
        x,
        y,
        small ? s[0] : s[2] + ", " + s[0],
        color,
        y > 56 && (!j || Math.hypot(x - dots[0][0], y - dots[0][1]) > 105),
      );
  }
  if (active >= 0 && !trial) {
    const [x, y] = dots[active],
      s = states[route[active]];
    dot(x, y, 9, "#214fe4", "white", 3);
    tag(x, y, active + 1 + " · " + s[2] + ", " + s[0], "#112441", y > 56);
  }
}
function stats(m, t) {
  $("miles").innerHTML = mi(m) + " <span>mi</span>";
  $("time").innerHTML = duration(t, true);
}
function render(seq, lines, auto, legs) {
  route = seq;
  autoEnd = auto;
  total = 0;
  active = -1;
  let distance = 0;
  stops = [{ t: 0, m: 0 }];
  paths = lines.map((line, k) => {
    const i = seq[k],
      j = seq[k + 1],
      time = legs?.[k].duration ?? times[i][j],
      start = total;
    total += time;
    distance += legs?.[k].distance ?? meters[i][j];
    stops.push({ m: distance, t: total });
    const missing = !line;
    line ??= [point(i), point(j)];
    const ps = line.map(project),
      lengths = [0];
    for (let k = 1; k < ps.length; k++)
      lengths.push(
        lengths[k - 1] +
          Math.hypot(ps[k][0] - ps[k - 1][0], ps[k][1] - ps[k - 1][1]),
      );
    return { line, ps, lengths, time, start, missing };
  });
  $("missing").hidden = !paths.some((p) => p.missing);
  stats(distance, total);
  $("list").innerHTML = seq
    .map((id, k) => {
      const [ab, name, city] = states[id],
        { m, t } = stops[k];
      return (
        '<button class="row"><b>' +
        (k === seq.length - 1 ? icon("flag") : k + 1) +
        "</b><div>" +
        name +
        "<small>" +
        city.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
        "</small></div><div>" +
        (k
          ? mi(m) + " mi<small>" + duration(t) + "</small>"
          : "<small>Start</small>") +
        "</div></button>"
      );
    })
    .join("");
  $("list").scrollTop = 0;
  Array.from($("list").children).forEach(
    (el, k) => (el.onclick = () => focusStop(k)),
  );
  seek(0);
}
function focusStop(i) {
  if (searching) return;
  pause();
  seek(0);
  active = i;
  const [x, y] = points[route[i]];
  cx = x - 2550;
  cy = y - 1520;
  zoom = 3;
  highlight(i);
  draw();
}
function highlight(i) {
  const list = $("list"),
    el = list.children[i];
  list.querySelector(".active")?.classList.remove("active");
  if (!el) return;
  el.classList.add("active");
  const d = el.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (d < 0 || d > list.clientHeight - el.offsetHeight)
    list.scrollTop += d - 20;
}
function seek(p) {
  p = Math.max(0, Math.min(1, p));
  progress = p;
  active = -1;
  const k = stops.filter((s) => s.t <= p * total).length - 1;
  $("progress").value = p * 10000;
  $("count").textContent = (p ? Math.min(k + 1, 48) : 0) + " / 48";
  $("playLabel").textContent = p
    ? states[route[k]][0] + " · " + mi(stops[k].m) + " mi"
    : "Play route";
  highlight(p ? k : -1);
  draw();
}
function pause() {
  playing = false;
  $("play").innerHTML = icon("play");
  $("play").ariaLabel = "Play route";
}
$("play").onclick = () => {
  if (playing) return pause();
  resetView();
  if (progress >= 1) seek(0);
  playing = true;
  $("play").innerHTML = icon("pause");
  $("play").ariaLabel = "Pause route";
  let last = null;
  function tick(now) {
    if (!playing) return;
    seek(Math.min(1, progress + (now - (last ?? now)) / 42000));
    last = now;
    if (progress >= 1) pause();
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
};
$("progress").oninput = (e) => {
  pause();
  seek(e.target.value / 10000);
};
function resetView() {
  cx = cy = 0;
  zoom = 1;
  active = -1;
  highlight(-1);
  draw();
}
$("fit").onclick = resetView;
function magnify(f, x = centerX, y = centerY) {
  const z = Math.max(1, Math.min(16, zoom * f));
  cx += ((x - centerX) / scale) * (1 - zoom / z);
  cy += ((y - centerY) / scale) * (1 - zoom / z);
  zoom = z;
  if (zoom === 1) resetView();
  else draw();
}
$("plus").onclick = () => magnify(1.45);
$("minus").onclick = () => magnify(1 / 1.45);
canvas.onwheel = (e) => {
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * 0.0016), e.offsetX, e.offsetY);
};
let drag = null;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.offsetX, e.offsetY, cx, cy];
  $("styles").hidden = true;
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  cx = drag[2] + (drag[0] - e.offsetX) / scale;
  cy = drag[3] + (drag[1] - e.offsetY) / scale;
  draw();
};
canvas.onpointercancel = () => (drag = null);
canvas.onpointerup = (e) => {
  if (!drag) return;
  if (Math.hypot(e.offsetX - drag[0], e.offsetY - drag[1]) < 5) {
    let closest = -1,
      min = 16;
    route.forEach((id, i) => {
      const [x, y] = xy(points[id]),
        d = Math.hypot(x - e.offsetX, y - e.offsetY);
      if (d < min) {
        min = d;
        closest = i;
      }
    });
    if (showSites) {
      let radius = mobile() ? 19 : 13,
        found = -1;
      for (const i of matching) {
        const [x, y] = xy(markers[i]),
          d = Math.hypot(x - e.offsetX, y - e.offsetY);
        if (d < radius) {
          radius = d;
          found = i;
        }
      }
      if (found >= 0) selectSite(found);
      else clearSelection();
    } else if (closest >= 0) focusStop(closest);
    else {
      active = -1;
      highlight(-1);
      draw();
    }
  }
  drag = null;
};
$("layers").onclick = () => ($("styles").hidden = !$("styles").hidden);
Array.from($("styles").children).forEach(
  (b, i) =>
    (b.onclick = () => {
      outline = !!i;
      $("layers").querySelector("span").textContent = b.textContent;
      $("styles").hidden = true;
      draw();
    }),
);
const dialog = document.querySelector("dialog");
function modal(content) {
  document.querySelector("article").innerHTML = content;
  dialog.showModal();
}
$("close").onclick = () => dialog.close();
$("help").onclick = () =>
  modal(`<h2>How it works</h2>
<p>Pick a start and a goal. Auto chooses a finish. Pick the same state twice for a round trip. Use <b>1,203 crossings</b> to highlight all mapped crossings. Search by road, state or crossing number and select the side to start on. The route begins on a road just inside that state, up to about 360 m from the line before road snapping. The button starts the search with your current end and goal.</p>
<p><b>National search.</b> A 99-location driving matrix provides a baseline. V2 then explores state orders using increasingly dense samples of 1,203 crossings on Census primary and secondary roads.</p>
<p><b>Refinement.</b> Amber dots show active crossings. Green and blue lines show proposed connections. The screening graph uses road class speeds and approximates turns and access. Search results are heuristic.</p>
<p><b>Road check.</b> OSRM supplies driving totals and the blue road trace. V2 checks state coverage against Census boundaries, tries removing redundant waypoints, then keeps the better eligible route. The itinerary shows first visits, with cumulative estimates interpolated within each leg.</p>
<p>Custom trips may send coordinates to the public OSRM demo service. If road data is unavailable, V2 marks missing legs with purple dashes. A fixed crossing uses a rough highway-network estimate until the road trace can be verified. Estimates exclude stops, congestion and closures. Verify road access, border requirements and conditions before travel.</p>
<button id="original" class="blue">Load original route</button>`);
dialog.addEventListener("click", (e) => {
  if (e.target.id === "original") {
    dialog.close();
    location.assign(location.href.split("?")[0]);
  }
});
$("export").onclick = () => {
  if (paths.some((p) => p.missing)) {
    modal(
      '<h2>Incomplete road trace</h2><p>Dashed lines connect checkpoints with unavailable road geometry. Totals are estimates until the trace is available. Reload roads to export a complete GPX track.</p><button class="blue" id="retryExport">Retry roads</button>',
    );
    $("retryExport").onclick = () => {
      dialog.close();
      $("missing").click();
    };
    return;
  }
  const gpx =
    '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Route48" xmlns="http://www.topografix.com/GPX/1/1">' +
    route
      .map((id, k) => {
        const [x, y] = k ? paths[k - 1].line.at(-1) : paths[0].line[0];
        return (
          '<wpt lat="' +
          y +
          '" lon="' +
          x +
          '"><name>' +
          (k + 1) +
          " " +
          states[id][2].replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          ", " +
          states[id][0] +
          "</name></wpt>"
        );
      })
      .join("") +
    "<trk><name>Route48</name><trkseg>" +
    paths
      .map((p) =>
        p.line
          .map(([x, y]) => '<trkpt lat="' + y + '" lon="' + x + '"/>')
          .join(""),
      )
      .join("") +
    "</trkseg></trk></gpx>";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([gpx], { type: "application/gpx+xml" }),
  );
  a.download = "Route48.gpx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
function url() {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("from", states[route[0]][0]);
  u.searchParams.set("to", autoEnd ? "auto" : states[route.at(-1)][0]);
  if (tripMode === "meters") u.searchParams.set("goal", "miles");
  if (tripLock >= legacyCount)
    u.searchParams.set("crossing", nodes[tripLock] + 1);
  else if (tripLock >= 0) u.searchParams.set("origin", states[tripLock][2]);
  return u.href;
}
$("share").onclick = () => {
  if (location.protocol === "file:") {
    modal(
      "<h2>Share route</h2><p>This copy is running from a local file. To share a link, host it on GitHub Pages and use Share route there. You can also send someone the exported GPX track.</p>",
    );
    return;
  }
  modal(
    "<h2>Share route</h2><p>" +
      states[route[0]][1] +
      " → " +
      states[route.at(-1)][1] +
      " · " +
      mi(stops.at(-1).m) +
      ' mi</p><input id="link" readonly aria-label="Route URL"><button class="blue" id="copy">' +
      icon("copy") +
      "Copy link</button>",
  );
  $("link").value = url();
  $("link").select();
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url());
      $("copy").textContent = "Copied!";
    } catch {
      $("link").select();
      $("copy").textContent = "Select and copy the link";
    }
  };
};
const options = states
  .slice(0, 48)
  .map(([ab, name], id) => ({ name, id }))
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(({ id, name }) => '<option value="' + id + '">' + name + "</option>")
  .join("");
$("start").innerHTML = options;
$("end").innerHTML =
  '<option value="-1">Auto · Fastest finish</option>' + options;
let mode = "times",
  tripMode = mode,
  tripLock = -1;
function setMode(goal) {
  mode = goal;
  for (const key of ["times", "meters"])
    $(key).setAttribute("aria-pressed", key === goal);
  $("end").options[0].textContent =
    goal === "meters" ? "Auto · Fewest miles" : "Auto · Fastest finish";
}
$("times").onclick = () => setMode("times");
$("meters").onclick = () => setMode("meters");
function selectors(a, b, lock = -1) {
  $("start").value = groups[a];
  $("end").value = groups[b] ?? -1;
  const origin = $("origin"),
    g = groups[a];
  origin.replaceChildren(new Option("Auto start · " + states[g][1], "-1"));
  if (g === 7)
    origin.append(
      new Option("Start near Floriston", "48"),
      new Option("Start near Needles", "7"),
    );
  origin.append(new Option("Pick a crossing on the map…", "map"));
  const group = document.createElement("optgroup");
  group.label = "Start at a crossing";
  const choices = sites.flatMap((site, i) => {
    const id = crossingFromLink(i + 1, g);
    if (id < 0) return [];
    const other = site.slice(3).find((a) => a[0] !== g)[0];
    return [
      new Option(
        states[id][2] +
          " · " +
          states[g][0] +
          "/" +
          states[other][0] +
          " · #" +
          siteCode(i),
        id,
      ),
    ];
  });
  group.append(
    ...choices.sort((a, b) =>
      a.text.localeCompare(b.text, undefined, { numeric: true }),
    ),
  );
  origin.append(group);
  origin.hidden = false;
  origin.value = String(lock);
  origin.dataset.last = origin.value;
  origin.onchange = () => {
    if (origin.value === "map") {
      origin.value = origin.dataset.last;
      togglePicker(true);
      $("siteFilter").value = states[g][1];
      refreshSites();
    } else origin.dataset.last = origin.value;
  };
}
$("start").onchange = () => selectors(+$("start").value, +$("end").value);
$("swap").onclick = () =>
  selectors(
    +$("end").value < 0 ? route.at(-1) : +$("end").value,
    +$("start").value,
  );
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function cachedLines(seq) {
  return seq.slice(1).map((id, i) => cache.get(seq[i] + "-" + id));
}
async function roadLines(seq) {
  const saved = cachedLines(seq);
  if (saved.every(Boolean) && seq.every((i) => i < legacyCount)) return [saved];
  const endpoint =
    "https://router.project-osrm.org/route/v1/driving/" +
    seq.map((i) => point(i).join(",")).join(";") +
    "?overview=full&geometries=geojson&continue_straight=false";
  const result = await (
    await fetch(endpoint, { signal: AbortSignal.timeout(19000) })
  ).json();
  if (result.code !== "Ok") throw Error(result.code);
  const path = result.routes[0].geometry.coordinates;
  let offset = 0;
  const lines = result.waypoints.slice(1).map(({ location: [x, y] }) => {
    const first = offset;
    do {
      offset++;
    } while (
      offset < path.length &&
      (Math.abs(path[offset][0] - x) > 0.000011 ||
        Math.abs(path[offset][1] - y) > 0.000011)
    );
    if (offset >= path.length) throw Error("Missing waypoint");
    return path.slice(first, offset + 1);
  });
  if (
    result.waypoints.some(
      (w, i) =>
        w.distance >
          (seq[i] >= legacyCount && (i === 0 || seq[i] === seq[0])
            ? 250
            : 2500) || region(w.location) !== groups[seq[i]],
    )
  )
    throw Error("Waypoint outside intended state");
  return [lines, result.routes[0].legs];
}
function baselineCost(seq, metric) {
  return seq.slice(1).reduce((sum, id, k) => sum + DATA[metric][seq[k]][id], 0);
}
async function chooseTrip(
  base,
  attempt,
  start,
  end,
  goal,
  lock,
  benchmark,
  caption,
) {
  let result = bundled(start, end, goal, lock);
  const key = goal === "times" ? "duration" : "distance";
  const stored = Object.values(VERIFIED).some(
    (rows) => rows[0][0].join() === attempt.join(),
  );
  const verify = async (seq) => {
    const [lines, legs] = await roadLines(seq);
    if (!legs) return null;
    return checked(seq, lines, legs, end < 0);
  };
  let warning = "",
    canRetry = true;
  if (!stored) {
    try {
      const full = await verify(attempt);
      result = verifiedWinner(result, full, goal);
      if (full) {
        const shorter = shortcut(full);
        if (shorter.length < full.seq.length) {
          caption.textContent =
            "Checking " +
            (full.seq.length - shorter.length) +
            " possible shortcuts";
          await wait(1100);
          result = verifiedWinner(result, await verify(shorter), goal);
        }
      } else
        warning =
          "The new trace did not pass all coverage and endpoint checks.";
    } catch (err) {
      canRetry =
        err.message === "Waypoint outside intended state" ||
        err.message === "NoRoute";
      warning = canRetry
        ? "The road trace could not be verified."
        : "The live road service was unavailable for part of this search.";
    }
  }
  if (lock >= legacyCount) {
    if (!result && canRetry) {
      // A second waypoint set can avoid a failed snap elsewhere on a long trip.
      caption.textContent = "Retrying from your crossing";
      await wait(1100);
      try {
        const alternate = attempt.map((id, k) =>
          k === 0 || id === lock ? id : groupOf[id],
        );
        result = await verify(alternate);
      } catch {}
    }
    if (result) return { result, warning: "" };
    return {
      estimate: attempt,
      warning:
        "Road verification was unavailable. The purple lines connect proposed stops. Distance and time are rough highway estimates from your selected crossing. Retry to verify the drive and enable GPX export.",
    };
  }
  if (result && sumLegs(result, key) <= benchmark) return { result, warning };
  let baseLines = cachedLines(base),
    baseLegs;
  if (baseLines.some((line) => !line)) {
    try {
      caption.textContent = "Checking the original route";
      await wait(1100);
      const [lines, legs] = await roadLines(base);
      if (legs && legs.reduce((s, l) => s + l[key], 0) <= benchmark + 1) {
        baseLines = lines;
        baseLegs = legs;
      }
    } catch {
      warning = "The road service could not supply a complete trace.";
    }
  }
  if (baseLines.every(Boolean)) {
    const legs =
      baseLegs ||
      base.slice(1).map((id, k) => ({
        distance: meters[base[k]][id],
        duration: times[base[k]][id],
      }));
    const verified = checked(base, baseLines, legs, end < 0);
    if (verified) return { result: verified, warning };
  }
  return {
    baseLines,
    baseLegs,
    warning:
      warning ||
      "Showing the original checkpoint estimates. No verified improvement was available.",
  };
}
function displayTrip(outcome, base, auto, benchmark) {
  const { result, warning } = outcome;
  $("missing").textContent = outcome.estimate
    ? "Estimated only · Retry roads"
    : "Dashed legs · Retry roads";
  if (outcome.estimate) {
    const seq = outcome.estimate;
    render(seq, Array(seq.length - 1).fill(null), auto, crossingEstimate(seq));
    lastReport = { warning };
    $("details").textContent = "Unverified estimate";
    $("details").classList.add("fallback");
    return;
  }
  if (!result) {
    render(base, outcome.baseLines, auto, outcome.baseLegs);
    lastReport = { warning };
    $("details").textContent = "Baseline · Details";
    $("details").classList.add("fallback");
    return;
  }
  const { waypoints, parts, totals } = arrivals(result, auto);
  const ids = waypoints.map(([g, name, x, y], k) => {
    const id = locations.length + k;
    states[id] = [...locations[g].slice(0, 2), name, x, y];
    groups[id] = g;
    points[id] = project([x, y]);
    return id;
  });
  render(ids, parts, auto, totals);
  const saved =
    benchmark === null
      ? null
      : Math.max(
          0,
          benchmark - (tripMode === "times" ? total : stops.at(-1).m),
        );
  const through = 48 - new Set(result.seq.map((i) => groupOf[i])).size;
  lastReport = {
    saved,
    benchmark,
    through,
    waypoints: result.seq.length,
    warning,
  };
  $("details").textContent = warning
    ? "48 states · See details"
    : "48 states · " + through + " pass-through";
  $("details").classList.remove("fallback");
}
$("details").onclick = () => {
  const { benchmark, saved, through, waypoints, warning } = lastReport;
  const describe = (x) => (tripMode === "times" ? duration(x) : mi(x) + " mi");
  const table = waypoints
    ? `<p>All 48 states appear in the road trace. The router used ${waypoints} waypoints. It covered ${through} states without a dedicated waypoint.</p>
 ${benchmark === null ? "" : `<p>Original search &nbsp; <b>${describe(benchmark)}</b><br>Selected route &nbsp; <b>${describe(benchmark - saved)}</b><br>Saved &nbsp; <b>${describe(saved)}</b></p>`}
 <p>Markers follow first visits. Cumulative estimates between waypoints use the distance along the trace. Results exclude stops and live traffic.</p>`
    : "";
  modal(
    "<h2>Route details</h2>" +
      (tripLock >= legacyCount
        ? "<p>Start · Crossing #" +
          siteCode(nodes[tripLock]) +
          " · " +
          sitePair(nodes[tripLock]) +
          " from " +
          states[tripLock][1] +
          "</p>"
        : "") +
      table +
      (warning ? "<p>" + warning + "</p>" : ""),
  );
};

$("missing").onclick = () => {
  setMode(tripMode);
  selectors(route[0], autoEnd ? -1 : route.at(-1), tripLock);
  optimize();
};
async function optimize(e) {
  e?.preventDefault();
  if (searching) return;
  const a = +$("start").value,
    b = +$("end").value,
    lock = +$("origin").value,
    pinned = lock >= legacyCount,
    goal = mode,
    step = pinned ? null : optimizer(a, b, goal, lock);
  historyPaths = [];
  selectedSite = -1;
  if (showSites) togglePicker(false);
  $("missing").hidden = true;
  searching = true;
  pause();
  seek(0);
  resetView();
  const oldLabel = $("details").textContent;
  const locked = [
    "details",
    "crossings",
    "origin",
    "meters",
    "times",
    "run",
    "swap",
    "start",
    "end",
    "share",
    "export",
  ];
  locked.forEach((id) => ($(id).disabled = true));
  $("run").textContent = "Optimizing…";
  $("player").hidden = true;
  $("search").hidden = false;
  const title = $("search").querySelector("strong"),
    sub = $("search").querySelector("small"),
    bar = $("search").querySelector("span");
  const started = performance.now();
  try {
    $("search").querySelector("output").textContent = "Comparing state orders";
    if (pinned) {
      $("miles").textContent = "—";
      $("time").textContent = "—";
      $("list").style.opacity = ".38";
      $("search").querySelector("output").textContent =
        "Crossing #" + siteCode(nodes[lock]) + " · " + states[lock][2];
    }
    for (let frame = 0; !pinned && frame < 180; frame++) {
      const s = step(frame);
      if (!trial || s.score < trial.score) {
        $("list").style.opacity = ".38";
        stats(
          s.best
            .slice(1)
            .reduce((sum, id, k) => sum + meters[s.best[k]][id], 0),
          s.best.slice(1).reduce((sum, id, k) => sum + times[s.best[k]][id], 0),
        );
      }
      trial = { ...s, frame };
      if (frame % 2 === 0 || frame === 179) {
        historyPaths.push(s.current.map((i) => points[i]));
        if (historyPaths.length > 6) historyPaths.shift();
        title.textContent = "01  /  National search";
        $("search").querySelector("output").textContent =
          fmt(s.tested) + " orders tested";
        sub.textContent =
          goal === "times"
            ? "Best drive time  ·  " + duration(s.score)
            : "Best distance  ·  " + mi(s.score) + " mi";
        bar.style.width = (frame + 1) / 6 + "%";
        draw();
      }
      const delay =
        started + (frame + 1) * (reduceMotion ? 0 : 11) - performance.now();
      if (delay > 0) await wait(delay);
      else if (frame % 6 === 0) await wait(0);
    }
    // The 99-location matrix has no row for arbitrary crossings. Start the
    // crossing search directly, with the chosen anchor fixed in all phases.
    const base = pinned
        ? [
            lock,
            ...order.filter((i) => i !== a && i !== b),
            ...(b < 0 ? [] : [a === b ? lock : b]),
          ]
        : trial.best,
      benchmark = pinned ? null : trial.score;
    if (!pinned) $("stats").setAttribute("data-baseline", "");
    $("details").textContent = "Searching crossings…";
    const search = crossSearch(base, a, b, goal, lock);
    historyPaths = [];
    const clock = performance.now();
    for (let f = 0; f < 108; f++) {
      const s = search(f);
      trial = { ...s, frame: f };
      if (f % 2 === 0 || f === 107) {
        historyPaths.push(s.current.map((i) => points[i]));
        if (historyPaths.length > 6) historyPaths.shift();
        title.textContent = pinned
          ? ["Border crossings", "Regional refinement", "Detailed search"][
              s.stage
            ]
          : [
              "02  /  Border crossings",
              "03  /  Regional refinement",
              "04  /  Detailed search",
            ][s.stage];
        sub.textContent =
          fmt(s.active.length) +
          " active crossings · " +
          fmt(s.tested) +
          " orders";
        $("search").querySelector("output").textContent =
          "Screening estimate · " +
          (goal === "times" ? duration(s.score) : mi(s.score) + " mi");
        bar.style.width = (pinned ? f * 0.8 : 30 + f * 0.52) + "%";
        draw();
      }
      const delay =
        clock + (f + 1) * (reduceMotion ? 0 : 34) - performance.now();
      if (delay > 0) await wait(delay);
      else if (f % 3 === 0) await wait(0);
    }
    title.textContent = pinned
      ? "Road verification"
      : "05  /  Road verification";
    sub.textContent = "Checking all 48 state boundaries";
    $("search").querySelector("output").textContent =
      "Comparing with the baseline";
    await wait(reduceMotion ? 0 : 220);
    const outcome = await chooseTrip(
      base,
      trial.best,
      a,
      b,
      goal,
      lock,
      benchmark,
      sub,
    );
    bar.style.width = "100%";
    await wait(reduceMotion ? 0 : 200);
    trial = null;
    tripMode = goal;
    tripLock = lock;
    displayTrip(outcome, base, b < 0, benchmark);
    if (location.protocol !== "file:") history.replaceState(null, "", url());
  } catch (err) {
    console.error(err);
    $("details").textContent = oldLabel;
    setMode(tripMode);
    selectors(route[0], autoEnd ? -1 : route.at(-1), tripLock);
    stats(stops.at(-1).m, total);
    if (dialog.open) dialog.close();
    modal(
      '<h2>Road data unavailable</h2><p>The routing service could not load this trip. The previous route is still displayed. Check your connection and try again.</p><button id="retry" class="blue">Retry</button>',
    );
    $("retry").onclick = () => {
      dialog.close();
      setMode(goal);
      selectors(a, b, lock);
      optimize();
    };
  } finally {
    trial = null;
    $("stats").removeAttribute("data-baseline");
    searching = false;
    $("list").style.opacity = "";
    draw();
    locked.forEach((id) => ($(id).disabled = false));
    $("run").innerHTML = icon("zap") + "Optimize route";
    $("player").hidden = false;
    $("search").hidden = true;
  }
}
document.querySelector("form").onsubmit = optimize;
terrain.onload = draw;
terrain.src = "terrain.webp";
window.onresize = size;
document.fonts.ready.then(draw);
const params = new URLSearchParams(location.search),
  stateId = (key) => states.findIndex((s) => s[0] === params.get(key));
const first = stateId("from"),
  last = stateId("to");
const initial = [
  0, 1, 53, 54, 4, 5, 6, 7, 8, 10, 62, 11, 12, 13, 67, 20, 15, 16, 17, 71, 19,
  73, 75, 74, 76, 32, 22, 21, 80, 24, 26, 25, 27, 85, 29, 30, 88, 89, 90, 39,
  40, 93, 94, 96, 44, 95, 46, 98,
];
setMode(params.get("goal") === "miles" ? "meters" : "times");
selectors(
  first < 0 ? initial[0] : first,
  last,
  params.has("crossing")
    ? crossingFromLink(params.get("crossing"), first)
    : first === 7
      ? ([7, 48].find((id) => states[id][2] === params.get("origin")) ?? -1)
      : -1,
);
size();
displayTrip(
  { result: bundled(0, -1, "times", -1) },
  initial,
  true,
  baselineCost(initial, "times"),
);
if (
  first >= 0 &&
  (first !== initial[0] ||
    last >= 0 ||
    mode !== "times" ||
    +$("origin").value >= legacyCount)
)
  optimize();
