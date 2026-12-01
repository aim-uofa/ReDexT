"use strict";

const data = window.REDEXT_DATA;
const byId = id => document.getElementById(id);
const metricNames = {sr: "SR", strictSr: "Strict-SR", hcr: "HCR"};
const rateMetrics = Object.keys(metricNames);
const basicMetrics = ["sr", "hcr"];
const checkpointOpacity = {2000: 0.5, 4000: 0.75, 10000: 1};
const metricTip = byId("metric-tip");
let metricTarget = null;
let tipTimer;
const signedPoints = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero",
});
const colors = {
  gold: "#e1b84e", goldLine: "#98711c", blue: "#7098b7", blueLine: "#416e8b",
  violet: "#a08bab", violetLine: "#775987", green: "#87a08b",
  rust: "#bd8c7b", rustLine: "#9a5547", gray: "#a3a9a2",
};
const errorMetrics = [
  {key: "position", label: "Object position error in centimeters", scale: 100},
  {key: "rotation", label: "Object rotation error in radians", scale: 1},
];
const trackingStyles = {
  ReDexT: [colors.goldLine, ""],
  ManipTrans: [colors.violetLine, "6 3"],
  FlashDexRetarget: [colors.rustLine, "3 3"],
  DexTrack: ["#496f57", "8 3 2 3"],
  Sharpa: [colors.goldLine, ""],
  Allegro: [colors.blueLine, "6 3"],
  Inspire: [colors.violetLine, "3 3"],
  XHand: ["#496f57", "8 3 2 3"],
  Shadow: ["#57615d", "2 3"],
  "Bimanual Sharpa": [colors.goldLine, ""],
};

const state = {
  benchmarkMetric: "sr",
  stage: "stage1", trainingMetric: "sr", update: "0",
  mode: "single", adaptationMetric: "sr", series: 2, point: 7,
  comparison: {metric: "sr", series: 0, point: 0},
  handMode: "hands",
};

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buttons(host, choices, onSelect, decorate) {
  host.replaceChildren(...choices.map(([key, label]) => {
    const button = element("button");
    button.type = "button";
    button.dataset.value = key;
    button.setAttribute("aria-pressed", "false");
    if (decorate) decorate(button, key, label);
    else button.textContent = label;
    button.addEventListener("click", () => onSelect(key));
    return button;
  }));
}

function markSelected(host, value) {
  for (const button of host.querySelectorAll("button[data-value]")) {
    button.setAttribute("aria-pressed", String(button.dataset.value === String(value)));
  }
}

function metricButtons(host, metrics, onSelect) {
  buttons(host, metrics.map(metric => [metric, metricNames[metric]]), onSelect, (button, metric, label) => {
    button.textContent = label;
    const definitions = ["metric-" + metric];
    if (metric !== "hcr") definitions.push("metric-coverage");
    describeMetric(button, ...definitions);
  });
}

function hideMetricTip() {
  clearTimeout(tipTimer);
  metricTarget = null;
  metricTip.hidden = true;
}

function placeMetricTip() {
  if (!metricTarget) return;
  const bounds = metricTarget.getBoundingClientRect();
  if (!metricTarget.isConnected || bounds.bottom < 0 || bounds.top > innerHeight) {
    hideMetricTip();
    return;
  }
  const margin = 8;
  const left = bounds.left + (bounds.width - metricTip.offsetWidth) / 2;
  const maxLeft = document.documentElement.clientWidth - metricTip.offsetWidth - margin;
  const below = bounds.bottom + 5;
  const top = below + metricTip.offsetHeight < innerHeight - margin
    ? below : Math.max(margin, bounds.top - metricTip.offsetHeight - 5);
  metricTip.style.left = Math.max(margin, Math.min(left, maxLeft)) + "px";
  metricTip.style.top = top + "px";
}

function scheduleTipDismissal() {
  if (metricTarget?.matches(":focus-visible")) return;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(hideMetricTip, 150);
}

function describeMetric(button, ...ids) {
  button.setAttribute("aria-describedby", ids.join(" "));
  function show() {
    clearTimeout(tipTimer);
    metricTarget = button;
    metricTip.textContent = ids.map(id => byId(id).textContent).join(" ");
    metricTip.hidden = false;
    placeMetricTip();
  }
  button.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") show(); });
  button.addEventListener("pointerleave", event => {
    if (event.pointerType !== "touch" && metricTarget === button) scheduleTipDismissal();
  });
  button.addEventListener("focus", () => { if (button.matches(":focus-visible")) show(); });
  button.addEventListener("blur", () => {
    if (metricTarget === button && !button.matches(":hover") && !metricTip.matches(":hover")) hideMetricTip();
  });
  button.addEventListener("pointerup", event => { if (event.pointerType === "touch") show(); });
}

metricTip.addEventListener("pointerenter", () => clearTimeout(tipTimer));
metricTip.addEventListener("pointerleave", scheduleTipDismissal);
document.addEventListener("pointerdown", event => {
  if (metricTarget && !metricTarget.contains(event.target) && !metricTip.contains(event.target)) hideMetricTip();
});
document.addEventListener("keydown", event => { if (event.key === "Escape") hideMetricTip(); });
window.addEventListener("scroll", placeMetricTip, {passive: true});
window.addEventListener("resize", placeMetricTip);

