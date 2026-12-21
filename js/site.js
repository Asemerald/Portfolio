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
     data-image="assets/media/x.jpg"   -> still image
   With none set, the slot shows its data-label as a placeholder.
   The YouTube iframe is only created on click: the page stays light and no
   third-party request is made until the visitor asks for the video. */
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
    frame.innerHTML = `<video src="${video}" ${poster ? `poster="${poster}"` : ""} controls playsinline preload="metadata"></video>`;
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
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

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
