/* ============================================================================
   FOV & FOCAL LENGTH CALCULATOR — app.js (UI layer)
   Reads the input controls, calls the pure optics functions in optics.js, and
   renders: the results tiles, the SVG field-of-view diagram, the standard-
   lens comparison table, and saved setups (localStorage). Also handles the
   theme toggle and mode switching.
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------- element refs ---------------- */
  var el = {
    modeFov: $('#modeFov'), modeFocal: $('#modeFocal'), modeSub: $('#modeSub'),
    focalField: $('#focalField'), focal: $('#focal'), focalRange: $('#focalRange'),
    fovField: $('#fovField'), targetHfov: $('#targetHfov'), targetHfovRange: $('#targetHfovRange'),
    targetAxis: $('#targetAxis'),
    sensor: $('#sensor'), sw: $('#sw'), sh: $('#sh'), sp: $('#sp'), sensorMatch: $('#sensorMatch'),
    working: $('#working'), workingRange: $('#workingRange'),
    targetW: $('#targetW'),
    results: $('#results'), resSub: $('#resSub'),
    diagram: $('#diagram'), tableSub: $('#tableSub'),
    tbody: $('#lensTable tbody'),
    setName: $('#setName'), saveBtn: $('#saveBtn'),
    savedSelect: $('#savedSelect'), loadBtn: $('#loadBtn'), delBtn: $('#delBtn'),
    installBtn: $('#installBtn')
  };

  /* ---------------- number formatting ---------------- */
  function num(x, dp) {
    if (typeof x !== 'number' || !isFinite(x)) return '—';
    var d = (dp == null ? 1 : dp);
    var s = x.toFixed(d);
    if (d > 0) s = s.replace(/\.?0+$/, '');
    return s;
  }
  function len(mm, unit) {
    // pick cm or mm automatically for field sizes
    if (typeof mm !== 'number' || !isFinite(mm)) return '—';
    if (unit === 'cm') return num(mm / 10, mm < 50 ? 2 : 1) + ' cm';
    if (mm >= 1000) return num(mm / 1000, 2) + ' m';
    if (mm >= 10) return num(mm, 1) + ' mm';
    return num(mm, 2) + ' mm';
  }
  /* A focal length is a physical distance: at the tool's max target angle the
     required f can drop below 0.1 mm, which num(f,1) would round to a bogus
     "0 mm". Show those honestly as "< 0.1 mm" (no such rectilinear lens exists). */
  function focalTxt(f) {
    if (!isFinite(f) || f <= 0) return '—';
    if (f < 0.05) return '< 0.1 mm';
    return num(f, 1) + ' mm';
  }
  function resLabel(mmPerPixel) {
    if (typeof mmPerPixel !== 'number' || !isFinite(mmPerPixel) || mmPerPixel <= 0) return '—';
    if (mmPerPixel >= 0.1) return num(mmPerPixel, 2) + ' mm/pix';
    if (mmPerPixel >= 0.01) return num(mmPerPixel * 1000, 0) + ' µm/pix';
    return num(mmPerPixel * 1e6, 0) + ' nm/pix';
  }

  /* ---------------- read the form ---------------- */
  function readForm() {
    return {
      mode: el.modeFocal.classList.contains('active') ? 'focal' : 'fov',
      focal: parseFloat(el.focal.value),
      targetHfov: parseFloat(el.targetHfov.value),
      fovAxis: getAxis(),
      w: parseFloat(el.sw.value),
      h: parseFloat(el.sh.value),
      working: parseFloat(el.working.value),
      targetW: parseFloat(el.targetW.value),
      sensorName: el.sensor.options[el.sensor.selectedIndex] ? el.sensor.options[el.sensor.selectedIndex].textContent : 'Custom',
      // horizontal pixel count: user's override if typed, else the preset's,
      // else 1280 for a fully custom sensor. Drives the mm/pixel readout.
      hPixels: (function () {
        var manual = parseInt(el.sp.value, 10);
        if (FOV.isNum(manual) && manual > 0) return manual;
        var opt = el.sensor.options[el.sensor.selectedIndex] || {};
        return parseInt(opt.dataset.pixels, 10) || 1280;
      })()
    };
  }

  /* ---------------- results ---------------- */
  function tile(cls, title, value, sub) {
    return '<div class="tile' + (cls ? ' ' + cls : '') + '"><div class="t">' + title +
      '</div><div class="v">' + value + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>';
  }

  /* The focal length that actually drives this view: the lens you picked (FOV
     mode) or the one computed to meet the target on the chosen axis
     (Find-the-lens mode). All shared readouts (coverage, resolution) and the
     diagram use this, so the picture always matches the answer on screen. */
  function effectiveFocal(p) {
    return p.mode === 'focal' ? FOV.focalFromAxisFov(p.targetHfov, p.w, p.h, p.fovAxis) : p.focal;
  }
  /* Human label for the target axis (spec sheets quote diagonal, so D is common). */
  var AXIS_LABEL = { h: 'horizontal', v: 'vertical', d: 'diagonal' };
  var AXIS_SHORT = { h: 'H', v: 'V', d: 'D' };

  /* The target-axis segmented control is a group of buttons, not a <select>;
     its "value" is whichever button has the .active class. */
  function getAxis() {
    var on = el.targetAxis && el.targetAxis.querySelector('button.active');
    return on ? on.getAttribute('data-axis') : 'h';
  }
  function setAxis(a) {
    if (!el.targetAxis) return;
    $$('#targetAxis button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-axis') === a);
    });
  }

  function renderResults(p) {
    var fEff = effectiveFocal(p);
    var cov = FOV.fieldCoverage(fEff, p.w, p.h, p.working);
    var res = FOV.resolutionMMPerPixel(fEff, p.working, p.w, p.hPixels);
    var axisLbl = AXIS_LABEL[p.fovAxis] || 'horizontal';

    var html = '';
    if (p.mode === 'fov') {
      var fov = FOV.fovFromFocal(p.focal, p.w, p.h);
      html += tile('hero-tile', 'Horizontal FOV', num(fov.h, 1) + '°',
        'V ' + num(fov.v, 1) + '°  ·  Diag ' + num(fov.d, 1) + '°');
      html += tile('', 'Focal length', num(p.focal, 1) + ' mm', 'the lens you have');
      html += tile('', '35mm-equivalent', num(FOV.equiv35(p.focal, p.w, p.h), 0) + ' mm',
        'looks like a ' + num(FOV.equiv35(p.focal, p.w, p.h), 0) + 'mm full-frame');
    } else {
      html += tile('hero-tile', 'Focal length needed', focalTxt(fEff),
        'for a ' + num(p.targetHfov, 0) + '° ' + axisLbl + ' view');
      html += tile('', '35mm-equivalent', focalTxt(FOV.equiv35(fEff, p.w, p.h)),
        'crop ×' + num(FOV.cropFactor(p.w, p.h), 2));
      var fv = FOV.fovFromFocal(fEff, p.w, p.h);
      html += tile('', 'That lens sees', num(fv.h, 1) + '° H', 'V ' + num(fv.v, 1) + '°  ·  Diag ' + num(fv.d, 1) + '°');
      html += tile('', 'Closest standard', num(closestStandard(p)) + ' mm', 'highlighted in the lineup below');
    }
    // shared coverage
    html += tile('', 'Field covered', len(cov.widthMM) + ' × ' + len(cov.heightMM),
      'at ' + len(p.working) + ' · ' +
      (FOV.isNum(cov.closeMagnification) ? 'mag 1:' + num(cov.closeMagnification, 1)
                                         : 'no real image (u ≤ f)'));
    html += tile('', 'Resolution', resLabel(res), 'world per pixel · ' + p.hPixels + 'px wide');
    // optional: "how far back to stand so a target this wide fills the frame?"
    if (FOV.isNum(p.targetW) && p.targetW > 0) {
      var uNeed = FOV.workingDistanceToCover(p.targetW, fEff, p.w);
      html += tile('', 'To fill the frame with a ' + len(p.targetW) + ' target',
        FOV.isNum(uNeed) ? len(uNeed) : '—',
        'stand this far back (fills the sensor width)');
    }

    el.results.innerHTML = html;

    // model-limit warnings (close focus, fisheye)
    var warns = [];
    if (FOV.isNum(fEff) && fEff > 0) {
      if (FOV.isNum(p.working) && p.working > fEff && p.working < 5 * fEff) {
        // finite-focus field is smaller by f/u (here always in (0, 0.2·u) → pct in (20,100))
        var pct = Math.round(fEff / p.working * 100);
        warns.push('<span class="pill warn">⚠ close focus</span> working distance is only ' +
          num(p.working / fEff, 1) + '× focal — the real field is ~' + pct +
          '% smaller than shown; verify on a test target.');
      } else if (FOV.isNum(p.working) && p.working > 0 && p.working <= fEff) {
        warns.push('<span class="pill bad">⚠ no image</span> the object is at/inside the focal ' +
          'length (' + len(p.working) + ' ≤ ' + focalTxt(fEff) + ') — no real image forms; ' +
          'increase the working distance.');
      }
    }
    var fv2 = FOV.fovFromFocal(fEff, p.w, p.h);
    if (p.mode === 'focal' && p.fovAxis === 'd' && p.targetHfov > 115) {
      warns.push('<span class="pill warn">⚠ fisheye</span> above ~115° diagonal, only ' +
        'fisheye (non-rectilinear) lenses exist — the pinhole formula below stops applying.');
    } else if (FOV.isNum(fv2.d) && fv2.d > 100) {
      warns.push('<span class="pill warn">⚠ wide lens</span> ~' + num(fv2.d, 0) +
        '° diagonal: expect several-% distortion and corner vignetting; usable view may be narrower.');
    }
    var wEl = $('#resultWarns');
    wEl.innerHTML = warns.length
      ? warns.map(function (x) { return '<div class="warn-line">' + x + '</div>'; }).join('')
      : '';

    el.resSub.textContent = p.mode === 'fov'
      ? (num(p.focal, 1) + 'mm on ' + p.sensorName)
      : (num(p.targetHfov, 0) + '° ' + AXIS_SHORT[p.fovAxis] + ' target · ' + p.sensorName);
  }

  /* ---------------- standard-lens table ---------------- */
  /* The standard lens "closest" to your target — using the SAME ranking as the
     table below (FOV-nearest in focal mode, focal-nearest in FOV mode) so the
     "Closest standard" tile and the highlighted row always name the same lens. */
  function closestStandard(p) {
    var targetFocal = effectiveFocal(p);
    var rankByFov = p.mode === 'focal' && FOV.isNum(p.targetHfov);
    var best = null, bd = Infinity;
    FOV.FOCAL_LINEUP.forEach(function (f) {
      var fov = FOV.fovFromFocal(f, p.w, p.h);
      var d = rankByFov ? Math.abs(fov[p.fovAxis] - p.targetHfov) : Math.abs(f - targetFocal);
      if (d < bd) { bd = d; best = f; }
    });
    return best;
  }

  function renderTable(p) {
    var targetFocal = effectiveFocal(p);
    // Which row is "closest"? The table caption promises the standard lens whose
    // FIELD OF VIEW is closest to your target (focal mode) — so in focal mode we
    // rank by target-axis FOV error, not focal-length error (the two orderings
    // diverge at wide angles, where f = dim/2tan(fov/2) is convex in fov). In
    // FOV mode the caption says "your Xmm highlighted", so we rank by |Δfocal|.
    var rankByFov = p.mode === 'focal' && FOV.isNum(p.targetHfov);
    var rows = FOV.FOCAL_LINEUP.map(function (f) {
      var fov = FOV.fovFromFocal(f, p.w, p.h);
      var cov = FOV.fieldCoverage(f, p.w, p.h, p.working);
      var res = FOV.resolutionMMPerPixel(f, p.working, p.w, p.hPixels);
      var d = rankByFov ? Math.abs(fov[p.fovAxis] - p.targetHfov) : Math.abs(f - targetFocal);
      return { f: f, fov: fov, cov: cov, res: res, d: d };
    });
    var minD = Math.min.apply(null, rows.map(function (r) { return r.d; }));

    el.tbody.innerHTML = rows.map(function (r) {
      var best = r.d === minD ? ' class="best"' : '';
      return '<tr' + best + '>' +
        '<td class="num"><b>' + num(r.f, 1) + '</b> mm</td>' +
        '<td class="num">' + num(FOV.equiv35(r.f, p.w, p.h), 0) + ' mm</td>' +
        '<td class="num">' + num(r.fov.h, 1) + '°</td>' +
        '<td class="num">' + num(r.fov.v, 1) + '°</td>' +
        '<td class="num">' + len(r.cov.widthMM) + ' × ' + len(r.cov.heightMM) + '</td>' +
        '<td class="num">' + resLabel(r.res) + '</td></tr>';
    }).join('');

    el.tableSub.textContent = p.mode === 'focal'
      ? 'target ' + focalTxt(targetFocal) + ' · pick the closest'
      : 'your ' + focalTxt(p.focal) + ' highlighted';
  }

  /* ---------------- SVG diagram ---------------- */
  /* Schematic (NOT to angle-scale). It shows the ray path — lens → FOV cone →
     sensor at the focal plane → field at the target — and the cone is drawn to
     open in true proportion to the horizontal FOV where the angle is small
     enough to fit the canvas, clamping at the widest readable opening. The
     exact degree value is the label on the arc and in the tiles, never the
     wedge width. The arc is drawn to span the cone exactly (both use the same
     clamped half-angle, centered on the lens), so the arc and the cone always
     agree visually. */
  function renderDiagram(p) {
    var fEff = effectiveFocal(p);
    var fov = FOV.fovFromFocal(fEff, p.w, p.h);
    var cov = FOV.fieldCoverage(fEff, p.w, p.h, p.working);

    var W = 560, H = 280, cy = 118, lensX = 92, sensorX = 132, objX = W - 66;
    var fovH = FOV.isNum(fov.h) ? fov.h : 40;   // neutral wedge when FOV is invalid
    var halfDeg = Math.max(3, Math.min(fovH / 2, 84)); // clamp for readability
    var tanHalf = Math.tan(halfDeg * Math.PI / 180);

    // The cone opens with the true FOV, clamped to the largest half-height that
    // fits the canvas; coneHalfDeg is the wedge's ACTUAL (post-clamp) angle, and
    // the arc is drawn at that same angle so the two always match.
    var maxHalf = H / 2 - 24;                    // 116px
    var fieldHalf = Math.min(maxHalf, (objX - lensX) * tanHalf);
    var coneHalfRad = Math.atan2(fieldHalf, objX - lensX);
    var coneHalfDeg = coneHalfRad * 180 / Math.PI;
    var topField = cy - fieldHalf, botField = cy + fieldHalf;
    // sensor sits inside the cone at the focal plane, at a readable size
    var sensorHalf = Math.max(6, (sensorX - lensX) * Math.tan(coneHalfRad) * 0.72);
    var topSen = cy - sensorHalf, botSen = cy + sensorHalf;

    var arcR = 64;
    function pt(angDeg, r) {
      var a = angDeg * Math.PI / 180;
      return [lensX + r * Math.cos(a), cy - r * Math.sin(a)];
    }
    var arcTop = pt(coneHalfDeg, arcR);   // on the cone's upper edge
    var arcBot = pt(-coneHalfDeg, arcR);  // on the cone's lower edge

    var v = {
      info: 'var(--info)', accent: 'var(--accent)', accent2: 'var(--accent-2)',
      text: 'var(--text-2)', text3: 'var(--text-3)', border: 'var(--border-2)'
    };

    var svg =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Field of view diagram (schematic)">' +
      // target plane
      '<line x1="' + objX + '" y1="16" x2="' + objX + '" y2="' + (H - 16) + '" stroke="' + v.border + '" stroke-dasharray="3 4" stroke-width="1"/>' +
      // FOV cone
      '<polygon points="' + lensX + ',' + cy + ' ' + objX + ',' + topField + ' ' + objX + ',' + botField + '" fill="' + v.accent + '" opacity="0.09"/>' +
      '<line x1="' + lensX + '" y1="' + cy + '" x2="' + objX + '" y2="' + topField + '" stroke="' + v.accent + '" stroke-width="1.4" opacity="0.75"/>' +
      '<line x1="' + lensX + '" y1="' + cy + '" x2="' + objX + '" y2="' + botField + '" stroke="' + v.accent + '" stroke-width="1.4" opacity="0.75"/>' +
      // angle arc — spans the cone exactly: endpoints on the two cone edges,
      // centered on the lens (sweep=1 bulges out toward the scene through x=156)
      '<path d="M ' + arcTop[0] + ' ' + arcTop[1] + ' A ' + arcR + ' ' + arcR + ' 0 0 1 ' + arcBot[0] + ' ' + arcBot[1] + '" fill="none" stroke="' + v.accent + '" stroke-width="1.3"/>' +
      // field bracket
      '<line x1="' + (objX - 7) + '" y1="' + topField + '" x2="' + (objX - 7) + '" y2="' + botField + '" stroke="' + v.info + '" stroke-width="2.5"/>' +
      // sensor (at the focal plane)
      '<line x1="' + sensorX + '" y1="' + topSen + '" x2="' + sensorX + '" y2="' + botSen + '" stroke="' + v.accent2 + '" stroke-width="4" stroke-linecap="round"/>' +
      // lens
      '<line x1="' + lensX + '" y1="' + (cy - 46) + '" x2="' + lensX + '" y2="' + (cy + 46) + '" stroke="' + v.accent + '" stroke-width="5" stroke-linecap="round"/>' +
      // back-focus (focal length) dimension
      '<line x1="' + lensX + '" y1="' + (cy + 52) + '" x2="' + sensorX + '" y2="' + (cy + 52) + '" stroke="' + v.text3 + '" stroke-width="1"/>' +
      '<line x1="' + lensX + '" y1="' + (cy + 48) + '" x2="' + lensX + '" y2="' + (cy + 56) + '" stroke="' + v.text3 + '" stroke-width="1"/>' +
      '<line x1="' + sensorX + '" y1="' + (cy + 48) + '" x2="' + sensorX + '" y2="' + (cy + 56) + '" stroke="' + v.text3 + '" stroke-width="1"/>' +
      // labels (de-conflicted)
      '<text x="' + lensX + '" y="' + (cy - 52) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + v.accent + '">LENS</text>' +
      '<text x="' + ((lensX + sensorX) / 2) + '" y="' + (cy + 64) + '" text-anchor="middle" font-size="10" fill="' + v.text3 + '">f' + (p.mode === 'focal' ? ' (needed)' : '') + ' = ' + focalTxt(fEff) + '</text>' +
      '<text x="' + (sensorX + 9) + '" y="' + (topSen - 5) + '" font-size="10" fill="' + v.accent2 + '">sensor ' + num(p.h, 1) + ' mm</text>' +
      '<text x="' + (objX - 12) + '" y="' + (topField - 7) + '" text-anchor="end" font-size="10" fill="' + v.info + '">field ' + len(cov.heightMM) + '</text>' +
      '<text x="' + (objX + 8) + '" y="' + (cy + 3) + '" font-size="9" fill="' + v.text3 + '">target</text>' +
      '<text x="' + (lensX + 80) + '" y="' + (cy + 4) + '" font-size="12" font-weight="700" fill="' + v.accent + '">' + num(fov.h, 0) + '°</text>' +
      '</svg>';

    el.diagram.innerHTML = svg;
  }

  /* ---------------- sensor preset select ---------------- */
  function buildSensorSelect() {
    var html = '<option value="custom" data-pixels="1280">Custom (type W × H)</option>';
    html += groupOpt('industrial', 'Industrial / embedded');
    html += groupOpt('photo', 'Photography / video');
    el.sensor.innerHTML = html;
    // default to the common 1/3"
    var def = FOV.SENSORS.filter(function (s) { return s.note === 'Most common'; })[0];
    if (def) { el.sensor.value = def.name; applySensor(def); }
  }
  function groupOpt(cat, label) {
    return '<optgroup label="' + label + '">' + FOV.SENSORS.filter(function (s) { return s.category === cat; })
      .map(function (s) {
        return '<option value="' + s.name + '" data-pixels="' + s.pixels.split('×')[0] + '">' + s.name + '</option>';
      }).join('') + '</optgroup>';
  }
  function applySensor(s) {
    el.sw.value = s.w;
    el.sh.value = s.h;
    el.sp.value = String(s.pixels.split('×')[0]);   // auto-fill h-pixels from the preset
    el.sensorMatch.textContent = s.pixels + ' · diag ' + num(Math.hypot(s.w, s.h), 1) + ' mm';
  }

  /* ---------------- mode switching ---------------- */
  function setMode(mode) {
    var isFocal = mode === 'focal';
    el.modeFocal.classList.toggle('active', isFocal);
    el.modeFov.classList.toggle('active', !isFocal);
    el.focalField.hidden = isFocal;
    el.fovField.hidden = !isFocal;
    el.modeSub.textContent = isFocal ? 'what I need → which lens' : 'what I have → what I see';
    setUrlMode(mode);
    update();
  }

  /* ---------------- master update ---------------- */
  function update() {
    var p = readForm();
    renderResults(p);
    renderTable(p);
    renderDiagram(p);
  }

  /* ---------------- saved setups (localStorage) ---------------- */
  var SAVE_KEY = 'fov-saved-v1';
  /* Guard against a corrupt store: JSON that parses to a non-array (or an
     array with non-object entries) would otherwise throw in renderSavedSelect
     and blank the whole tool on load. Filter to sane entries instead. */
  function loadSaved() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return []; }
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (s) { return s && typeof s === 'object' && s.name != null; });
  }
  function saveSaved(a) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(a)); } catch (e) {} }
  function renderSavedSelect() {
    var arr = loadSaved();
    var cur = el.savedSelect.value;
    el.savedSelect.innerHTML = '<option value="">— saved setups —</option>' +
      arr.map(function (s, i) { return '<option value="' + i + '">' + s.name + '</option>'; }).join('');
    if (cur !== '') el.savedSelect.value = cur;
  }
  function captureState() {
    var p = readForm();
    var nm = p.mode === 'focal'
      ? (p.targetHfov + '° ' + (AXIS_SHORT[p.fovAxis] || 'H') + ' target')
      : (p.focal + 'mm lens');
    return { name: el.setName.value.trim() || nm,
      mode: p.mode, focal: p.focal, targetHfov: p.targetHfov, fovAxis: p.fovAxis,
      w: p.w, h: p.h, hPixels: p.hPixels, working: p.working, targetW: p.targetW,
      sensorName: p.sensorName };
  }
  function applyState(s) {
    setMode(s.mode === 'focal' ? 'focal' : 'fov');
    el.focal.value = s.focal; syncRange(el.focal, el.focalRange);
    el.targetHfov.value = s.targetHfov; syncRange(el.targetHfov, el.targetHfovRange);
    if (s.fovAxis) setAxis(s.fovAxis);
    el.sw.value = s.w; el.sh.value = s.h;
    // find a matching preset by name, else leave custom
    var match = FOV.SENSORS.filter(function (x) { return x.name === s.sensorName; })[0];
    if (match) { el.sensor.value = match.name; applySensor(match); }
    else { el.sensor.value = 'custom'; el.sensorMatch.textContent = 'custom'; }
    // restore the stored h-pixels AFTER applySensor (which auto-fills from the preset)
    if (FOV.isNum(s.hPixels) && s.hPixels > 0) el.sp.value = String(s.hPixels);
    el.working.value = s.working; syncRange(el.working, el.workingRange);
    if (FOV.isNum(s.targetW) && s.targetW > 0) el.targetW.value = s.targetW;
    el.setName.value = s.name;
    update();
  }

  /* ---------------- sync: number input <-> range ---------------- */
  function syncRange(input, range) {
    var v = parseFloat(input.value);
    if (isFinite(v) && v >= range.min && v <= range.max) range.value = v;
  }
  function bindPair(input, range, onInput) {
    input.addEventListener('input', function () { syncRange(input, range); onInput(); });
    range.addEventListener('input', function () { input.value = range.value; onInput(); });
  }

  /* ---------------- theme ---------------- */
  var THEME_KEY = 'fov-theme-v1';
  var THEME_ICONS = { light: '☀️', dark: '🌙', system: '🖥️' };
  function getTheme() { try { var t = localStorage.getItem(THEME_KEY); return (t === 'light' || t === 'dark') ? t : 'system'; } catch (e) { return 'system'; } }
  function applyTheme() {
    var t = getTheme();
    var root = document.documentElement;
    if (t === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', t);
    var btn = $('.theme-toggle'), ic = btn && btn.querySelector('.theme-icon');
    if (ic) ic.textContent = THEME_ICONS[t];
    if (btn) btn.title = 'Theme: ' + t + ' — click to change';
  }
  function cycleTheme() {
    var order = ['system', 'light', 'dark'];
    var next = order[(order.indexOf(getTheme()) + 1) % 3];
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    applyTheme();
  }

  /* ---------------- install as a PWA ---------------- */
  /* Browsers only offer to install from a web host (not file://), and only
     after the page has proven itself installable (valid manifest + icons). We
     catch the browser's native beforeinstallprompt event, stash it, and reveal
     our own "Install" button; clicking it re-fires the prompt. On mobile the
     same manifest drives the "Add to Home Screen" / "Install" menu item, so
     there is nothing extra to do there. */
  var deferredInstallPrompt = null;
  function enableInstallPrompt() {
    if (!el.installBtn) return;
    if (deferredInstallPrompt) { el.installBtn.hidden = false; return; }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();                 // stop the browser's own automatic UI
      deferredInstallPrompt = e;
      el.installBtn.hidden = false;
    });
    el.installBtn.addEventListener('click', async function () {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch (e) {}
      deferredInstallPrompt = null;       // consumed either way
      el.installBtn.hidden = true;
    });
    // If the app was installed via the browser's own UI (or is already a PWA),
    // hide the button — there's nothing left to install.
    window.addEventListener('appinstalled', function () {
      el.installBtn.hidden = true;
    });
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      el.installBtn.hidden = true;        // already running as an installed app
    }
  }

  /* ---------------- wire up ---------------- */
  function init() {
    applyTheme();
    buildSensorSelect();
    renderSavedSelect();
    enableInstallPrompt();

    el.modeFov.addEventListener('click', function () { setMode('fov'); });
    el.modeFocal.addEventListener('click', function () { setMode('focal'); });

    bindPair(el.focal, el.focalRange, update);
    bindPair(el.targetHfov, el.targetHfovRange, update);
    bindPair(el.working, el.workingRange, update);

    $$('#targetAxis button').forEach(function (b) {
      b.addEventListener('click', function () { setAxis(b.getAttribute('data-axis')); update(); });
    });

    el.sensor.addEventListener('change', function () {
      var s = FOV.SENSORS.filter(function (x) { return x.name === el.sensor.value; })[0];
      if (s) applySensor(s); else el.sensorMatch.textContent = 'custom';
      update();
    });
    [el.sw, el.sh].forEach(function (inp) {
      inp.addEventListener('input', function () {
        // editing width/height by hand -> mark custom
        var s = FOV.SENSORS.filter(function (x) { return x.name === el.sensor.value; })[0];
        if (s && (Math.abs(parseFloat(el.sw.value) - s.w) > 0.001 || Math.abs(parseFloat(el.sh.value) - s.h) > 0.001)) {
          el.sensor.value = 'custom'; el.sensorMatch.textContent = 'custom';
        }
        update();
      });
    });
    // editing h-pixels only changes the resolution readout, not the format match
    el.sp.addEventListener('input', update);
    el.targetW.addEventListener('input', update);

    el.saveBtn.addEventListener('click', function () {
      var arr = loadSaved();
      arr.push(captureState());
      saveSaved(arr);
      renderSavedSelect();
      var st = captureState();
      el.savedSelect.value = arr.length - 1;
      el.setName.value = st.name;
    });
    el.loadBtn.addEventListener('click', function () {
      var i = parseInt(el.savedSelect.value, 10);
      if (isNaN(i)) return;
      var s = loadSaved()[i];
      if (s) applyState(s);
    });
    el.delBtn.addEventListener('click', function () {
      var i = parseInt(el.savedSelect.value, 10);
      if (isNaN(i)) return;
      var arr = loadSaved(); arr.splice(i, 1); saveSaved(arr); renderSavedSelect();
    });

    $('.theme-toggle').addEventListener('click', cycleTheme);
    $('.reset-btn').addEventListener('click', function () {
      if (confirm('Reset all inputs to defaults?')) { location.reload(); }
    });

    // deep link: index.html?mode=focal opens straight in "Find the lens" mode
    try {
      var qs = new URLSearchParams(location.search);
      var tm = qs.get('theme');
      // ?theme= is a session-only preview (does not overwrite the saved preference)
      if (tm === 'dark' || tm === 'light') document.documentElement.setAttribute('data-theme', tm);
      var m = qs.get('mode');
      if (m === 'focal' || m === 'fov') setMode(m); else update();
    } catch (e) { update(); }
  }

  /* keep the mode in the URL so a "Find the lens" view is shareable */
  function setUrlMode(mode) {
    try {
      var u = new URL(location.href);
      if (mode === 'focal') u.searchParams.set('mode', 'focal'); else u.searchParams.delete('mode');
      history.replaceState(null, '', u.toString());
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Register the offline service worker. Only meaningful on a secure origin
  // (https or localhost) — over file:// there is no secure context, so we
  // skip silently and the tool still works fine as plain static files.
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    var secure = location.protocol === 'https:' ||
      location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!secure) return;
    navigator.serviceWorker.register('sw.js').catch(function () { /* non-fatal */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', registerServiceWorker);
  else registerServiceWorker();
})();