const protocolDetails = byId("protocol-details");
function openLinkedProtocol() {
  if (location.hash === "#protocol") protocolDetails.open = true;
}
document.querySelector('.contents a[href="#protocol"]').addEventListener("click", () => { protocolDetails.open = true; });
window.addEventListener("hashchange", openLinkedProtocol);
openLinkedProtocol();

function asPercent([mean, sd]) {
  return sd === undefined ? mean.toFixed(2) + "%" : mean.toFixed(2) + " ± " + sd.toFixed(2) + "%";
}

function checkpointLabel(update) {
  return Number(update) === 0 ? "Zero-shot" : Number(update).toLocaleString("en-US") + " updates";
}

function table(host, headings, rows) {
  host.innerHTML = '<div class="table-scroll"><table class="data-table"><thead><tr>' +
    headings.map(head => '<th scope="col">' + escape(head) + '</th>').join("") +
    "</tr></thead><tbody>" + rows.map(([name, ...values]) =>
      '<tr><th scope="row">' + escape(name) + "</th>" +
      values.map(value => "<td>" + escape(value) + "</td>").join("") + "</tr>"
    ).join("") + "</tbody></table></div>";
}

function bindPlayback(host, video, advanceCase) {
  const play = host.querySelector(".video-play");
  const timeline = host.querySelector(".video-time");
  const clock = host.querySelector(".video-clock");
  const error = host.querySelector(".video-error");
  const speed = host.querySelector(".video-speed");
  const autoAdvance = host.querySelector(".video-auto-advance");
  const gallery = host.querySelector(".rendered-gallery");
  const viewport = video.parentElement;
  const poster = viewport.querySelector(".rendered-poster");
  let inView = false;
  let wantsPlayback = true;
  let firstFrame;

  function update() {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const time = video.currentTime;
    timeline.max = duration;
    timeline.value = time;
    timeline.setAttribute("aria-valuetext", time.toFixed(2) + " seconds of " + duration.toFixed(2));
    clock.textContent = time.toFixed(2) + " / " + duration.toFixed(2) + " s";
    play.textContent = video.paused ? "Play" : "Pause";
  }

  function showError() {
    const file = element("a", "", "Save MP4");
    file.href = video.src;
    file.download = "";
    error.replaceChildren("Playback failed. ", file);
    error.hidden = false;
    poster.hidden = false;
  }

  function playVideo() {
    video.play().catch(reason => {
      if (reason.name === "AbortError") return;
      if (reason.name === "NotAllowedError") {
        error.textContent = "Select Play to start the video.";
        error.hidden = false;
      } else showError();
    });
  }

  function isActive() {
    return inView && !host.hidden && !document.hidden;
  }

  function syncPlayback() {
    if (wantsPlayback && isActive()) playVideo();
    else video.pause();
  }

  for (const event of ["emptied", "durationchange", "timeupdate", "pause", "play", "ended"]) {
    video.addEventListener(event, update);
  }
  video.addEventListener("loadeddata", () => {
    if (typeof video.requestVideoFrameCallback === "function") {
      if (firstFrame !== undefined) video.cancelVideoFrameCallback(firstFrame);
      firstFrame = video.requestVideoFrameCallback(() => {
        firstFrame = undefined;
        if (video.readyState >= 2 && video.currentSrc === video.src) poster.hidden = true;
      });
    } else poster.hidden = true;
  });
  video.addEventListener("playing", () => { error.hidden = true; });
  video.addEventListener("error", showError);
  video.addEventListener("ended", () => {
    if (wantsPlayback && isActive() && video.ended && !video.loop) advanceCase();
  });
  timeline.addEventListener("input", () => {
    if (video.readyState >= 1) video.currentTime = Number(timeline.value);
  });
  play.addEventListener("click", () => {
    wantsPlayback = video.paused;
    if (wantsPlayback) playVideo();
    else video.pause();
  });
  speed.addEventListener("change", () => {
    const rate = Number(speed.value);
    for (const control of document.querySelectorAll(".video-speed")) {
      control.value = speed.value;
      const movie = control.closest(".rendered-stage").querySelector("video");
      movie.defaultPlaybackRate = rate;
      movie.playbackRate = rate;
    }
  });
  autoAdvance.addEventListener("click", () => {
    const loop = !video.loop;
    for (const control of document.querySelectorAll(".video-auto-advance")) {
      control.setAttribute("aria-checked", String(!loop));
      control.closest(".rendered-stage").querySelector("video").loop = loop;
    }
  });
  video.muted = true;
  const threshold = 0.02;
  const visibility = new IntersectionObserver(entries => {
    const entry = entries.find(item => item.target === gallery);
    if (entry) inView = entry.intersectionRatio >= threshold;
    syncPlayback();
  }, {threshold});
  visibility.observe(gallery);
  visibility.observe(viewport);
  document.addEventListener("visibilitychange", syncPlayback);
  update();
  return syncPlayback;
}

function errorTickStep(peak) {
  if (peak === 0) return 1;
  const rough = peak / 4;
  const base = 10 ** Math.floor(Math.log10(rough));
  return base * ([1, 2, 5].find(step => step >= rough / base) ?? 10);
}

