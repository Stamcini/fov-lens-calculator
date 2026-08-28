/* ============================================================================
   FOV & FOCAL LENGTH CALCULATOR — optics engine (optics.js)
   A small, dependency-free library of pure functions for pinhole optics:
   the field of view a lens sees given a sensor size, the focal length a
   sensor needs for a target FOV, the physical field a camera covers at a
   working distance, and the 35mm-equivalent ("crop factor") a sensor implies.

   Everything is a pure function of its arguments — no DOM, no state — so it is
   trivially testable. The UI layer (app.js) reads inputs, calls these, and
   renders the results.

   Conventions
   -----------
   - All lengths are in MILLIMETERS unless the name says otherwise (…Cm, …In).
   - All angles returned are in DEGREES (the UI's native unit).
   - Focal length f is the lens's focal distance (mm).
   - "Working distance" u is the lens-to-object distance (mm) — see the
     How-it-works notes on how that differs from focal length.
   - The FOV model is the standard paraxial pinhole:  fov = 2·atan(dim / (2f)).
     It is exact for a thin lens at focus and is what every lens spec sheet
     uses. It is an ideal — real wide lenses deviate due to distortion and
     the fact that focus is finite. The UI footnotes these limits.
   ========================================================================== */
(function () {
  'use strict';

  var D2R = Math.PI / 180;
  var R2D = 180 / Math.PI;

  /* Full-frame (35mm) reference DIAGONAL in mm. The standard "35mm-equivalent /
     crop factor" convention compares SENSOR DIAGONALS:
       crop = 43.2666 / sqrt(W^2 + H^2)
     Diagonal is the convention that reproduces the well-known factors —
     Micro 4/3 → 2.0×, APS-C → 1.5×, 6mm on 1/3" → "≈43mm equiv" — and it
     stays a single number regardless of aspect ratio. (A width-based 36/W is
     only exact for full-frame 3:2 crops and is measurably off on 4:3 sensors.) */
  var FF_DIAG = Math.sqrt(36 * 36 + 24 * 24); // 43.2666…

  var FOV = {};

  /* ---------- tiny numeric helpers (exported for the UI) ---------- */
  FOV.isNum = function (x) { return typeof x === 'number' && isFinite(x); };
  FOV.deg = function (rad) { return rad * R2D; };   // radians -> degrees
  FOV.rad = function (deg) { return deg * D2R; };   // degrees -> radians

  /* ---------- core field-of-view formulas ---------- */

  /* The horizontal, vertical, and diagonal FOV (degrees) for a lens of focal
     length `f` imaging onto a sensor `w` × `h` (mm).
       fov_axis = 2 · atan( axisDim / (2f) )
     Returns { h, v, d } in degrees. NaN if f is not a positive number. */
  FOV.fovFromFocal = function (f, w, h) {
    if (!FOV.isNum(f) || f <= 0) return { h: NaN, v: NaN, d: NaN };
    if (w <= 0 || h <= 0) return { h: NaN, v: NaN, d: NaN };
    return {
      h: FOV.deg(2 * Math.atan(w / (2 * f))),
      v: FOV.deg(2 * Math.atan(h / (2 * f))),
      d: FOV.deg(2 * Math.atan(Math.hypot(w, h) / (2 * f)))
    };
  };

  /* Inverse of the above: the focal length (mm) that gives a target `fovDeg`
     (degrees) on the sensor dimension `dim` (mm) for the chosen axis.
       f = dim / (2 · tan(fovDeg / 2))
     Axis only matters for documentation; the math is axis-agnostic given dim. */
  FOV.focalFromFov = function (fovDeg, dim) {
    if (!FOV.isNum(fovDeg) || fovDeg <= 0 || fovDeg >= 180) return NaN;
    if (!FOV.isNum(dim) || dim <= 0) return NaN;
    return dim / (2 * Math.tan(FOV.rad(fovDeg) / 2));
  };

  /* Axis-aware inverse: focal length (mm) for a target `fovDeg` on a given
     axis of a `w`×`h` sensor. Lens spec sheets usually QUOTE the diagonal, so
     this lets the UI offer H / V / D as the target axis.
       f = axisDim / (2 · tan(fovDeg / 2))   with axisDim ∈ {w, h, √(w²+h²)} */
  FOV.focalFromAxisFov = function (fovDeg, w, h, axis) {
    var dim = axis === 'v' ? h : axis === 'd' ? Math.hypot(w, h) : w; // default h
    return FOV.focalFromFov(fovDeg, dim);
  };

  /* Inverse in the other direction: the sensor dimension (mm) that gives a
     target `fovDeg` with lens `f`.
       dim = 2 · f · tan(fovDeg / 2) */
  FOV.dimFromFov = function (fovDeg, f) {
    if (!FOV.isNum(fovDeg) || fovDeg <= 0 || fovDeg >= 180) return NaN;
    if (!FOV.isNum(f) || f <= 0) return NaN;
    return 2 * f * Math.tan(FOV.rad(fovDeg) / 2);
  };

  /* ---------- physical field covered at a working distance ---------- */

  /* The rectangle of the world a camera covers on a plane `u` mm from the
     lens. By similar triangles (thin-lens, object at the working distance) the
     infinity-focus field is:
       fieldWidth  = u · w / f          object-at-∞ ratio "1:N" with N = u / f
     The tile reports magnification as "1:N" — how many mm of real world each
     mm of sensor spans. The u/f value above is exact only when u ≫ f. At
     FINITE focus the object at u produces a real image whose magnification is
     M = f/(u − f), i.e. the "1:N" denominator is N = (u − f)/f. That differs
     from u/f by the factor (u − f)/u: negligible when u ≫ f, but a real shift
     at close/macro range (u only a few × f). So we return both:
       magnification        = u / f        (pinhole / object-at-infinity "1:N")
       closeMagnification   = (u − f) / f  (exact "1:N" for an object at u)
     closeMagnification is NaN when u ≤ f (no real image forms inside the focal
     length). Returns { widthMM, heightMM, widthCm, heightCm, magnification,
               closeWidthMM, closeHeightMM, closeFactor, closeMagnification }. */
  FOV.fieldCoverage = function (f, w, h, u) {
    if (!FOV.isNum(f) || f <= 0 || !FOV.isNum(u) || u <= 0) {
      return { widthMM: NaN, heightMM: NaN, widthCm: NaN, heightCm: NaN, magnification: NaN,
               closeWidthMM: NaN, closeHeightMM: NaN, closeFactor: NaN, closeMagnification: NaN };
    }
    var fw = u * w / f;
    var fh = u * h / f;
    var cf = u > f ? (u - f) / u : NaN; // undefined inside the focal length
    return {
      widthMM: fw,
      heightMM: fh,
      widthCm: fw / 10,
      heightCm: fh / 10,
      magnification: u / f,
      closeWidthMM: cf ? fw * cf : NaN,
      closeHeightMM: cf ? fh * cf : NaN,
      closeFactor: cf,
      closeMagnification: cf ? (u - f) / f : NaN
    };
  };

  /* Working distance (mm) required so that the image of a target field
     `targetWidthMM` (mm) on the object plane fills the sensor width `w`.
       u = targetWidth · f / w */
  FOV.workingDistanceToCover = function (targetWidthMM, f, w) {
    if (!FOV.isNum(targetWidthMM) || targetWidthMM <= 0) return NaN;
    if (!FOV.isNum(f) || f <= 0 || !FOV.isNum(w) || w <= 0) return NaN;
    return targetWidthMM * f / w;
  };

  /* ---------- 35mm-equivalent ("crop factor") & resolution ---------- */

  /* The full-frame (43.27mm-diagonal) focal length that gives the SAME field
     of view as lens `f` on a `w`×`h` sensor — the "35mm-equivalent" / crop
     number that lets you compare a 6mm industrial lens to a "50mm" lens.
     Diagonal-based (the standard that reproduces M4/3 = 2.0× etc.):
       equiv = f · (43.2666 / √(w²+h²)) */
  FOV.equiv35 = function (f, w, h) {
    if (!FOV.isNum(f) || f <= 0 || !FOV.isNum(w) || w <= 0 || !FOV.isNum(h) || h <= 0) return NaN;
    return f * (FF_DIAG / Math.hypot(w, h));
  };

  /* The crop factor itself (×), same diagonal convention as equiv35. */
  FOV.cropFactor = function (w, h) {
    if (!FOV.isNum(w) || w <= 0 || !FOV.isNum(h) || h <= 0) return NaN;
    return FF_DIAG / Math.hypot(w, h);
  };

  /* How much real world one pixel spans at working distance `u` (mm). This is
     the metric you want when you ask "will this camera resolve a 1mm mark?"
       pixel size (object space) = (sensorWidth / hPixels) · (u / f)
     = u · sensorWidth / (f · hPixels)
     `hPixels` is the horizontal pixel count of the sensor. */
  FOV.resolutionMMPerPixel = function (f, u, w, hPixels) {
    if (!FOV.isNum(hPixels) || hPixels <= 0) return NaN;
    var fieldW = FOV.fieldCoverage(f, w, 0, u).widthMM;
    if (!FOV.isNum(fieldW)) return NaN;
    return fieldW / hPixels;
  };

  /* ---------- preset data ---------- */

  /* Sensor / format presets. w and h are the ACTIVE imaged area in mm (the
     dimensions that go into the optics). `pixels` is a representative
     horizontal×vertical count used only for the resolution readout. `legacy`
     marks the "1/x-inch" names whose label does NOT equal the true size.
     The famous gotcha is footnoted below. */
  FOV.SENSORS = [
    // -- industrial / embedded CMOS (4:3 active areas) --
    { name: '1/4″ (industrial)',   category: 'industrial', w: 3.6,  h: 2.7,  pixels: '1280×1024', note: 'UVC / compact', legacy: true },
    { name: '1/3″ (industrial)',   category: 'industrial', w: 4.8,  h: 3.6,  pixels: '1280×1024', note: 'Most common',   legacy: true },
    { name: '1/2.5″',              category: 'industrial', w: 5.76, h: 4.32, pixels: '1280×1024', legacy: true },
    { name: '1/2″ (industrial)',   category: 'industrial', w: 6.4,  h: 4.8,  pixels: '1280×960',  note: 'High res',      legacy: true },
    { name: '2/3″',                category: 'industrial', w: 8.8,  h: 6.6,  pixels: '1600×1200', note: 'Thermo / big',  legacy: true },
    // -- photography / video --
    { name: '1″ (one-inch type)',  category: 'photo',      w: 13.2, h: 8.8,  pixels: '4000×3000', note: 'Compact/bridge', legacy: true },
    { name: 'Micro 4/3',           category: 'photo',      w: 17.3, h: 13.0, pixels: '4600×3072', note: '4/3' },
    { name: 'APS-C (Canon)',       category: 'photo',      w: 22.3, h: 14.9, pixels: '6000×4000', note: '3:2' },
    { name: 'APS-C (Sony/Nikon)',  category: 'photo',      w: 23.5, h: 15.6, pixels: '6000×4000', note: '3:2' },
    { name: 'Super 35 (cinema)',   category: 'photo',      w: 24.89, h: 18.66, pixels: '4096×2160' },
    { name: 'Full Frame 35mm',     category: 'photo',      w: 36.0, h: 24.0, pixels: '6000×4000', note: 'Reference' }
  ];

  /* A standard focal-length lineup (mm) used to build the "which lens covers
     this field?" comparison table. Industrial lenses cluster short; a
     photographic lineup is shown for the same sensor so you can see where a
     "16–50mm" kit lens would sit. */
  FOV.FOCAL_LINEUP = [2.8, 4, 5, 6, 8, 10, 12, 16, 25, 35, 50, 85, 135];

  /* The "1/x-inch" gotcha (for the How-it-works section). */
  FOV.SENSOR_NAMING_NOTE =
    'The "1/x-inch" sizes are legacy marketing labels — a "1/3-inch" sensor has a ' +
    '6.0 mm diagonal, not the 8.5 mm the label implies. The ordering is counter-' +
    'intuitive: a SMALLER fraction means a BIGGER sensor (1/4″ < 1/3″ < 1/2.5″ < ' +
    '1/2″ < 2/3″ < 1″). Always use the real active area (W × H), which is what ' +
    'this tool does.';

  // Expose for the browser. (Not an ES module so the page works over file://.)
  window.FOV = FOV;
})();
