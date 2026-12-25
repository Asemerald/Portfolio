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
  const scenes = [...stage.querySelectorAll(".scene")];
  // "#work", "#about", "#contact": remember which scene each one points to.
  const anchors = [...stage.querySelectorAll(".stage-anchor")].map((el) => {
    let next = el.nextElementSibling;
    while (!next.classList.contains("scene")) next = next.nextElementSibling;
    return { el, index: scenes.indexOf(next) };
  });
  const last = scenes.length - 1;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t); // ease in and out
  const lerp = (a, b, t) => a + (b - a) * t;

  stage.classList.add("is-pinned");
  // The anchors are scroll positions now, not elements in the flow.
  anchors.forEach(({ el }) => stage.prepend(el));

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
  let step = 0;      // scroll distance of one transition, in px
  let starts = [];   // per scene: scroll distance at which it arrives
  let extra = [];    // per scene: scroll during which it stays put
  let overflow = []; // per scene: how much taller than the screen it is
  let titles = [];   // per scene: list of { char, x, y, size, font, tint }

  const topOf = (i) => stage.offsetTop - 72 + starts[i];

  // A Range around a single character gives its exact box, kerning and line
  // wrapping included, without having to wrap each letter in the HTML.
  function readLetters(title) {
    const origin = view.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(title).fontSize);
    // The title's own font class ("type-breach"...), empty for the site font.
    const font = [...title.classList].find((c) => c.startsWith("type-")) ?? "";
    // tint: how blue a letter is, from 0 (ink) to 1 (accent). [data-accent] words
    // are fully blue, a [data-fade] title goes from one to the other.
    const box = title.getBoundingClientRect();
    const fade = "fade" in title.dataset;
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const out = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const accent = node.parentElement.closest("[data-accent]") ? 1 : 0;
      for (let i = 0; i < node.length; i++) {
        if (!node.data[i].trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        // Fonts leave different amounts of space above and below their letters,
        // so line up the middles: a flying letter's box is exactly "size" tall.
        const y = r.top + r.height / 2 - size / 2 - origin.top;
        const tint = fade ? clamp((r.left + r.width / 2 - box.left) / box.width) : accent;
        out.push({ char: node.data[i], x: r.left - origin.left, y, size, font, tint });
      }
    }
    return out;
  }

  function measure() {
    // Based on the view (sized in svh), not innerHeight: on phones the address
    // bar showing or hiding must not change the scroll distances.
    step = Math.round(view.offsetHeight * 0.95);

    // "extra" is scroll during which a scene stays put. Every project gets a
    // pause, so a quick scroll does not fly past it (BREACH uses it to flip).
    // A scene that does not fit gets at least enough to pan through it.
    overflow = scenes.map((s) => {
      const pan = s.querySelector(".scene-pan");
      return pan ? Math.max(0, pan.offsetHeight - pan.parentElement.clientHeight) : 0;
    });
    extra = scenes.map((s, i) => {
      const pause = s.querySelector(".scene-media, .side-media") ? Math.round(step * 0.5) : 0;
      return Math.max(pause, overflow[i]);
    });
    starts = [0];
    for (let i = 1; i <= last; i++) starts[i] = starts[i - 1] + extra[i - 1] + step;

    stage.style.height = `${view.offsetHeight + starts[last] + extra[last]}px`;
    anchors.forEach(({ el, index }) => (el.style.top = `${starts[index]}px`));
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
  function draw({ char, x, y, size, font, tint, rotate = 0, squash = 1, opacity = 1 }) {
    const el = pool[used++];
    const inner = el.firstChild;
    if (inner.textContent !== char) inner.textContent = char;
    const look = `glyph ${font}`;
    if (el.className !== look) el.className = look;
    el.style.visibility = opacity > 0.01 ? "visible" : "hidden";
    el.style.opacity = opacity;
    el.style.color = `color-mix(in srgb, var(--accent) ${Math.round(tint * 100)}%, var(--ink))`;
    const k = size / 200; // the span is 200px, scale it down to the target
    // squash flips the letter around its middle, like a split-flap board.
    el.style.transform =
      `translate(${x}px, ${y + (size * (1 - squash)) / 2}px) scale(${k}, ${k * squash})`;
    inner.style.setProperty("--r", `${rotate}deg`);
  }

  /* ---- Morph between two titles ---------------------------------------- */
  function morph(from, to, t, fromTurn, toTurn) {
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
        font: second ? b.font : a.font, // the font changes with the character
        x: lerp(a.x, b.x, local),
        y: lerp(a.y, b.y, local) + Math.sin(Math.PI * local) * 60, // arc
        size: lerp(a.size, b.size, local),
        tint: lerp(a.tint, b.tint, local),
        rotate: second ? toTurn(j) : fromTurn(src),
        squash: Math.max(0.04, Math.abs(Math.cos(Math.PI * local))),
      });
    });

    // Letters nobody picked lose their footing and fall.
    from.forEach((a, i) => {
      if (taken.has(i)) return;
      const local = clamp(t * 1.6 - (i % 5) * 0.08);
      draw({
        ...a,
        y: a.y + local * local * innerHeight * 0.7,
        rotate: fromTurn(i) + local * (i % 2 ? 90 : -90),
        opacity: clamp(1 - local * 1.6),
      });
    });
  }

  /* ---- Gravity switch -------------------------------------------------- */
  // The BREACH title turns upside down, like the gravity switch in the game.
  // Two things drive it, and they add up:
  //  - the scroll: once on BREACH, scrolling a bit more flips it before the
  //    next project arrives (scrolling back flips it back);
  //  - an Easter egg: clicking the title flips it too. "clicked" goes from
  //    0 to 1 over time, and leaving BREACH sets its goal back to 0.
  const egg = scenes.findIndex((s) => s.classList.contains("scene--breach"));
  let clicked = 0, clickGoal = 0;
  scenes[egg].querySelector("[data-title]").addEventListener("click", () => {
    clickGoal = clickGoal ? 0 : 1;
    wake();
  });

  // Rotation of letter n of title i. Each letter starts a little after the
  // previous one, so the flip runs through the word like a wave. Scroll and
  // click are half a turn each, so doing both brings the word back upright.
  const wave = (amount, n) => smooth(clamp(amount * 2 - n * 0.2));
  const turnOf = (i) => (n) => {
    if (i !== egg) return 0;
    const scrolled = clamp((scrollY - topOf(egg)) / extra[egg]);
    return 180 * (wave(scrolled, n) + wave(clicked, n));
  };

  /* ---- Render ---------------------------------------------------------- */
  let activeIndex = -1;
  function render(pos) {
    if (!titles.length) return; // scrolled before the fonts were measured
    const k = Math.max(0, Math.min(Math.floor(pos), last - 1));
    const t = clamp(pos - k);
    used = 0;

    if (t <= 0.001 || t >= 0.999) {
      const i = t < 0.5 ? k : k + 1;
      titles[i].forEach((a, n) => draw({ ...a, rotate: turnOf(i)(n) }));
    } else {
      morph(titles[k], titles[k + 1], t, turnOf(k), turnOf(k + 1));
    }
    for (let i = used; i < pool.length; i++) pool[i].style.visibility = "hidden";

    // Text and media: each scene is fully there at its integer position and
    // gone halfway to its neighbour.
    const active = Math.round(pos);
    const y = scrollY - topOf(0);
    scenes.forEach((scene, i) => {
      scene.style.setProperty("--pan", `${-clamp(y - starts[i], 0, overflow[i])}px`);
      const o = smooth(clamp(1 - (Math.abs(pos - i) - 0.08) / 0.42));
      scene.style.setProperty("--o", o.toFixed(3));
      scene.style.setProperty("--dir", pos < i ? 1 : -1);
      scene.classList.toggle("is-live", o > 0);
      // Award medals: stamp once the scene is nearly fully there, and only
      // reset when it is gone, so they do not vanish while it fades out.
      if (i === active && o > 0.85) scene.classList.add("is-stamped");
      else if (o === 0) scene.classList.remove("is-stamped");
    });

    buttons.forEach((b, i) => b.style.setProperty("--fill", clamp(pos - i + 1).toFixed(3)));

    if (active !== activeIndex) {
      activeIndex = active;
      if (active !== egg) clickGoal = 0;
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
    const y = scrollY - topOf(0);
    let i = 0;
    while (i < last && y >= starts[i + 1]) i++;
    if (i === last) return last;
    // First pan through the scene (extra), then move to the next one.
    const raw = clamp((y - starts[i] - extra[i]) / step);
    return i + clamp((raw - 0.12) / 0.76);
  }

  let shown = 0, target = 0, raf = 0, idle = 0, before = 0;
  function tick(now) {
    // Ease towards the target, independent of the screen's refresh rate.
    // rAF timestamps can be slightly older than performance.now(): never go below 0.
    const dt = clamp((now - before) / 1000, 0, 0.05);
    before = now;
    shown += (target - shown) * (1 - Math.exp(-dt * 12));
    if (Math.abs(target - shown) < 0.001) shown = target;
    // The click flip moves at a steady pace: 0.7 s from one side to the other.
    const left = clickGoal - clicked;
    clicked = clamp(clicked + Math.sign(left) * Math.min(dt / 0.7, Math.abs(left)));
    render(shown);
    raf = shown === target && clicked === clickGoal ? 0 : requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf) { before = performance.now(); raf = requestAnimationFrame(tick); } };

  addEventListener("scroll", () => {
    if (!titles.length) return;
    target = readScroll();
    wake();
    // If the visitor stops in the middle of a morph, finish it on screen
    // (without touching the scroll position) so letters never stay scattered.
    clearTimeout(idle);
    idle = setTimeout(() => {
      const rest = Math.round(target);
      target = rest; wake();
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