function drawTrackingPlot(host, width, errors, metric) {
  const height = 143;
  const left = 41;
  const right = width - 14;
  const top = 7;
  const bottom = 106;
  const maximum = Math.max(...errors.tracks.flatMap(track => track[metric.key])) * metric.scale;
  const step = errorTickStep(maximum);
  const x = frame => left + (right - left) * frame / errors.frameCount;
  const y = value => bottom - (bottom - top) * value * metric.scale / (4 * step);
  const ticks = [];
  for (const index of [0, 1, 2, 3, 4]) {
    const value = index * step;
    const py = y(value / metric.scale);
    ticks.push(`<line x1="${left}" x2="${right}" y1="${py}" y2="${py}" stroke="#e4e7de"></line>`);
    ticks.push(`<text x="${left - 6}" y="${py + 4}" text-anchor="end">${Number(value.toPrecision(3))}</text>`);
  }
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    const frame = fraction * errors.frameCount;
    const px = x(frame);
    ticks.push(`<line x1="${px}" x2="${px}" y1="${top}" y2="${bottom}" stroke="#eef0e9"></line>`);
    const anchor = fraction === 0 ? "start" : fraction === 1 ? "end" : "middle";
    ticks.push(`<text x="${px}" y="${bottom + 15}" text-anchor="${anchor}">${Number((frame / errors.fps).toPrecision(3))}</text>`);
  }
  const paths = errors.tracks.map(track => {
    const [color, dash] = trackingStyles[track.view];
    const values = track[metric.key];
    const points = values.map((value, index) => x(index).toFixed(2) + "," + y(value).toFixed(2)).join(" ");
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.7" stroke-dasharray="${dash}" stroke-linejoin="round"></polyline>`;
  });
  const markers = errors.tracks.map(track => {
    const [color] = trackingStyles[track.view];
    return `<circle class="tracking-marker" r="3" fill="#fff" stroke="${color}" stroke-width="1.6" visibility="hidden"></circle>`;
  });
  host.innerHTML = `<svg class="chart-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"
    role="img" aria-label="${metric.label} over video time">
    ${ticks.join("")}${paths.join("")}
    <line class="tracking-cursor" y1="${top}" y2="${bottom}" stroke="#364740" stroke-dasharray="3 3" visibility="hidden"></line>
    ${markers.join("")}
    <text class="axis-label" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">Video time / s</text>
    </svg>`;
  const svg = host.firstElementChild;
  const cursor = svg.querySelector(".tracking-cursor");
  const dots = [...svg.querySelectorAll(".tracking-marker")];
  return {
    showFrame(frame) {
      const px = x(frame);
      cursor.setAttribute("x1", px);
      cursor.setAttribute("x2", px);
      cursor.setAttribute("visibility", "visible");
      dots.forEach((dot, index) => {
        const value = errors.tracks[index][metric.key][frame];
        dot.setAttribute("visibility", value === undefined ? "hidden" : "visible");
        if (value !== undefined) {
          dot.setAttribute("cx", px);
          dot.setAttribute("cy", y(value));
        }
      });
    },
    seekTime(clientX) {
      const bounds = svg.getBoundingClientRect();
      const coordinate = (clientX - bounds.left) * width / bounds.width;
      const frame = Math.round((coordinate - left) * errors.frameCount / (right - left));
      const selected = Math.max(0, Math.min(frame, errors.frameCount - 1));
      return (selected + 0.5) / errors.fps;
    },
  };
}

function bindTrackingErrors(panel, video) {
  const hosts = [...panel.querySelectorAll(".tracking-plot")];
  const legend = panel.querySelector(".tracking-legend");
  const timeLabel = panel.querySelector(".tracking-time");
  let errors = null;
  let plots = [];
  let plotWidths = [];
  let readouts = [];
  let frame = -1;
  let started = false;

  function drawPlots() {
    if (!errors) return;
    const widths = hosts.map(host => Math.floor(host.clientWidth));
    if (widths.some(width => width === 0) || widths.every((width, index) => width === plotWidths[index])) return;
    plotWidths = widths;
    plots = hosts.map((host, index) => drawTrackingPlot(host, widths[index], errors, errorMetrics[index]));
    if (frame >= 0) plots.forEach(plot => plot.showFrame(frame));
  }

  function update(mediaTime) {
    if (!errors || !started || video.readyState < 2 || video.currentSrc !== video.src) return;
    const next = Math.min(errors.frameCount - 1, Math.floor((mediaTime + 1e-6) * errors.fps));
    if (next === frame) return;
    frame = next;
    timeLabel.textContent = (frame / errors.fps).toFixed(2) + " s · Frame " + (frame + 1);
    plots.forEach(plot => plot.showFrame(frame));
    errors.tracks.forEach((track, index) => {
      readouts[index].textContent = frame < track.position.length
        ? (100 * track.position[frame]).toFixed(2) + " cm · " + track.rotation[frame].toFixed(3) + " rad"
        : "No sample";
    });
  }

  for (const event of ["play", "seeking"]) {
    video.addEventListener(event, () => { started = true; });
  }
  video.addEventListener("seeked", () => update(video.currentTime));
  if (typeof video.requestVideoFrameCallback === "function") {
    function onFrame(_, metadata) {
      update(metadata.mediaTime);
      video.requestVideoFrameCallback(onFrame);
    }
    video.requestVideoFrameCallback(onFrame);
  } else {
    video.addEventListener("timeupdate", () => update(video.currentTime));
  }
  hosts.forEach((host, index) => {
    host.addEventListener("click", event => {
      if (plots[index] && video.readyState >= 1) video.currentTime = plots[index].seekTime(event.clientX);
    });
  });
  new ResizeObserver(drawPlots).observe(panel);

  return function selectErrors(selection) {
    errors = selection;
    started = false;
    frame = -1;
    plots = [];
    plotWidths = [];
    panel.hidden = !errors;
    if (!errors) return;
    timeLabel.textContent = "Play or seek for frame values";
    readouts = [];
    legend.replaceChildren(...errors.tracks.map(track => {
      const [color, dash] = trackingStyles[track.view];
      const key = element("dt");
      const swatch = element("span", "legend-line" + (dash ? " dashed" : ""));
      swatch.style.color = color;
      swatch.setAttribute("aria-hidden", "true");
      key.append(swatch, element("span", "", track.view));
      const value = element("dd");
      readouts.push(value);
      const row = element("div");
      row.append(key, value);
      return row;
    }));
    drawPlots();
  };
}

