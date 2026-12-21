/* ==========================================================================
   Shared behaviour for every page:
   - header border once the page scrolls
   - hero load sequence trigger
   - media slots (YouTube, local video, image or placeholder)
   - cursor-following preview on the project list
   ========================================================================== */

document.documentElement.classList.add("js");

/* Start the hero entrance once fonts are ready, so lines do not reflow
   halfway through their animation. */
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
  requestAnimationFrame(() => document.documentElement.classList.add("is-loaded"));
});

/* ---- Gravity switch (home hero) --------------------------------------- */
/* 1. Split the flipped word into letters. The outer span (.ch) is moved by
      the load animation, the inner one (.r) by the gravity switch, so the
      two transforms never overwrite each other. --i is the letter index,
      used by CSS to stagger the landing.
   2. On scroll, compute how far gravity has switched back (0 to 1) and
      turn each letter from 180° to 0°, one slightly after the other, like
      a wave running through the word. --g on the hero drives the side text. */
const gravity = document.querySelector("[data-gravity]");
const flip = gravity?.querySelector("[data-flip]");
if (flip) {
  const word = flip.textContent;
  flip.setAttribute("aria-label", word); // screen readers read the word, not letters
  flip.innerHTML = [...word]
    .map((c, i) => `<span class="ch" aria-hidden="true" style="--i:${i}"><span class="r">${c}</span></span>`)
    .join("");
  const letters = [...flip.querySelectorAll(".r")];

  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    // Smoothstep: each letter eases in and out, like a physical switch.
    const smooth = (t) => t * t * (3 - 2 * t);
    const SPREAD = 3; // how many letters are turning at the same time

    let ticking = false;
    const update = () => {
      // The flip finishes within the first few hundred pixels of scroll,
      // while the word is still in view.
      const range = Math.min(280, gravity.offsetHeight * 0.35);
      const g = clamp01(window.scrollY / range);
      gravity.style.setProperty("--g", g.toFixed(3));

      // Spread the global progress over the letters: letter i starts when
      // g has covered i / (n + SPREAD) of the range.
      const span = letters.length + SPREAD;
      letters.forEach((el, i) => {
        const local = smooth(clamp01((g * span - i) / SPREAD));
        el.style.setProperty("--r", `${(180 * (1 - local)).toFixed(1)}deg`);
      });
      ticking = false;
    };
    window.addEventListener("scroll", () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }
}

/* ---- Header ----------------------------------------------------------- */
const header = document.querySelector(".site-header");
if (header) {
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* ---- Media slots ------------------------------------------------------ */
/* Fill a slot by setting ONE of these attributes on <figure class="media">:
     data-youtube="VIDEO_ID"           -> click-to-load YouTube embed
     data-video="assets/media/x.mp4"   -> local video (data-poster optional)
                                          add data-autoplay for a muted loop
                                          that plays only while on screen
     data-image="assets/media/x.jpg"   -> still image
   With none set, the slot shows its data-label as a placeholder.
   The YouTube iframe is only created on click: the page stays light and no
   third-party request is made until the visitor asks for the video. */
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Plays a looping clip while at least half of it is visible, pauses it
   otherwise, so only the clips the visitor is looking at use the CPU. */
const autoplayClips = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) target.play().catch(() => {}); // autoplay can be refused, the poster stays
    else target.pause();
  }
}, { threshold: 0.5 });

const PLAY_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>';

document.querySelectorAll(".media").forEach((fig) => {
  const frame = fig.querySelector(".media-frame");
  const { youtube, video, image, poster, label = "Video" } = fig.dataset;
  const title = fig.querySelector("figcaption")?.textContent.trim() || label;

  if (youtube) {
    const thumb = poster || `https://i.ytimg.com/vi/${encodeURIComponent(youtube)}/hqdefault.jpg`;
    frame.innerHTML = `<img src="${thumb}" alt="" loading="lazy">
      <button class="media-play" type="button" aria-label="Play: ${title}"><span>${PLAY_ICON}</span></button>`;
    frame.querySelector("button").addEventListener("click", () => {
      frame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtube)}?autoplay=1&rel=0"
        title="${title}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    });
  } else if (video) {
    const posterAttr = poster ? `poster="${poster}"` : "";
    if ("autoplay" in fig.dataset && !reduceMotion) {
      // Muted loop with no controls: it reads like a living screenshot.
      // preload="none" + the observer below means a clip costs no bandwidth
      // until it scrolls into view.
      frame.innerHTML = `<video src="${video}" ${posterAttr} muted loop playsinline preload="none" aria-label="${title}"></video>`;
      autoplayClips.observe(frame.querySelector("video"));
    } else {
      frame.innerHTML = `<video src="${video}" ${posterAttr} controls playsinline preload="metadata"></video>`;
    }
  } else if (image) {
    frame.innerHTML = `<img src="${image}" alt="${title}" loading="lazy">`;
  } else {
    frame.innerHTML = `<div class="placeholder"><div><strong>${label}</strong>Coming soon</div></div>`;
  }
});

/* ---- Project list hover preview -------------------------------------- */
/* One floating element is reused for every row. Its position is eased
   towards the cursor each frame, which gives the slight trailing motion. */
const list = document.querySelector(".projects");
const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;

if (list && canHover && !reduceMotion) {
  const preview = document.createElement("div");
  preview.className = "hover-preview";
  preview.setAttribute("aria-hidden", "true");
  document.body.appendChild(preview);

  let target = { x: 0, y: 0 }, pos = { x: 0, y: 0 }, raf = 0;
  const follow = () => {
    pos.x += (target.x - pos.x) * 0.18;
    pos.y += (target.y - pos.y) * 0.18;
    preview.style.left = `${pos.x}px`;
    preview.style.top = `${pos.y}px`;
    raf = requestAnimationFrame(follow);
  };

  list.querySelectorAll(".project-row").forEach((row) => {
    const { preview: img, previewVideo: clip } = row.dataset;
    if (!img && !clip) return; // nothing to show yet for this project

    row.addEventListener("mouseenter", (e) => {
      preview.innerHTML = clip
        ? `<video src="${clip}" muted autoplay loop playsinline></video>`
        : `<img src="${img}" alt="">`;
      target = pos = { x: e.clientX, y: e.clientY };
      preview.classList.add("is-visible");
      cancelAnimationFrame(raf); follow();
    });
    row.addEventListener("mousemove", (e) => { target = { x: e.clientX, y: e.clientY }; });
    row.addEventListener("mouseleave", () => {
      preview.classList.remove("is-visible");
      cancelAnimationFrame(raf);
    });
  });
}
