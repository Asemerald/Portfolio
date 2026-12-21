# Portfolio

Thomas Druesne, gameplay and network programmer.

Static site, no build step: open `index.html` or serve the folder with any static server.

## Adding videos and images

Every video slot is a `<figure class="media">`. Fill one attribute:

- `data-youtube="VIDEO_ID"`: click-to-load YouTube embed
- `data-video="assets/media/clip.mp4"`: local video, with `data-poster` for a cover
- `data-image="assets/media/shot.jpg"`: still image

Empty slots show a "Coming soon" frame. On the home page, `data-preview` and `data-preview-video` on a project row feed the hover preview.

Lines marked as HTML comments in the project pages (team, year, store links, Override results) are ready to uncomment once the information is filled in.