function mountRenderedGallery(host, group) {
  const {cases, views} = data.videoGalleries[group];
  if (!cases.length) return;
  host.append(byId("rendered-gallery").content.cloneNode(true));
  if (group === "methods") {
    host.querySelector(".video-condition strong").textContent = "Zero-shot execution and per-trajectory fitting";
  }
  const select = host.querySelector(".rendered-case");
  const previous = host.querySelector(".case-prev");
  const next = host.querySelector(".case-next");
  const count = host.querySelector(".case-count");
  const viewport = host.querySelector(".rendered-viewport");
  const video = viewport.querySelector("video");
  const poster = viewport.querySelector(".rendered-poster");
  const view = host.querySelector(".rendered-view");
  const error = host.querySelector(".video-error");
  const selectErrors = bindTrackingErrors(host.querySelector(".tracking-errors"), video);
  const viewLabels = views.map(name => element("span", ["ReDexT", "Sharpa", "Bimanual Sharpa"].includes(name) ? "policy-view" : "", name));
  viewport.querySelector(".rendered-labels").append(...viewLabels);
  viewport.classList.toggle("is-tiled", views.length > 1);
  view.hidden = views.length === 1;
  view.append(new Option("All views", "-1"), ...views.map((name, index) => new Option(name, String(index))));
  select.append(...cases.map((entry, index) => new Option(entry.title, String(index))));

  function selectView() {
    const tile = Number(view.value);
    viewport.classList.toggle("is-zoomed", tile >= 0);
    viewport.style.setProperty("--view-left", (-100 * (tile % 3)) + "%");
    viewport.style.setProperty("--view-top", (-100 * Math.floor(tile / 3)) + "%");
    viewLabels.forEach((label, index) => { label.hidden = tile >= 0 && tile !== index; });
    const title = cases[select.selectedIndex].title;
    video.setAttribute("aria-label", views[tile] ? title + " · " + views[tile] : title);
  }

  function showCase(index) {
    const source = "assets/rendered/" + group + "/" + cases[index].id;
    video.pause();
    error.hidden = true;
    select.selectedIndex = index;
    count.textContent = (index + 1) + " / " + cases.length;
    selectErrors(cases[index].errors);
    poster.src = source + ".webp";
    poster.hidden = false;
    video.src = source + ".mp4";
    video.load();
    selectView();
    syncPlayback();
  }

  function stepCase(offset) {
    showCase((select.selectedIndex + offset + cases.length) % cases.length);
  }

  const syncPlayback = bindPlayback(host, video, () => stepCase(1));
  previous.disabled = next.disabled = cases.length === 1;
  select.addEventListener("change", () => showCase(select.selectedIndex));
  previous.addEventListener("click", () => stepCase(-1));
  next.addEventListener("click", () => stepCase(1));
  view.addEventListener("change", selectView);
  showCase(0);
}

function barChart(host, rows, metric) {
  const values = rows.map(({name, caption, pair}) => [name, caption, asPercent(pair)].filter(Boolean).join(", "));
  const summary = metricNames[metric] + " in percent. " + values.join(". ");
  host.innerHTML = '<div class="bar-chart" role="img" aria-label="' + escape(summary) + '">' +
    '<div class="bar-axis">' + [0, 25, 50, 75, 100].map(n => "<span>" + n + "%</span>").join("") + "</div>" +
    rows.map(({name, caption, pair: [mean, sd], color, segments}) => {
      const low = Math.max(0, mean - (sd ?? 0));
      const high = Math.min(100, mean + (sd ?? 0));
      const bars = (segments ?? [{left: 0, width: mean}]).map(segment =>
        '<span class="bar' + (segment.zeroShot ? ' bar-zero' : '') + '"' +
        (segment.label ? ' title="' + escape(segment.label) + '"' : '') +
        ' style="left:' + segment.left + '%;width:' + segment.width + '%;background-color:' + color +
        ';opacity:' + (segment.opacity ?? 1) + '"></span>').join("");
      return '<div class="bar-label">' + escape(name) +
        (caption ? "<small>" + escape(caption) + "</small>" : "") + '</div><div class="bar-track">' + bars +
        (sd !== undefined ? '<span class="bar-sd" style="left:' + low + '%;width:' + (high - low) + '%"></span>' : "") +
        '</div><div class="bar-value">' + mean.toFixed(2) +
        (sd !== undefined ? '<br><small>± ' + sd.toFixed(2) + '</small>' : "") + "</div>";
    }).join("") + "</div>";
}

