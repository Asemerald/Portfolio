/* ==========================================================================
   Home stage: one pinned screen driven by the scroll.

   The idea in four points:
   1. The section is N screens tall and its view is position: sticky, so the
      page really scrolls but the picture does not move.
   2. The scroll position becomes a single number, "pos": 0 is the intro,
      1 is BREACH, 2 the next project, and so on. 1.5 is halfway between two.
   3. Every frame, render(pos) draws the whole stage from that number only.
      No timers, no state to keep in sync: scrolling back just plays it back.
   4. Titles morph letter by letter. The real headings stay in the page
      (for layout and screen readers) but are invisible; we measure where
      each of their letters sits and fly copies from one set to the next.
   ========================================================================== */

(() => {
  const stage = document.querySelector("[data-stage]");
  if (!stage) return;

  // Fall back to the stacked layout when motion is unwelcome or there is
  // not enough height to fit a scene on screen.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || innerHeight < 560) return;

  const view = stage.querySelector(".stage-view");
  const layer = stage.querySelector(".glyphs");
  const floor = stage.querySelector(".floor");
  const anchor = stage.querySelector(".stage-anchor");
  const scenes = [...stage.querySelectorAll(".scene")];
  const last = scenes.length - 1;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t); // ease in and out
  const lerp = (a, b, t) => a + (b - a) * t;

  stage.classList.add("is-pinned");
  // "#work" is a scroll position now, not an element in the flow.
  stage.prepend(anchor);

  /* ---- Floor buttons --------------------------------------------------- */
  const buttons = scenes.map((scene, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = scene.dataset.scene;
    b.addEventListener("click", () => scrollTo({ top: topOf(i), behavior: "smooth" }));
    floor.appendChild(b);
    return b;
  });

  /* ---- Measuring ------------------------------------------------------- */
  let step = 0;      // scroll distance between two scenes, in px
  let titles = [];   // per scene: list of { char, x, y, size, accent, flip }

  const topOf = (i) => stage.offsetTop - 72 + i * step;

  // A Range around a single character gives its exact box, kerning and line
  // wrapping included, without having to wrap each letter in the HTML.
  function readLetters(title) {
    const origin = view.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(title).fontSize);
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const out = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const flip = !!node.parentElement.closest("[data-flip]");
      for (let i = 0; i < node.length; i++) {
        if (!node.data[i].trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        out.push({ char: node.data[i], x: r.left - origin.left, y: r.top - origin.top, size, flip });
      }
    }
    return out;
  }

  function measure() {
    // Based on the view (sized in svh), not innerHeight: on phones the address
    // bar showing or hiding must not change the scroll distances.
    step = Math.round(view.offsetHeight * 0.95);
    stage.style.height = `${view.offsetHeight + last * step}px`;
    anchor.style.top = `${step}px`; // "#work" lands exactly on the first project
    titles = scenes.map((s) => readLetters(s.querySelector("[data-title]")));
  }

  /* ---- Glyph pool ------------------------------------------------------ */
  // Enough spans for the worst transition: every letter of the old title
  // leaving while every letter of the new one arrives. Reused every frame.
  let pool = [];
  function buildPool() {
    const need = Math.max(...titles.map((t, i) => t.length + (titles[i + 1]?.length ?? 0)));
    while (pool.length < need) {
      const el = document.createElement("span");
      el.className = "glyph";
      el.style.setProperty("--i", pool.length);
      el.appendChild(document.createElement("span"));
      layer.appendChild(el);
      pool.push(el);
    }
  }

  let used = 0;
  function draw({ char, x, y, size, accent, rotate = 0, squash = 1, opacity = 1 }) {
    const el = pool[used++];
    const inner = el.firstChild;
    if (inner.textContent !== char) inner.textContent = char;
    el.classList.toggle("is-accent", !!accent);
    el.style.visibility = opacity > 0.01 ? "visible" : "hidden";
    el.style.opacity = opacity;
    const k = size / 200; // the span is 200px, scale it down to the target
    // squash flips the letter around its middle, like a split-flap board.
    el.style.transform =
      `translate(${x}px, ${y + (size * (1 - squash)) / 2}px) scale(${k}, ${k * squash})`;
    inner.style.setProperty("--r", `${rotate}deg`);
  }

  /* ---- Morph between two titles ---------------------------------------- */
  function morph(from, to, t, gravity) {
    const n = to.length;
    const taken = new Set();

    // Each letter of the new title picks a source letter, spread evenly
    // across the old title, then they travel with a slight stagger.
    to.forEach((b, j) => {
      const src = n > 1 ? Math.round((j * (from.length - 1)) / (n - 1)) : 0;
      const a = from[src];
      taken.add(src);
      const local = smooth(clamp(t * 1.4 - (j / n) * 0.4));
      const second = local > 0.5; // swap the character mid-flight
      draw({
        char: second ? b.char : a.char,
        x: lerp(a.x, b.x, local),
        y: lerp(a.y, b.y, local) + Math.sin(Math.PI * local) * 60, // arc
        size: lerp(a.size, b.size, local),
        accent: !second && a.flip,
        rotate: a.flip && !second ? 180 * (1 - gravity) : 0,
        squash: Math.max(0.04, Math.abs(Math.cos(Math.PI * local))),
      });
    });

    // Letters nobody picked lose their footing and fall.
    from.forEach((a, i) => {
      if (taken.has(i)) return;
      const local = clamp(t * 1.6 - (i % 5) * 0.08);
      draw({
        ...a,
        accent: a.flip,
        y: a.y + local * local * innerHeight * 0.7,
        rotate: (a.flip ? 180 * (1 - gravity) : 0) + local * (i % 2 ? 90 : -90),
        opacity: clamp(1 - local * 1.6),
      });
    });
  }

  /* ---- Render ---------------------------------------------------------- */
  let activeIndex = -1;
  function render(pos) {
    if (!titles.length) return; // scrolled before the fonts were measured
    const k = Math.min(Math.floor(pos), last - 1);
    const t = pos - k;
    used = 0;

    // Scene 0 has its own first beat: "network" hangs upside down and
    // switches back upright before the title starts to morph.
    const gravity = k === 0 ? smooth(clamp(t / 0.3)) : 1;
    const m = k === 0 ? clamp((t - 0.3) / 0.7) : t;

    if (m <= 0.001) {
      titles[k].forEach((a, i) => {
        // Letters turn one after the other, like a wave through the word.
        const first = titles[k].findIndex((l) => l.flip);
        const wave = a.flip ? smooth(clamp((gravity * 10 - (i - first)) / 3)) : 0;
        draw({ ...a, accent: a.flip, rotate: a.flip ? 180 * (1 - wave) : 0 });
      });
    } else if (m >= 0.999) {
      titles[k + 1].forEach((b) => draw(b));
    } else {
      morph(titles[k], titles[k + 1], m, gravity);
    }
    for (let i = used; i < pool.length; i++) pool[i].style.visibility = "hidden";

    // Text and media: each scene is fully there at its integer position and
    // gone halfway to its neighbour.
    const active = Math.round(pos);
    scenes.forEach((scene, i) => {
      const o = smooth(clamp(1 - (Math.abs(pos - i) - 0.08) / 0.42));
      scene.style.setProperty("--o", o.toFixed(3));
      scene.style.setProperty("--dir", pos < i ? 1 : -1);
      scene.classList.toggle("is-live", o > 0);
    });

    buttons.forEach((b, i) => b.style.setProperty("--fill", clamp(pos - i + 1).toFixed(3)));

    if (active !== activeIndex) {
      activeIndex = active;
      scenes.forEach((scene, i) => {
        scene.classList.toggle("is-active", i === active);
        scene.inert = i !== active; // no tabbing into invisible scenes
        const video = scene.querySelector("video");
        if (video) i === active ? video.play().catch(() => {}) : video.pause();
      });
      buttons.forEach((b, i) =>
        i === active ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current"));
    }
  }

  /* ---- Scroll to pos --------------------------------------------------- */
  // Each step of scroll holds still for a moment at both ends, so a scene
  // can be read before the next transition starts.
  function readScroll() {
    const raw = clamp((scrollY - topOf(0)) / step, 0, last);
    const i = Math.floor(raw);
    return i + clamp((raw - i - 0.12) / 0.76);
  }

  let shown = 0, target = 0, raf = 0, idle = 0, before = 0;
  function tick(now) {
    // Ease towards the target, independent of the screen's refresh rate.
    // rAF timestamps can be slightly older than performance.now(): never go below 0.
    const dt = clamp((now - before) / 1000, 0, 0.05);
    before = now;
    shown += (target - shown) * (1 - Math.exp(-dt * 12));
    if (Math.abs(target - shown) < 0.001) shown = target;
    render(shown);
    raf = shown === target ? 0 : requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf) { before = performance.now(); raf = requestAnimationFrame(tick); } };

  addEventListener("scroll", () => {
    target = readScroll();
    wake();
    // If the visitor stops in the middle of a morph, finish it on screen
    // (without touching the scroll position) so letters never stay scattered.
    clearTimeout(idle);
    idle = setTimeout(() => {
      const rest = Math.round(target);
      if (rest > 0 || target > 0.3) { target = rest; wake(); }
    }, 350);
  }, { passive: true });

  /* ---- Keyboard focus and leaving -------------------------------------- */
  stage.addEventListener("click", (e) => {
    const link = e.target.closest("a[href^='projects/']");
    if (link) stage.classList.add("is-leaving");
  });
  addEventListener("pageshow", () => stage.classList.remove("is-leaving"));

  /* ---- Start ----------------------------------------------------------- */
  function rebuild() {
    measure();
    buildPool();
    target = shown = readScroll();
    render(shown);
  }

  // Wait for the fonts, otherwise letters are measured with the fallback.
  document.fonts.ready.then(() => {
    rebuild();
    layer.classList.add("is-ready");
    // The entrance animation must not replay when letters are reused.
    setTimeout(() => pool.forEach((el) => (el.firstChild.style.animation = "none")), 1600);
    // Arriving on #work: the section had no height when the browser jumped.
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView({ behavior: "instant" });
    addEventListener("resize", rebuild);
  });
})();
