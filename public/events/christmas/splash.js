/* Christmas splash (1–25 Dec, India time; see the events calendar in index.html).
   1) light snow on the orange layer while the splash loads;
   2) the reveal: Santa's sleigh flies across like a zipper's slider and UNZIPS the splash along
      its flight path: behind it the top half peels up and the bottom half peels down, layer by
      layer (orange, then black, then grey, like the normal curtain), showing the page beneath.
   Plain script (no app code yet). Registers window.__spEvent.reveal(root) → duration in ms.
   Phones: the zip is a clip-path polygon of ~10–15 points per layer per frame (plain shapes,
   cheap to paint); weak devices get fewer points, half the snow and no in-sleigh animation. */
(function () {
  var ev = window.__spEvent;
  if (!ev) return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2;

  /* ---------- snow ---------- */
  function snow() {
    var layer = document.querySelector("#splash .sp-orange");
    if (!layer || reduced || layer.querySelector(".xm-snow")) return;
    var box = document.createElement("div");
    box.className = "xm-snow";
    box.setAttribute("aria-hidden", "true");
    var n = weak ? 14 : 30;
    var html = "";
    for (var i = 0; i < n; i++) {
      var s = 3 + Math.random() * 6;
      var d = 7 + Math.random() * 8;
      html +=
        '<i style="--x:' + (Math.random() * 100).toFixed(1) + "%;--s:" + s.toFixed(1) + "px;--o:" + (0.35 + Math.random() * 0.5).toFixed(2) +
        ";--d:" + d.toFixed(1) + "s;--delay:" + (-Math.random() * d).toFixed(1) + "s;--sway:" + (Math.random() * 60 - 30).toFixed(0) + 'px"></i>';
    }
    box.innerHTML = html;
    layer.insertBefore(box, layer.firstChild); // under the word, ring and brand
  }
  if (document.getElementById("splash")) snow();
  else document.addEventListener("DOMContentLoaded", snow);

  /* ---------- the sleigh: vector art, 420 × 150 ---------- */
  var DEFS =
    "<defs>" +
    '<linearGradient id="xmSled" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ef4036"/><stop offset="0.55" stop-color="#c0221a"/><stop offset="1" stop-color="#7d130e"/></linearGradient>' +
    '<linearGradient id="xmGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b3"/><stop offset="0.5" stop-color="#f4c34d"/><stop offset="1" stop-color="#b57a12"/></linearGradient>' +
    '<linearGradient id="xmSuit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2463f"/><stop offset="1" stop-color="#a5151a"/></linearGradient>' +
    '<linearGradient id="xmDeer" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b47a4b"/><stop offset="1" stop-color="#6b3f22"/></linearGradient>' +
    '<linearGradient id="xmSack" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a8733f"/><stop offset="1" stop-color="#6a4221"/></linearGradient>' +
    '<linearGradient id="xmTrail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff4c8" stop-opacity="0"/><stop offset="1" stop-color="#fff4c8" stop-opacity="0.85"/></linearGradient>' +
    '<radialGradient id="xmGlow"><stop offset="0" stop-color="#ff5a4a" stop-opacity="0.9"/><stop offset="1" stop-color="#ff5a4a" stop-opacity="0"/></radialGradient>' +
    "</defs>";

  function star(x, y, r) {
    return (
      '<path class="xm-spark" d="M' + x + " " + (y - r) + " Q" + x + " " + y + " " + (x + r) + " " + y + " Q" + x + " " + y + " " + x + " " + (y + r) +
      " Q" + x + " " + y + " " + (x - r) + " " + y + " Q" + x + " " + y + " " + x + " " + (y - r) + 'z" fill="#fff6d0"/>'
    );
  }

  /** a reindeer in local coordinates (≈ 95 × 80), placed with translate */
  function deer(x, y, lead) {
    var dk = "#4a2a14";
    return (
      '<g transform="translate(' + x + " " + y + ')">' +
      // far legs (darker), then near legs, galloping out of step
      '<g class="xm-legs xm-legs-b"><path d="M18 50 L10 70 L5 74 M26 50 L30 69 L36 72" stroke="' + dk + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>' +
      '<g class="xm-legs xm-legs-f"><path d="M58 50 L70 64 L77 63 M65 50 L63 71 L59 76" stroke="' + dk + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>' +
      // tail, body, belly, harness
      '<path d="M13 41 q-9 -2 -9 -9 q7 0 11 5z" fill="#fff"/>' +
      '<ellipse cx="40" cy="45" rx="29" ry="12.5" fill="url(#xmDeer)"/>' +
      '<ellipse cx="43" cy="51" rx="18" ry="4.5" fill="#efd3ad" opacity="0.85"/>' +
      '<path d="M26 35 Q40 32 56 37" stroke="#c62828" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<circle cx="34" cy="34" r="1.6" fill="#ffd166"/><circle cx="44" cy="33.4" r="1.6" fill="#ffd166"/>' +
      // neck, head, muzzle, ear, eye
      '<path d="M56 43 Q63 30 70 21 L79 25 Q75 38 68 50z" fill="url(#xmDeer)"/>' +
      '<ellipse cx="79" cy="23" rx="11.5" ry="7.2" fill="url(#xmDeer)"/>' +
      '<ellipse cx="87.5" cy="25.5" rx="5.5" ry="4" fill="#c99363"/>' +
      '<path d="M71 18 l-8 -4 l7 6z" fill="#8a5631"/>' +
      '<circle cx="78" cy="21" r="1.7" fill="#1b0a02"/><circle cx="78.6" cy="20.4" r="0.6" fill="#fff"/>' +
      // antlers
      '<path d="M74 16 C71 9 69 5 66 -1 M70 7 L62 4 M67 2 L63 -3 M80 16 C81 9 84 5 87 0 M82 8 L90 6 M85 3 L89 -2" stroke="#5c3a1f" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
      // collar with bells
      '<path d="M62 41 Q70 46 77 35" stroke="#c62828" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
      '<circle cx="66" cy="44.5" r="2.6" fill="url(#xmGold)"/><circle cx="72" cy="42.5" r="2.6" fill="url(#xmGold)"/>' +
      // nose (the lead one glows red)
      (lead ? '<circle cx="93" cy="25" r="10" fill="url(#xmGlow)"/><circle cx="93" cy="25" r="3.8" fill="#ff2d2d"/><circle cx="92" cy="23.8" r="1.1" fill="#fff" opacity="0.8"/>' : '<circle cx="93" cy="25" r="2.6" fill="#2a160a"/>') +
      "</g>"
    );
  }

  var SVG =
    '<svg viewBox="0 0 420 150" aria-hidden="true">' +
    DEFS +
    // stardust trail behind the sleigh
    '<path d="M0 104 Q30 96 64 92 L64 112 Q30 110 0 104z" fill="url(#xmTrail)"/>' +
    star(10, 96, 6) + star(26, 84, 4.5) + star(36, 112, 3.5) + star(48, 90, 5) + star(18, 116, 3) + star(4, 80, 3.5) +
    // reins (gold, with little bells)
    '<path d="M180 70 Q228 56 262 72 M262 72 Q318 58 352 72" stroke="url(#xmGold)" stroke-width="1.8" fill="none"/>' +
    '<circle cx="220" cy="63" r="2.2" fill="url(#xmGold)"/><circle cx="300" cy="64" r="2.2" fill="url(#xmGold)"/>' +
    deer(250, 30, false) +
    deer(325, 26, true) +
    // the sack with presents, behind Santa
    '<rect x="78" y="40" width="20" height="18" rx="2" fill="#1f8a4c" transform="rotate(-12 88 49)"/>' +
    '<path d="M86 39 v20 M77 49 h21" stroke="#ffd166" stroke-width="2.4" transform="rotate(-12 88 49)"/>' +
    '<rect x="96" y="36" width="16" height="15" rx="2" fill="#2b6cd8" transform="rotate(10 104 43)"/>' +
    '<path d="M104 36 v15 M96 43 h16" stroke="#fff" stroke-width="2" transform="rotate(10 104 43)"/>' +
    '<path d="M70 82 C62 60 72 46 92 50 C112 46 122 62 114 84z" fill="url(#xmSack)"/>' +
    '<path d="M80 56 q12 -6 24 0" stroke="#4e2f15" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
    // Santa: body, fur trim, belt, arm with mitten holding the reins
    '<path d="M122 86 C118 58 132 44 150 44 C168 44 178 60 176 86z" fill="url(#xmSuit)"/>' +
    '<path d="M148 46 V86" stroke="#fff" stroke-width="5" stroke-linecap="round"/>' +
    '<rect x="122" y="70" width="55" height="7" rx="2" fill="#1b0a02"/><rect x="144" y="68.5" width="10" height="10" rx="1.5" fill="none" stroke="url(#xmGold)" stroke-width="2.4"/>' +
    '<path d="M164 58 Q174 62 180 68" stroke="url(#xmSuit)" stroke-width="9" stroke-linecap="round" fill="none"/>' +
    '<path d="M170 62 l6 4" stroke="#fff" stroke-width="5" stroke-linecap="round"/>' +
    '<circle cx="182" cy="70" r="5" fill="#1b0a02"/>' +
    // head: face, cheek, beard, moustache, eye, nose
    '<circle cx="152" cy="33" r="11.5" fill="#ffd6b5"/>' +
    '<circle cx="158" cy="36" r="3" fill="#ff9e8a" opacity="0.7"/>' +
    '<path d="M140 34 C138 52 148 58 155 56 C164 56 170 48 166 34 C161 40 156 38 153 37 C148 39 144 39 140 34z" fill="#fff"/>' +
    '<path d="M146 40 q6 -4 9 0 q4 -4 9 0" stroke="#e9e9e9" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<path d="M144 46 q4 6 2 10 M152 48 q2 6 0 9 M160 46 q-1 6 -3 9" stroke="#e6e6e6" stroke-width="1.2" fill="none"/>' +
    '<circle cx="157" cy="30" r="1.6" fill="#1b0a02"/><path d="M154 26.5 q3 -1.5 6 0" stroke="#fff" stroke-width="1.6" fill="none"/>' +
    '<circle cx="161" cy="35" r="2.6" fill="#f2a98e"/>' +
    // hat blown back by the wind, fur band, pompom trailing behind
    '<path d="M141 26 C140 12 130 8 116 14 C126 16 130 22 132 27z" fill="url(#xmSuit)"/>' +
    '<path d="M140 25 C146 14 160 14 165 24z" fill="url(#xmSuit)"/>' +
    '<rect x="138" y="22" width="30" height="7" rx="3.5" fill="#fff"/>' +
    '<circle cx="114" cy="15" r="5" fill="#fff"/>' +
    // the sleigh, in front of Santa: body with a curled front, gold trim and scrollwork
    '<path d="M64 80 C60 62 66 54 78 56 C84 57 86 64 86 74 L186 74 C190 66 198 60 208 62 C222 64 222 82 212 86 C204 112 190 120 170 120 L104 120 C80 120 66 106 64 80z" fill="url(#xmSled)"/>' +
    '<path d="M86 76 L186 76" stroke="url(#xmGold)" stroke-width="3"/>' +
    '<path d="M74 60 C66 62 66 74 70 82" stroke="url(#xmGold)" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
    '<path d="M206 66 C214 66 216 76 210 80 C206 83 202 79 205 76" stroke="url(#xmGold)" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
    '<path d="M112 98 c6 -10 18 -10 22 0 c4 10 16 10 22 0 M128 106 c4 6 12 6 16 0" stroke="url(#xmGold)" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.9"/>' +
    '<path d="M74 84 C78 104 90 114 106 116" stroke="#ff8a7a" stroke-width="2" fill="none" opacity="0.5"/>' +
    // runners with a curl at the front
    '<path d="M96 120 V134 M176 120 V134" stroke="url(#xmGold)" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M60 134 L196 134 C216 134 226 124 224 112 C222 104 212 104 212 112" stroke="url(#xmGold)" stroke-width="5" stroke-linecap="round" fill="none"/>' +
    "</svg>";

  /* ---------- the reveal: unzip ---------- */
  ev.reveal = function (root) {
    var orange = root.querySelector(".sp-orange"),
      black = root.querySelector(".sp-black"),
      grey = root.querySelector(".sp-grey");
    if (!orange || !black || !grey) return 0; // unexpected markup: the normal curtain
    var W = window.innerWidth,
      H = window.innerHeight,
      portrait = W < H;
    var w = Math.min(W * (portrait ? 0.86 : 0.44), 520);
    var h = (w * 150) / 420;
    var rear = 0.15 * w; // the zip's slider sits at the back of the sleigh
    var slope = portrait ? 2.2 : 1.15; // how fast the zip opens behind the slider
    var yA = H * (portrait ? 0.64 : 0.68),
      yB = H * (portrait ? 0.3 : 0.24),
      amp = H * 0.05;
    var N = weak ? 8 : 14; // points along each edge of the opening

    // the zip line: the sleigh's flight path, rising left to right with a gentle arc
    function lineY(x) {
      var u = Math.min(1, Math.max(0, x / W));
      return yA + (yB - yA) * u - Math.sin(Math.PI * u) * amp;
    }
    // a layer with its zip open up to `apex`: the screen minus a V opening behind the slider
    function clipFor(apex) {
      if (apex <= 0) return "none";
      var xa = Math.min(apex, W);
      var low = [],
        up = [];
      for (var i = 0; i <= N; i++) {
        var x = (xa * i) / N;
        var y = lineY(x);
        var g = (apex - x) * slope;
        low.push(x.toFixed(1) + "px " + Math.min(H, y + g).toFixed(1) + "px");
        up.unshift(x.toFixed(1) + "px " + Math.max(0, y - g).toFixed(1) + "px");
      }
      return "polygon(0 0," + W + "px 0," + W + "px " + H + "px,0 " + H + "px," + low.join(",") + "," + up.join(",") + ")";
    }
    function setClip(el, c) {
      el.style.clipPath = c;
      el.style.webkitClipPath = c;
    }

    var el = document.createElement("div");
    el.className = "xm-santa" + (weak ? " xm-weak" : "");
    el.style.setProperty("--w", w + "px");
    el.innerHTML = SVG;
    document.body.appendChild(el);
    root.style.pointerEvents = "none";
    if (weak) {
      var flakes = root.querySelector(".xm-snow");
      if (flakes) flakes.parentNode.removeChild(flakes);
    }

    // each layer unzips on its own clock, like the normal curtain's staggered layers:
    // orange (with the sleigh) first, then black, then grey. Small delays keep the black and grey
    // bands thin by the sleigh; slightly longer durations widen them as the zip opens, and grey's
    // band is always a little thicker than black's
    var D = portrait ? 2000 : 2300;
    var LAYERS = [
      { el: orange, delay: 0, dur: D },
      { el: black, delay: 60, dur: D * 1.05 },
      { el: grey, delay: 150, dur: D * 1.13 },
    ];
    var END = 150 + D * 1.13;
    var A0 = rear - w; // the sleigh starts just off the left edge
    var A1 = W + H / slope + 8; // until the layer is fully open
    var ease = function (t) {
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    };
    var t0 = performance.now();
    function frame(now) {
      var ms = now - t0;
      var t = Math.min(1, ms / END);
      var a = 0;
      for (var k = 0; k < LAYERS.length; k++) {
        var L = LAYERS[k];
        var p = Math.min(1, Math.max(0, (ms - L.delay) / L.dur));
        var ak = A0 + (A1 - A0) * ease(p);
        if (k === 0) a = ak;
        setClip(L.el, clipFor(ak));
      }
      // the sleigh rides the zip line, tilted along it, until it leaves the screen
      if (el) {
        var x = a - rear;
        if (x > W + 10) {
          el.parentNode.removeChild(el);
          el = null;
        } else {
          var ax = Math.min(W, Math.max(0, a));
          var tilt = (Math.atan2(lineY(ax + 4) - lineY(ax - 4), 8) * 180) / Math.PI;
          el.style.transform = "translate3d(" + x.toFixed(1) + "px," + (lineY(ax) - h * 0.84).toFixed(1) + "px,0) rotate(" + tilt.toFixed(2) + "deg)";
        }
      }
      if (t < 1) requestAnimationFrame(frame);
      else {
        root.style.visibility = "hidden";
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }
    }
    requestAnimationFrame(frame);
    return END + 80;
  };
})();