function showBenchmark() {
  const palette = {
    "IK-only": colors.gray, SPIDER: colors.blue, ManipTrans: colors.violet,
    DexTrack: colors.green, FlashDexRetarget: colors.rust, "ReDexT Zero-shot": colors.gold,
  };
  const rows = [...data.benchmark].sort((a, b) => b[state.benchmarkMetric][0] - a[state.benchmarkMetric][0]);
  markSelected(byId("benchmark-metrics"), state.benchmarkMetric);
  barChart(byId("benchmark-chart"), rows.map(row => ({
    name: row.name,
    caption: row.fit === "None" ? "No target fitting" : "Per-trajectory fitting",
    pair: row[state.benchmarkMetric],
    color: palette[row.name] || colors.gray,
  })), state.benchmarkMetric);
  const [first, second] = rows;
  const gap = first[state.benchmarkMetric][0] - second[state.benchmarkMetric][0];
  byId("benchmark-observation").textContent = first.name.replace("Zero-shot", "zero-shot") + " leads the next method, " +
    second.name + ", by " + gap.toFixed(1) + " percentage points in mean " + metricNames[state.benchmarkMetric] +
    " on this benchmark.";
}

function trainingName(name) {
  if (name === "Stage 1" || name === "Stage 2") return name + ", full";
  return name.replace("w/o ", "Without ");
}

function trainingSegments(points, metric, selectedUpdate) {
  const mean = points[selectedUpdate][metric][0];
  const segments = [];
  let left = 0;
  for (const [update, result] of Object.entries(points)) {
    if (Number(update) > Number(selectedUpdate)) break;
    const pair = result[metric];
    const end = Math.min(mean, pair[0]);
    if (end <= left) continue;
    segments.push({
      left, width: end - left, zeroShot: update === "0",
      opacity: checkpointOpacity[update],
      label: checkpointLabel(update) + " · " + asPercent(pair),
    });
    left = end;
  }
  return segments;
}

function showTraining() {
  markSelected(byId("training-stages"), state.stage);
  markSelected(byId("training-metrics"), state.trainingMetric);
  markSelected(byId("training-update"), state.update);
  const variants = data.training[state.stage];
  const rows = variants.map((row, index) => ({
    name: trainingName(row.name),
    pair: row.points[state.update][state.trainingMetric],
    color: index === 0 ? colors.gold : colors.blue,
    segments: trainingSegments(row.points, state.trainingMetric, state.update),
  }));
  const metric = metricNames[state.trainingMetric];
  const note = byId("training-observation");
  const stageOne = state.stage === "stage1";
  if (state.update === "0" && state.stage === "stage1") {
    note.textContent = "With control augmentation, mean zero-shot " + metric + " rises from " +
      rows[1].pair[0].toFixed(2) + "% to " + rows[0].pair[0].toFixed(2) + "%.";
  } else if (state.update === "0") {
    note.textContent = "At the same training budget, task expansion raises mean zero-shot " + metric + " from " +
      rows[1].pair[0].toFixed(2) + "% to " + rows[0].pair[0].toFixed(2) + "%.";
  } else {
    const gap = rows[0].pair[0] - rows[1].pair[0];
    const zeroGap = variants[0].points[0][state.trainingMetric][0] - variants[1].points[0][state.trainingMetric][0];
    const component = stageOne ? "control augmentation" : "task expansion";
    note.textContent = "After " + checkpointLabel(state.update) + ", the mean " + metric + " gap for " + component +
      " is " + gap.toFixed(1) + " percentage points, compared with " + zeroGap.toFixed(1) + " points at zero-shot.";
  }
  byId("training-source").textContent = (stageOne
    ? "Main paper Table 2. Each Stage 1 variant trains for 50k updates. "
    : "Main paper Table 3. The training budget is 100k updates for all variants. ") +
    "Each variant adapts a shared policy from its own zero-shot checkpoint. Hatching marks zero-shot and successive shades show gains at measured adaptation checkpoints. " +
    "Whiskers show sample SD at the selected checkpoint over three seeds on 256 cases.";
  barChart(byId("training-chart"), rows, state.trainingMetric);
}

function selectTrainingStage(stage) {
  state.stage = stage;
  const available = Object.keys(data.training[stage][0].points);
  if (!available.includes(state.update)) state.update = "0";
  buttons(byId("training-update"), available.map(update => [update, update === "0" ? "Zero-shot" : Number(update) / 1000 + "k"]), update => {
    state.update = update;
    showTraining();
  }, (button, update, label) => {
    const swatch = element("span", "checkpoint-swatch" + (update === "0" ? " bar-zero" : ""));
    swatch.style.backgroundColor = colors.blue;
    swatch.style.opacity = checkpointOpacity[update] ?? 1;
    swatch.setAttribute("aria-hidden", "true");
    button.append(swatch, label);
  });
  showTraining();
}

function activeSeries() {
  return data[state.mode];
}

