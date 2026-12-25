/* ==========================================================================
   Shared behaviour for every page:
   - header border once the page scrolls
   - load sequence trigger
   - copy buttons
   - media slots (YouTube, local video, image or placeholder)
   ========================================================================== */

document.documentElement.classList.add("js");

/* Start the hero entrance once fonts are ready, so lines do not reflow
   halfway through their animation. */
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
  requestAnimationFrame(() => document.documentElement.classList.add("is-loaded"));
});

/* ---- Header ----------------------------------------------------------- */
const header = document.querySelector(".site-header");
if (header) {
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* ---- Copy buttons ----------------------------------------------------- */
/* <button data-copy="text" hidden>: shown only where the browser can copy. */
if (navigator.clipboard) {
  document.querySelectorAll("[data-copy]").forEach((button) => {
    const label = button.textContent;
    let reset = 0;
    button.hidden = false;
    button.setAttribute("aria-live", "polite"); // screen readers hear the result
    button.addEventListener("click", async () => {
      const copied = await navigator.clipboard.writeText(button.dataset.copy).then(() => true, () => false);
      button.textContent = copied ? "Copied" : "Copy failed";
      clearTimeout(reset);
      reset = setTimeout(() => (button.textContent = label), 1800);
    });
  });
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

/* ---- Award medals on project pages ------------------------------------- */
// Stamp them the first time the trailer is mostly on screen.
document.querySelectorAll("[data-stamp]").forEach((host) => {
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    host.classList.add("is-stamped");
    observer.disconnect();
  }, { threshold: 0.6 }).observe(host);
});
