# fountain-3d-preview

A dark, premium, single-page home page for **Global Water Fountains Enterprises**
— a preview only. It lives in its own repository so the live site
(`gangesh8800.github.io/fountain`) is not touched.

## What it is

- One fixed WebGL canvas behind the whole page: 60,000 glowing
  aqua-and-gold particles (25,000 on phones, 12,000 on low-end devices).
- As you scroll, the cloud morphs from a tiered stone fountain (hero) into a
  musical fountain with arching jets (services) into a tabletop cascading-bowl
  fountain (our own team), bursting outward and pulling back together between
  shapes.
- The cloud follows the mouse: the camera drifts toward the pointer and
  particles near the pointer are pushed away and grow.
- Loader with a percentage counter, a choreographed intro, letter-by-letter
  text reveals on scroll, infinite marquees that slow on hover, a
  difference-blend cursor dot (desktop only) and a twinkling dot-grain in the
  dark areas.

## Files

```
fountain-3d-preview/
├── index.html          semantic HTML only, no inline CSS or JS
├── README.md           this file
├── css/home3d.css      all styles
├── js/home3d.js        one ES module (three.js + GSAP via import map)
└── assets/shapes/      fountain-tiered.png, fountain-musical.png, fountain-home.png
```

The shape images are **never displayed** — they are only sampled to build the
particle shapes. They are simple placeholder silhouettes drawn on a flat
`#d9d9d9` background. Replace them with real renders of the same fountains
(3/4 view, centred, same flat grey background, no shadow, no ground) using the
same file names and the particle shapes will follow.

Photos, the logo and the social image are **not** copied: the page references
them by absolute URL from the live site, and every service / page link points
to the live pages. Nothing in the live repository was changed.

## How to run

ES modules and the import map need HTTP, so serve the folder rather than
opening `index.html` from disk:

```sh
cd fountain-3d-preview
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. On GitHub Pages the preview is live at
`https://gangesh8800.github.io/fountain-3d-preview/`.

## How to switch to the live site later

When this preview is approved, make it live by replacing the contents of the
`fountain` repository with these files (keeping the live site's other pages
and assets in place), or by pointing the domain at this repository instead.
Do that only after confirming — this preview changes the home page design
completely (dark theme, WebGL, new fonts) and the live site's light design
should be kept until the client approves the change.