function seriesStyle(index, compareMethods = state.mode === "shared") {
  if (index === 0) return {fill: colors.gold, line: colors.goldLine, dash: ""};
  if (index === 1) return compareMethods
    ? {fill: colors.rust, line: colors.rustLine, dash: "7 4"}
    : {fill: colors.blue, line: colors.blueLine, dash: "7 4"};
  return {fill: colors.violet, line: colors.violetLine, dash: "2 4"};
}

function curveLegend(host, series, onSelect, styleFor) {
  buttons(host, series.map((row, index) => [String(index), row.name]), onSelect, (button, key, label) => {
    const style = styleFor(Number(key));
    const symbol = element("span", "legend-line" + (style.dash ? " dashed" : ""));
    symbol.style.color = style.line;
    symbol.setAttribute("aria-hidden", "true");
    button.append(symbol, element("span", "", label));
    if (label === "Seen objects" || label === "Unseen objects") describeMetric(button, "metric-exposure");
  });
}

function drawRateCurves(host, series, metric, selection, axis, styleFor) {
  const width = Math.max(258, Math.floor(host.clientWidth));
  const height = width < 500 ? 235 : 282;
  const plot = {left: 35, right: width - 17, top: 20, bottom: height - 44};
  const x = value => plot.left + (plot.right - plot.left) * value / axis.max;
  const pointX = point => x(axis.value(point));
  const y = value => plot.bottom - (plot.bottom - plot.top) * Math.min(100, Math.max(0, value)) / 100;
  const selected = series[selection.series].points[selection.point];
  const lines = [];
  const paths = [];
  const markers = [];

  for (const percent of [0, 25, 50, 75, 100]) {
    lines.push('<line x1="' + plot.left + '" x2="' + plot.right + '" y1="' + y(percent) + '" y2="' +
      y(percent) + '" stroke="#e4e7de"></line><text x="' + (plot.left - 7) + '" y="' + (y(percent) + 4) +
      '" text-anchor="end">' + percent + "</text>");
  }
  for (const value of axis.ticks) {
    lines.push('<line x1="' + x(value) + '" x2="' + x(value) + '" y1="' + plot.top + '" y2="' +
      plot.bottom + '" stroke="#eef0e9"></line><text x="' + x(value) + '" y="' + (plot.bottom + 18) +
      '" text-anchor="middle">' + value + "</text>");
  }
  lines.push('<text class="axis-label" x="' + plot.left + '" y="11">' + metricNames[metric] + ' (%)</text>');
  lines.push('<text class="axis-label" x="' + ((plot.right + plot.left) / 2) + '" y="' + (height - 6) +
    '" text-anchor="middle">' + escape(axis.label) + "</text>");
  lines.push('<line x1="' + pointX(selected) + '" x2="' + pointX(selected) + '" y1="' + plot.top + '" y2="' +
    plot.bottom + '" stroke="#889890" stroke-dasharray="3 4"></line>');
  for (const [index, row] of series.entries()) {
    const {fill, line, dash} = styleFor(index);
    const segments = [[]];
    for (const [step, point] of row.points.entries()) {
      if (point.breakBefore) {
        const previous = row.points[step - 1];
        const x1 = pointX(previous);
        const x2 = pointX(point);
        const y1 = y(previous[metric][0]);
        const y2 = y(point[metric][0]);
        paths.push('<line class="checkpoint-gap" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
          '"><title>' + escape(row.name + " checkpoints unavailable during initialization") + '</title></line>');
        paths.push('<text x="' + ((x1 + x2) / 2) + '" y="' + ((y1 + y2) / 2 + 14) +
          '" text-anchor="middle">N/A</text>');
        segments.push([]);
      }
      segments.at(-1).push(point);
    }
    for (const segment of segments) {
      if (segment.length < 2) continue;
      const bandPoint = (point, sign) => pointX(point) + "," + y(point[metric][0] + sign * point[metric][1]);
      const upper = segment.map(point => bandPoint(point, 1));
      const lower = [...segment].reverse().map(point => bandPoint(point, -1));
      lines.push('<polygon points="' + upper.concat(lower).join(" ") + '" fill="' + fill + '" fill-opacity="0.25"></polygon>');
      const path = segment.map(point => pointX(point) + "," + y(point[metric][0])).join(" ");
      paths.push('<polyline fill="none" stroke="' + line + '" stroke-width="2" stroke-linejoin="round" stroke-dasharray="' +
        dash + '" points="' + path + '"></polyline>');
    }
    for (const [step, point] of row.points.entries()) {
      const cx = pointX(point);
      const cy = y(point[metric][0]);
      const selectedPoint = selection.series === index && selection.point === step;
      const description = escape(row.name + ", " + axis.describe(point) + ", " + metricNames[metric] + " " + asPercent(point[metric]));
      markers.push('<circle cx="' + cx + '" cy="' + cy +
        '" r="' + (selectedPoint ? 5.5 : 3.4) +
        '" fill="#fffefa" stroke="' + line + '" stroke-width="' + (selectedPoint ? 2.7 : 1.8) + '"></circle>');
      markers.push('<circle class="plot-point" cx="' + cx + '" cy="' + cy + '" r="8" fill="transparent" tabindex="0" role="button" ' +
        'data-series="' + index + '" data-step="' + step + '" aria-label="' + description + '"><title>' + description + '</title></circle>');
    }
  }
  host.innerHTML = '<svg class="chart-svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + " " + height +
    '" role="group" aria-label="Adaptation curves. Select a measured point for details.">' +
    lines.concat(paths, markers).join("") + "</svg>";
}

