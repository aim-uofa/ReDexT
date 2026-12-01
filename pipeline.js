"use strict";

(() => {
  const board = document.querySelector(".pipeline-board");

  const moduleDetails = {
    seed: ["Optimized seed commands", "Stage 1 starts from optimized controls that successfully track the seed motions. The motion targets stay fixed during training."],
    candidate: ["Candidate IK commands", "Offline inverse kinematics supplies commands for additional references. The current policy executes these commands to evaluate candidates for Stage 2."],
    stage1: ["Control augmentation", "Stage 1 keeps each seed motion fixed and perturbs its optimized commands. PPO trains the residual policy to track the same targets under those perturbations."],
    stage2: ["Task expansion", "Stage 2 keeps the seed tasks and uses policy rollouts to choose additional motions. PPO continues with perturbed IK commands on this broader set."],
    control: ["Residual control", "The shared policy uses the reference motion, IK command, and simulator state. Its output is bounded and scaled before it is added to the IK command."],
    rollout: ["Held-out trajectory", "Both views replay the same evaluation case in simulation. ReDexT executes the motion without updating the policy."],
  };
  const modules = [...board.querySelectorAll("[data-module]")];
  const routes = [...board.querySelectorAll("[data-route]")].map(edge => ({
    edge,
    keys: edge.dataset.route.split(" "),
  }));
  const activeTitle = board.querySelector("#pipeline-active-title");
  const activeDescription = board.querySelector("#pipeline-active-description");
  let selectedModule = "stage1";
  let activeModule;

  function showModule(key) {
    if (key === activeModule) return;
    activeModule = key;
    for (const module of modules) module.toggleAttribute("data-active", module.dataset.module === key);
    for (const { edge, keys } of routes) edge.toggleAttribute("data-lit", keys.includes(key));
    [activeTitle.textContent, activeDescription.textContent] = moduleDetails[key];
  }

  for (const module of modules) {
    const key = module.dataset.module;
    module.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") showModule(key);
    });
    module.addEventListener("pointerleave", () => showModule(selectedModule));
    module.addEventListener("focus", () => showModule(key));
    module.addEventListener("blur", () => showModule(selectedModule));
    module.addEventListener("click", () => {
      selectedModule = key;
      for (const option of modules) option.setAttribute("aria-pressed", String(option === module));
      showModule(key);
    });
  }
  showModule(selectedModule);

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
