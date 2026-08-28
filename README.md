# 🔎 FOV & Focal Length Calculator

A **self-contained, offline web tool** for sizing lenses and camera image-sensors. Tell it what you have — a lens, an image sensor, and how far the camera sits from the target — and it hands back the field of view, the physical area covered, the 35mm-equivalent ("crop"), and how much of the real world one pixel spans. Or flip it: say the field of view you need and it tells you which focal length (and which standard lens) gets you there.

Built for **machine vision, robotics, and photography** — no build step, no account, no network. Runs straight from the files, and also works as an **installable offline web app** (see [Install as an app](#install-as-an-app-optional)).

## Get started

Open **`index.html`** in any browser (double-click it, or drag it into a tab). That's it.

- **Field of view** mode: enter a focal length + sensor + working distance → see the FOV and the world it covers.
- **Find the lens** mode: enter a target horizontal FOV → see the focal length you need, and the closest off-the-shelf lens in the comparison table.
- Pick a **sensor preset** (1/3″, 2/3″, 1″, M43, APS-C, Full Frame…) or type a custom W×H.
- **Save setups** with a name — they're stored in your browser (localStorage) so you can jump between, say, a "conveyor cam, 300mm" and a "close-up macro" next time.

## What it computes

| Quantity | Formula | Why you'd want it |
|---|---|---|
| **Field of view** (H/V/Diag) | `2·atan(size / (2f))` | How wide the view is, per axis. |
| **Focal length needed** | `size / (2·tan(FOV/2))` | "Find the lens" — the inverse. |
| **Field covered** | `u · size / f` | The physical rectangle imaged at working distance `u`. |
| **Working distance for target** | `target · f / W` | How far back to stand to fill the frame with a target. |
| **35mm-equivalent** | `f · (43.27 / diagonal)` | Compare a 6mm industrial lens to a "50mm" photography lens. |
| **Resolution (mm/pixel)** | `u · W / (f · hPixels)` | Will it resolve a 1mm mark on the part? |

## The three ideas (so you can sanity-check it)

1. **FOV is a cone through the lens** — wider sensor or shorter focal length → wider view.
2. **Coverage scales with distance** (similar triangles) — step back and the imaged area grows; divide by pixels to get world-size-per-pixel.
3. **35mm-equivalent** lets you compare across sensors — the crop factor is diagonal-based (43.27mm full-frame diagonal), the convention that reproduces the standard factors (Micro 4/3 = 2.0×, APS-C ≈ 1.5×) on any aspect ratio.

**Model limits:** this is the ideal pinhole model — exactly what lens spec sheets quote. Real wide lenses deviate due to distortion, and coverage assumes focus near the working distance. Treat results as reliable guidance, not a guarantee, especially at very wide angles. The "1/x-inch" sensor names are legacy labels and do **not** equal the true diagonal — the tool always uses the real active area (W × H).

## How it's built (and how to extend it)

Plain, dependency-free HTML/CSS/JS. Every file works offline over `file://`.

```
fov-lens-calculator/
├── index.html          # the tool: inputs, results, diagram, lens table, how-it-works
├── styles.css          # the design system (same tokens/theme as learn-the-web)
├── optics.js           # pure optics functions + sensor preset data (no DOM)
├── app.js              # UI layer: reads inputs, calls optics.js, renders everything
├── manifest.webmanifest# web-app manifest (name, icons, standalone display)
├── sw.js               # service worker — offline cache, versioned (bump CACHE to update)
├── icons/              # app icons: 16/32/192/512, maskable 192/512, apple-touch 180
└── README.md
```

**`optics.js`** is the load-bearing piece — a set of pure functions (no DOM, no state) so the math is trivially testable. **`app.js`** only reads inputs, calls those functions, and renders. To add a sensor preset, add one object to `FOV.SENSORS` in `optics.js`. To change the standard-lens lineup, edit `FOV.FOCAL_LINEUP`. To add a new computed quantity, add a pure function to `optics.js` and a tile in `app.js`'s `renderResults`.

**PWA note:** `sw.js` precaches the app shell so it loads offline. It is versioned (`const CACHE = 'fov-lens-vN'`) — if you add or change a precached file, bump the version number so the new shell replaces the old one cleanly.

## Install as an app (optional)

The calculator works fine as plain files — just open `index.html`. To install it as a **standalone app** (Dock icon on desktop, home-screen icon on a phone) with full offline support, it must be served from a **web host**: the browser's install prompt never fires from `file://`.

All asset paths are relative, so it installs correctly from **any base URL** — a domain root *or* a subdirectory like `https://you.github.io/repo/`.

**Option A — local preview (no account):**
```
cd fov-lens-calculator
python3 -m http.server          # or: npx serve .
```
Open `http://localhost:8000`, then click **⬇ Install** in the topbar (desktop Chrome/Edge) or *Share → Add to Home Screen* (mobile). The button only appears once the browser can actually install.

**Option B — host it (shareable + installable on any device):** push this folder to any static host. For GitHub Pages: create a repo, push the folder, enable Pages (Settings → Pages → deploy from branch). Then open the resulting `https://…` URL and install from there — it works offline afterwards via the service worker, and `?mode=focal` deep links keep working offline too.

## Credits

Built as a working reference. The math is standard pinhole optics; the design language is shared with [Learn the Web](../learn-the-web/index.html). It's yours to copy, modify, and share — just files in a folder.