function drawAdaptation() {
  const isSingle = state.mode === "single";
  drawRateCurves(byId("adaptation-chart"), activeSeries(), state.adaptationMetric, state, {
    max: isSingle ? 450 : 156,
    ticks: isSingle ? [0, 100, 200, 300, 400] : [0, 30, 60, 90, 120, 150],
    label: isSingle ? "Time per trajectory (s)" : "Adaptation budget (min)",
    value: point => point.x,
    describe: point => point.x + (isSingle ? " s" : " min"),
  }, seriesStyle);
}

function updateAdaptation() {
  markSelected(byId("adaptation-modes"), state.mode);
  markSelected(byId("adaptation-metrics"), state.adaptationMetric);
  markSelected(byId("adaptation-legend"), state.series);
  const series = activeSeries();
  const selected = series[state.series];
  const point = selected.points[state.point];
  const metric = state.adaptationMetric;
  const zeroShot = selected.points[0][metric][0];
  const isSingle = state.mode === "single";
  byId("point-series").textContent = selected.name + (isSingle ? " · " + selected.cases + " cases" : "");
  byId("point-value").innerHTML = point[metric][0].toFixed(2) + '% <small>± ' + point[metric][1].toFixed(2) + '</small>';
  const change = byId("point-change");
  change.hidden = state.point === 0;
  change.textContent = signedPoints.format(point[metric][0] - zeroShot) + " percentage points vs zero-shot";
  const checkpoint = point.x === 0 ? "Zero-shot" : point.update === undefined ? "Matched budget" : checkpointLabel(point.update);
  byId("point-detail").textContent = checkpoint +
    " · " + (isSingle ? point.x.toFixed(1) + " s" : point.x.toFixed(2) + " min");
  const slider = byId("point-step");
  slider.max = selected.points.length - 1;
  slider.value = state.point;
  slider.setAttribute("aria-valuetext", byId("point-detail").textContent);
  byId("point-step-label").textContent = "Checkpoint " + (state.point + 1) + " of " + selected.points.length;

  const observation = byId("adaptation-observation");
  if (isSingle) {
    const firstGain = selected.points.find(p => p[metric][0] > zeroShot);
    observation.hidden = !firstGain;
    if (firstGain) {
      observation.textContent = "For " + selected.name.toLowerCase() + ", mean " + metricNames[metric] +
        " first exceeds zero-shot at the " + firstGain.update.toLocaleString("en-US") + "-update checkpoint after " +
        firstGain.x.toFixed(1) + " s of adaptation.";
    }
    byId("point-context").textContent = "Independent evaluation takes " + point.evalSeconds.toFixed(1) + " s at this checkpoint.";
    byId("adaptation-source").textContent = "Main paper Figure 5c and supplementary Table 13. Each fit uses 512 environments on one RTX 4090. " +
      "Adaptation time includes initialization and checkpoint saves. The time axis excludes evaluation and cached IK generation. Shading shows sample SD across three seeds.";
  } else {
    observation.hidden = false;
    const gap = series[0].points[state.point][metric][0] - series[1].points[state.point][metric][0];
    observation.textContent = "At " + (state.point === 0 ? "zero-shot evaluation" : "this budget") + ", ReDexT is " +
      gap.toFixed(1) + " percentage points ahead of FlashDexRetarget in mean " + metricNames[metric] + ".";
    byId("point-context").textContent = point.totalMinutes
      ? "Launch to checkpoint takes " + point.totalMinutes[0].toFixed(2) + " ± " + point.totalMinutes[1].toFixed(2) + " min."
      : "One shared policy adapts on all 256 evaluated targets.";
    byId("adaptation-source").textContent = "Main paper Figure 5b reports SR and HCR. Supplementary Table 11 reports FlashDexRetarget timing. " +
      "Each method adapts a shared policy on the same 256 targets using 8,192 environments on one RTX 4090. " +
      "FlashDexRetarget uses no object assistance during adaptation or evaluation. Its net budgets match the ReDexT checkpoint times and exclude initialization and checkpoint saving. " +
      "Shading shows sample SD across three seeds.";
  }
  drawAdaptation();
}

function selectAdaptationMode(mode) {
  hideMetricTip();
  state.mode = mode;
  byId("single-baseline-comparison").hidden = mode !== "single";
  if (mode === "shared" && state.adaptationMetric === "strictSr") state.adaptationMetric = "sr";
  state.series = mode === "single" ? 2 : 0;
  state.point = activeSeries()[state.series].points.length - 1;
  metricButtons(byId("adaptation-metrics"), mode === "single" ? rateMetrics : basicMetrics, metric => {
    state.adaptationMetric = metric;
    updateAdaptation();
  });
  curveLegend(byId("adaptation-legend"), activeSeries(), value => {
    state.series = Number(value);
    state.point = Math.min(state.point, activeSeries()[state.series].points.length - 1);
    updateAdaptation();
  }, seriesStyle);
  updateAdaptation();
}

const comparisonAxis = {
  max: 450,
  ticks: [0, 100, 200, 300, 400],
  label: "Time per trajectory (s)",
  value: point => point.fitSeconds,
  describe: point => point.fitSeconds.toFixed(2) +
    (point.fitSdSeconds === undefined ? "" : " ± " + point.fitSdSeconds.toFixed(2)) + " s",
};

