"use strict";

(() => {
  const board = document.querySelector(".pipeline-board");
  const { cases, views } = window.REDEXT_DATA.videoGalleries.methods;
  const video = board.querySelector("video");
  const controls = board.querySelector(".pipeline-controls");
  const example = board.querySelector("#pipeline-case");
  const play = board.querySelector("#pipeline-play");
  const time = board.querySelector("#pipeline-time");
  const error = board.querySelector(".pipeline-error");
  const posters = board.querySelectorAll(".pipeline-media img");
  const panes = Array.from(board.querySelectorAll(".pipeline-media canvas"), canvas => ({
    context: canvas.getContext("2d", { alpha: false }),
    tile: views.indexOf(canvas.dataset.view),
  }));
  if (panes.some(({ context, tile }) => !context || tile < 0)) return;

  let inView = false;
  let wantsPlayback = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame;

  function drawFrame() {
    if (video.readyState < 2) return;
    const tileWidth = video.videoWidth / 3;
    const tileHeight = video.videoHeight / 2;
    for (const { context, tile } of panes) {
      const { canvas } = context;
      context.drawImage(
        video, (tile % 3) * tileWidth, Math.floor(tile / 3) * tileHeight,
        tileWidth, tileHeight, 0, 0, canvas.width, canvas.height,
      );
    }
    board.toggleAttribute("data-frame", true);
  }

  function drawPlayingFrame() {
    drawFrame();
    if (!video.paused) frame = requestAnimationFrame(drawPlayingFrame);
  }

  function updateTimeline() {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    time.disabled = duration <= 0;
    time.max = duration;
    time.value = video.currentTime;
    time.setAttribute("aria-valuetext", video.currentTime.toFixed(1) + " seconds of " + duration.toFixed(1));
  }

  function syncPlayback() {
    play.textContent = wantsPlayback ? "Pause" : "Play";
    if (!wantsPlayback || !inView || document.hidden) {
      video.pause();
      return;
    }
    video.play().catch(reason => {
      if (!video.paused || reason.name === "AbortError") return;
      wantsPlayback = false;
      play.textContent = "Play";
      if (reason.name !== "NotAllowedError") error.hidden = false;
    });
  }

  function selectExample() {
    const { id } = cases[example.selectedIndex];
    const path = "assets/rendered/methods/" + id;
    board.toggleAttribute("data-frame", false);
    error.hidden = true;
    posters.forEach(poster => { poster.src = path + ".webp"; });
    video.src = path + ".mp4";
    syncPlayback();
  }

  for (const { title, id } of cases) example.add(new Option(title, id));
  for (const { context } of panes) {
    context.canvas.width = 480;
    context.canvas.height = 400;
  }
  for (const event of ["emptied", "durationchange", "timeupdate"]) video.addEventListener(event, updateTimeline);
  for (const event of ["loadeddata", "seeked"]) video.addEventListener(event, drawFrame);
  video.addEventListener("error", () => {
    board.toggleAttribute("data-frame", false);
    error.hidden = false;
  });
  video.addEventListener("playing", () => {
    if (!wantsPlayback || video.paused) return;
    board.toggleAttribute("data-playing", true);
    error.hidden = true;
    cancelAnimationFrame(frame);
    drawPlayingFrame();
  });
  video.addEventListener("pause", () => {
    if (!video.paused) return;
    board.toggleAttribute("data-playing", false);
    cancelAnimationFrame(frame);
  });

  play.addEventListener("click", () => {
    wantsPlayback = !wantsPlayback;
    syncPlayback();
  });
  time.addEventListener("input", () => { video.currentTime = Number(time.value); });
  example.addEventListener("change", selectExample);
  document.addEventListener("visibilitychange", syncPlayback);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncPlayback();
  }).observe(board);

  selectExample();
  controls.hidden = false;
})();