const comparisonStyle = index => seriesStyle(index, true);

function drawSingleComparison() {
  const comparison = state.comparison;
  drawRateCurves(byId("single-baseline-chart"), data.singleComparison, comparison.metric,
    comparison, comparisonAxis, comparisonStyle);
}

function updateSingleComparison() {
  const {metric, series, point} = state.comparison;
  const method = data.singleComparison[series];
  const checkpoint = method.points[point];
  const checkpointName = checkpoint.fitSeconds === 0 ? "Before target fitting" : checkpoint.checkpoint ??
    (checkpoint.targetSeconds.toFixed(1) + " s target" + (checkpoint.methodOnly ? " · Flash-only" : ""));
  markSelected(byId("single-baseline-metrics"), metric);
  markSelected(byId("single-baseline-legend"), series);
  byId("single-baseline-method").textContent = method.name + " · " + checkpointName;
  byId("single-baseline-score").innerHTML = checkpoint[metric][0].toFixed(2) + '% <small>± ' +
    checkpoint[metric][1].toFixed(2) + '</small>';
  const detail = byId("single-baseline-point");
  detail.textContent = comparisonAxis.describe(checkpoint);
  if (checkpoint.checkpointAudit) {
    const {latest_seconds, zero_gradient_fits, distinct_fits} = checkpoint.checkpointAudit;
    detail.textContent += `. Latest save at ${latest_seconds.toFixed(2)} s. ${zero_gradient_fits} of ${distinct_fits} fits had zero gradient updates.`;
  }
  drawSingleComparison();
}

function bindCurveChart(host, selectPoint, draw) {
  function choose(target, restoreFocus) {
    if (!target.matches(".plot-point")) return;
    const {series, step} = target.dataset;
    selectPoint(Number(series), Number(step));
    if (restoreFocus) {
      host.querySelector('[data-series="' + series + '"][data-step="' + step + '"]')?.focus({preventScroll: true});
    }
  }
  host.addEventListener("click", event => choose(event.target, false));
  host.addEventListener("keydown", event => {
    if (!event.target.matches(".plot-point") || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    choose(event.target, true);
  });
  let width = 0;
  new ResizeObserver(entries => {
    const measured = Math.floor(entries[0].contentRect.width);
    if (width === measured) return;
    width = measured;
    if (width > 0) draw();
  }).observe(host);
}

function showHands() {
  const isBimanual = state.handMode === "bimanual";
  byId("hand-videos").hidden = isBimanual;
  byId("bimanual-videos").hidden = !isBimanual;
  byId(isBimanual ? "hand-videos" : "bimanual-videos").querySelector("video")?.pause();
  markSelected(byId("hand-modes"), state.handMode);
  byId("hand-note").textContent = isBimanual
    ? "The single-hand policy uses mirrored control for the left hand."
    : "Each robot hand uses a separately trained policy.";
}

mountRenderedGallery(byId("method-videos"), "methods");
metricButtons(byId("benchmark-metrics"), rateMetrics, metric => {
  state.benchmarkMetric = metric;
  showBenchmark();
});
showBenchmark();

buttons(byId("training-stages"), [["stage1", "Stage 1"], ["stage2", "Stage 2"]], selectTrainingStage);
metricButtons(byId("training-metrics"), basicMetrics, metric => {
  state.trainingMetric = metric;
  showTraining();
});
selectTrainingStage(state.stage);

const comparison = state.comparison;
function selectComparisonSeries(series) {
  comparison.series = series;
  comparison.point = data.singleComparison[series].points.length - 1;
  updateSingleComparison();
}
metricButtons(byId("single-baseline-metrics"), rateMetrics, metric => {
  comparison.metric = metric;
  updateSingleComparison();
});
curveLegend(byId("single-baseline-legend"), data.singleComparison, value => selectComparisonSeries(Number(value)), comparisonStyle);
selectComparisonSeries(0);
bindCurveChart(byId("single-baseline-chart"), (series, point) => {
  comparison.series = series;
  comparison.point = point;
  updateSingleComparison();
}, drawSingleComparison);

buttons(byId("adaptation-modes"), [["single", "Single trajectory"], ["shared", "Shared target set"]], selectAdaptationMode);
byId("point-step").addEventListener("input", event => {
  state.point = Number(event.target.value);
  updateAdaptation();
});
selectAdaptationMode(state.mode);
bindCurveChart(byId("adaptation-chart"), (series, point) => {
  state.series = series;
  state.point = point;
  updateAdaptation();
}, drawAdaptation);

mountRenderedGallery(byId("hand-videos"), "hands");
mountRenderedGallery(byId("bimanual-videos"), "bimanual");
buttons(byId("hand-modes"), [["hands", "Robot hands"], ["bimanual", "Bimanual"]], mode => {
  state.handMode = mode;
  showHands();
});
showHands();
table(byId("hand-values"), ["Hand", "Zero-shot SR", "Zero-shot Strict-SR", "Zero-shot HCR", "Adapted 10k SR", "Adapted 10k Strict-SR", "Adapted 10k HCR"],
  data.hands.map(hand => [hand.name, ...rateMetrics.map(metric => asPercent(hand.zero[metric])),
    ...rateMetrics.map(metric => asPercent(hand.adapted[metric]))]));
