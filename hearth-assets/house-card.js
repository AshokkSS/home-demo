// Hearth house card: the painted house, day or night, with each room's light drawn on or off.
// Tap a window (or the front door for the porch light) to switch that light; the picture changes at once and
// follows Home Assistant after. Hold a window for its full controls. The loft glow takes the loft light's colour.
// The front door is drawn open while its contact sensor is open. Cars on the drive come from the Blink spots.
const VER = "11";
const BASE = "/hearth-assets/house/";
const VW = 1428, VB = [0, 30, 1428, 1041];                     // picture size, and the part of it shown
// light overlays: box in the picture (x0, y0, x1, y1)
const LAYERS = {
  door: [665, 448, 910, 728], porch: [525, 441, 924, 763], loft: [693, 91, 833, 224], bed1: [791, 217, 980, 378],
  bed2: [644, 287, 788, 455], bed4: [378, 322, 812, 578], hall: [700, 350, 1197, 686],
};
const DRAW = ["hall", "porch", "door", "bed4", "bed2", "bed1", "loft"];   // bottom to top
// tap areas (x, y, w, h) and the name shown when a room has no light yet
const ZONES = {
  loft: { box: [700, 100, 130, 115], name: "Loft" }, bed1: { box: [810, 240, 155, 125], name: "Bedroom 1" },
  bed2: { box: [655, 305, 100, 105], name: "Bedroom 2" }, bed4: { box: [445, 340, 115, 110], name: "Bedroom 4" },
  hall: { box: [810, 385, 155, 95], name: "Hall" }, porch: { box: [620, 460, 155, 155], name: "Porch" },
};
const CAM = [793, 477];                                     // the Blink camera, right of the front door
const BELL = [676, 540];                                    // the doorbell, left of the front door
const WALLS = [380, 575, 1005, 345];                         // the front walls, drawn over the cars
// Each spot: where its parked car's picture stands (bottom-centre, picture px), the way that car faces when parked
// (nose angle on screen: 0 right, 90 down, -90 up) and the bend of the lane into it. A car drives in forwards from
// the gate along a quadratic curve (gate -> ctrl -> spot), seen from behind up the lane and turning into its parked
// picture; it leaves by reversing out the same way. car: its pictures, car_<car>.webp (parked) + car_<car>_rear.webp.
const SLOTS = {
  middle: { car: "grey", at: [952.7, 669.4], nose: -35, ctrl: [880, 740] },
  left: { car: "blue", at: [1098.7, 740.5], nose: -35, ctrl: [885, 790] },
  right: { car: "white", at: [636.5, 806.7], nose: -145, ctrl: [780, 880] },
};
// Any car can stand in any spot (user 2026-12-15): the car follows the colour the spot reports, not the spot.
// Each car has a picture for each of the two parked headings (-35 left/middle, -145 right) and a rear view for the
// lane: file, size and the point under its axle midpoint (from the sprite tyre contacts, CODEX_IMPL/out/v3
// sprite_manifest.json). A car is placed so that point lands where the spot's own car has its axle midpoint.
const CARS = {
  grey: { "-35": ["car_grey", 305, 191, 160.7, 115.7], "-145": ["car_grey_h-145", 305, 208, 141.9, 132.1], rear: ["car_grey_rear", 159, 203] },
  blue: { "-35": ["car_blue", 273, 159, 144.8, 102.6], "-145": ["car_blue_h-145", 273, 184, 129.1, 114.3], rear: ["car_blue_rear", 160, 176] },
  white: { "-35": ["car_white_h-35", 295, 181, 164.9, 119.5], "-145": ["car_white", 295, 199, 144.8, 117.1], rear: ["car_white_rear", 168, 198] },
  generic: { "-35": ["car_generic_h-24", 282, 186, 155.5, 115.1], "-145": ["car_generic_h-148", 282, 199, 142.1, 119.6], rear: ["car_generic_h-90", 150, 189] },
};
// the colour a spot reports -> the car drawn. "black" is the grey BMW at dusk; any other car is a visitor (generic).
const CAR_OF = { blue: "blue", silver: "grey", grey: "grey", black: "grey", white: "white", red: "generic", green: "generic", other: "generic" };
const FRESH_MS = 90000;                                       // an older change (reload, reconnect) is placed, not driven
const ORDER = ["middle", "left", "right"];
const GATE = [875, 945], EXIT = [-30, 170];                  // a car standing in the gate (bottom-centre); on past it
const GONE = 1.35;                                           // progress past the gate (1) where a car has faded out
const DRIVE_MS = 6500, TILT = 7;                             // gate to spot; how far each picture leans while turning
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// loft colour chips: null = the light's warm white
const CHIPS = [["warm", null, "#ffc978"], ["white", [255, 244, 229], "#fff4e5"], ["red", [255, 40, 30], "#ff3b2f"],
  ["pink", [255, 60, 170], "#ff3caa"], ["purple", [140, 60, 255], "#8c3cff"], ["blue", [40, 110, 255], "#286eff"],
  ["cyan", [0, 220, 255], "#00dcff"], ["green", [40, 230, 80], "#28e650"]];
const HOLD = 500, PENDING = 8000;
const f1 = n => n.toFixed(1);

const DRIVE = [[395, 600], [1000, 400], [1380, 610], [1380, 745], [790, 915], [390, 712]];   // the drive: opens Blink
const MOVE = 12;                                             // px of finger travel that turns a press into a scroll
const okRgb = v => Array.isArray(v) && v.length === 3 && v.every(n => Number.isFinite(n) && n >= 0 && n <= 255);
const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return [0, 0]; let h = mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [((h * 60) + 360) % 360, d / mx]; };
const near = (a, b) => { const [h1, s1] = hue(a), [h2, s2] = hue(b), dh = Math.abs(h1 - h2);
  return Math.abs(s1 - s2) < .2 && (s1 < .15 || Math.min(dh, 360 - dh) < 15); };
const RGB_MODES = ["hs", "rgb", "rgbw", "rgbww", "xy", "color_temp"];   // modes whose rgb_color means something
const WARM_K = 3300;                                          // at or below this a white light shows the painted glow

class HearthHouseCard extends HTMLElement {
  setConfig(config) {
    this._cfg = Object.assign({
      porch: "light.porch_light", bed2: "light.bedroom_2", bed1: "light.bedroom_1", loft: "light.loft_lights",
      bed4: null, hall: null, door: "binary_sensor.porch_front_door",
      left: "sensor.driveway_left", middle: "sensor.driveway_middle", right: "sensor.driveway_right",
      camera_motion: "binary_sensor.front_door_front_camera_motion",
      doorbell: "camera.front_door_front_door_doorbell", doorbell_ring: "binary_sensor.front_door_doorbell_rang",
      count: "sensor.driveway_cars", navigation_path: "/front-live/blink", title: "Home",
    }, config || {});
    this._shown = this._shown || {}; this._want = this._want || {}; this._busy = this._busy || {};
    this._seq = this._seq || 0; this._out = this._out || {};
    // wishes belong to a light (entity), not a window: one a new config no longer shows is dropped
    for (const [id, w] of Object.entries(this._want)) {
      const k = Object.keys(ZONES).find(z => this._cfg[z] === id);
      if (k) w.k = k; else delete this._want[id];
    }
  }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 12, rows: "auto", min_columns: 6 }; }
  disconnectedCallback() {           // nothing outlives the card
    this._endPress(); this._unblock(); clearTimeout(this._pt); clearTimeout(this._tt); this._pt = this._tt = null;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
    const t = this.shadowRoot && this.shadowRoot.querySelector(".toast"); if (t) t.classList.remove("show");
  }
  connectedCallback() {
    if (!this._hass) return;
    this._paint();
    for (const id of Object.keys(this._want)) this._send(id);        // anything that waited while detached
    this._tick();                                                     // a car that was driving carries on (or lands)
  }

  _build() {
    this.attachShadow({ mode: "open" });
    const img = (f, x, y, w, h, cls = "") => `<image class="${cls}" href="${BASE}${f}?v=${VER}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
    const lay = DRAW.map(k => { const [x0, y0, x1, y1] = LAYERS[k], w = x1 - x0, h = y1 - y0;
      return `<g class="L" data-k="${k}"${k === "loft" ? ' filter="url(#tint)"' : ""}>${img(`day_${k}.webp`, x0, y0, w, h, "d")}${img(`night_${k}.webp`, x0, y0, w, h, "n")}</g>`; }).join("");
    const zones = Object.entries(ZONES).map(([k, z]) => `<rect class="z" data-k="${k}" tabindex="0" role="button" aria-label="${z.name} light (Enter: switch, Shift+Enter: controls)" x="${z.box[0]}" y="${z.box[1]}" width="${z.box[2]}" height="${z.box[3]}"/>`).join("");
    const [wx, wy, ww, wh] = WALLS;
    this.shadowRoot.innerHTML = `<style>
      ha-card { container-type: inline-size; overflow: hidden; position: relative; background: #141110; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
      .txt { position: absolute; left: 18px; top: 14px; pointer-events: none; }
      .sub { font-size: 12px; color: var(--secondary-text-color); }
      .big { font-size: 15px; font-weight: 600; color: var(--primary-text-color); margin-top: 2px; }
      svg { display: block; width: 100%; height: auto; }
      .bg, .L { transition: opacity .18s ease-out; }
      .L { opacity: 0; pointer-events: none; }
      .night .d, .day .n { display: none; }
      .bgn { opacity: 0; } .night .bgn { opacity: 1; }
      .night .cars { filter: brightness(.62) saturate(.85); }
      .drive { cursor: pointer; fill: transparent; }
      .z { fill: #fff; fill-opacity: 0; cursor: pointer; transition: fill-opacity .25s; touch-action: pan-y; }
      .z.flash { fill-opacity: .14; transition: none; }
      .chips { position: absolute; right: 8px; top: 8px; display: grid; grid-template-columns: repeat(8, auto); gap: 6px; padding: 6px 8px; border-radius: 16px;
        background: rgba(20,17,16,.72); backdrop-filter: blur(6px); transition: opacity .2s, transform .2s, visibility .2s; }
      .chips.off { opacity: 0; visibility: hidden; pointer-events: none; transform: translateY(-6px); }
      .chips button { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgba(255,255,255,.18); padding: 0; cursor: pointer; }
      @container (max-width: 600px) { .chips { grid-template-columns: repeat(4, auto); gap: 4px; padding: 5px; border-radius: 12px; }
        .chips button { width: 16px; height: 16px; border-width: 1.5px; } }
      @container (max-width: 299px) { .chips { top: auto; bottom: 6px; } }   /* too narrow beside the roof */
      @container (max-width: 179px) { .chips { display: none; } }   /* no room at all: hold the loft for colours */
      .z:focus-visible, .drive:focus-visible, .cam:focus-visible, .bell:focus-visible { outline: 2px solid #ffc978; outline-offset: 2px; }
      .chips button.on { border-color: #fff; }
      .toast { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); background: rgba(20,17,16,.85); color: #eee;
        font-size: 13px; padding: 7px 12px; border-radius: 12px; opacity: 0; transition: opacity .25s; pointer-events: none; white-space: nowrap; }
      .toast.show { opacity: 1; }
      .cam, .bell { cursor: pointer; }
      .bell .ring { fill: none; stroke: #ffc44d; stroke-width: 2.2; opacity: 0; }
      .bell.ringing .ring { animation: ping 1.1s ease-out infinite; transform-box: fill-box; transform-origin: center; }
      .cam .led { fill: #3da2ff; }
      .cam .ping { fill: none; stroke: #ff4d4d; stroke-width: 2; opacity: 0; }
      .cam.moving .led { fill: #ff4d4d; }
      .cam.moving .ping { animation: ping 1.4s ease-out infinite; transform-box: fill-box; transform-origin: center; }
      @keyframes ping { from { opacity: .9; transform: scale(.6); } to { opacity: 0; transform: scale(2.2); } }
    </style><ha-card><div class="txt"><div class="sub"></div><div class="big"></div></div>
      <div class="chips off">${CHIPS.map(([n, , c]) => `<button data-c="${n}" title="${n}" aria-label="Loft ${n}" disabled style="background:${c}"></button>`).join("")}</div>
      <div class="toast" role="status"></div>
      <svg viewBox="${VB.join(" ")}" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="carsh"><stop offset="0" stop-color="#000" stop-opacity=".38"/><stop offset=".55" stop-color="#000" stop-opacity=".24"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
          <filter id="tint" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/></filter></defs>
        <g class="world day">
          <g pointer-events="none">${img("day.webp", 0, 0, VW, 1071, "bg")}${img("night.webp", 0, 0, VW, 1071, "bg bgn")}${lay}
            <g class="cars"></g>
            ${img("day_walls.webp", wx, wy, ww, wh, "d")}${img("night_walls.webp", wx, wy, ww, wh, "n")}</g>
          <polygon class="drive" tabindex="0" role="button" aria-label="Front drive camera" points="${DRIVE.map(p => p.join(",")).join(" ")}"/>
          ${zones}
          <g class="cam" tabindex="0" transform="translate(${CAM[0]},${CAM[1]})" role="button" aria-label="Front camera">
            <circle class="ping" r="9"/><rect x="-25" y="-27" width="50" height="54" fill="transparent"/>
            <rect x="-6.5" y="-7.5" width="13" height="15" rx="3" fill="#000" opacity=".25" transform="translate(1.6,2)"/>
            <rect x="-6.5" y="-7.5" width="13" height="15" rx="3" fill="#2a2c30" stroke="#121315" stroke-width=".8"/>
            <circle cy="-1.2" r="3.4" fill="#0c0d0f" stroke="#5a5e66" stroke-width=".7"/>
            <circle cx="-1" cy="-2.2" r=".9" fill="#bfe2ff" opacity=".85"/>
            <circle class="led" cy="4.6" r=".95"/></g>
          <g class="bell" tabindex="0" transform="translate(${BELL[0]},${BELL[1]})" role="button" aria-label="Doorbell live view">
            <circle class="ring" r="8"/><circle r="26" fill="transparent"/></g></g></svg></ha-card>`;
    const R = this.shadowRoot;
    R.querySelector(".drive").addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: "camera.front_door_front_camera" }, bubbles: true, composed: true }));
    });
    R.querySelector(".cam").addEventListener("click", e => { e.stopPropagation();
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: "camera.front_door_front_camera" }, bubbles: true, composed: true })); });
    R.querySelector(".bell").addEventListener("click", e => { e.stopPropagation();
      const id = this._cfg.doorbell;
      if (!id || !this._hass || !this._hass.states[id]) return this._toast("The doorbell camera isn't in Home Assistant");
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true })); });
    for (const el of R.querySelectorAll(".drive, .cam, .bell"))
      el.addEventListener("keydown", e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault(); if (!e.repeat) el.dispatchEvent(new MouseEvent("click"));
      });
    for (const z of R.querySelectorAll(".z")) this._gesture(z, z.dataset.k);
    for (const b of R.querySelectorAll(".chips button")) b.addEventListener("click", e => { e.stopPropagation(); this._chip(b.dataset.c); });
  }
  // one press at a time: tap = switch the light, hold = its controls. The press is followed on the whole window
  // until it ends, so a drag off the window, a second finger anywhere or a release elsewhere cancels it.
  _gesture(el, k) {
    el.addEventListener("contextmenu", e => e.preventDefault());
    // a click with no pointer press behind it (detail 0: assistive tech, el.click()) is a tap; a pointer's own
    // click (detail >= 1) was already handled on pointerup
    el.addEventListener("click", e => { e.stopPropagation(); if (e.detail === 0) this._tap(k, el); });
    el.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault(); if (e.repeat) return;
      if (e.shiftKey) this._more(k); else this._tap(k, el);
    });
    el.addEventListener("pointerdown", e => {
      if (this._p || e.button || (e.pointerType === "touch" && !e.isPrimary)) return;   // only a first finger presses
      if (this._blk && Date.now() - this._blk.at < 10000) { this._blk.s.add(e.pointerId); return; }   // fingers still down
      this._unblock();
      const p = this._p = { k, el, id: e.pointerId, x: e.clientX, y: e.clientY, held: false };
      p.t = setTimeout(() => { if (this._p === p) { p.held = true; this._endPress(); if (this.isConnected) this._more(k); } }, HOLD);
      p.down = ev => { if (ev.pointerId !== p.id) { this._endPress(); this._block(p.id, ev.pointerId); } };
      p.move = ev => {                                         // too far, or off the window: no tap and no hold
        if (ev.pointerId !== p.id) return;
        if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > MOVE || this.shadowRoot.elementFromPoint(ev.clientX, ev.clientY) !== el)
          this._endPress();
      };
      p.up = ev => {
        if (ev.pointerId !== p.id) return;
        const hit = this.shadowRoot.elementFromPoint(ev.clientX, ev.clientY);   // where it was released (a touch
        const over = hit === el;                                                   // stays captured by its start)
        this._endPress();
        if (!p.held && over && this.isConnected) this._tap(k, el);
      };
      p.cancel = ev => { if (ev.pointerId === p.id) this._endPress(); };
      window.addEventListener("pointerdown", p.down, true); window.addEventListener("pointermove", p.move, true);
      window.addEventListener("pointerup", p.up, true); window.addEventListener("pointercancel", p.cancel, true);
    });
  }
  // after a second finger, no new press starts until every finger involved has lifted
  _block(...ids) {
    if (!this._blk) {
      const b = this._blk = { s: new Set(), at: 0 };
      b.off = ev => { b.s.delete(ev.pointerId); if (!b.s.size) this._unblock(); };
      window.addEventListener("pointerup", b.off, true); window.addEventListener("pointercancel", b.off, true);
    }
    this._blk.at = Date.now(); for (const i of ids) this._blk.s.add(i);
  }
  _unblock() {
    const b = this._blk; if (!b) return; this._blk = null;
    window.removeEventListener("pointerup", b.off, true); window.removeEventListener("pointercancel", b.off, true);
  }
  _endPress() {
    const p = this._p; if (!p) return;
    this._p = null; clearTimeout(p.t);
    window.removeEventListener("pointerdown", p.down, true); window.removeEventListener("pointermove", p.move, true);
    window.removeEventListener("pointerup", p.up, true); window.removeEventListener("pointercancel", p.cancel, true);
  }
  _toast(msg) {
    const t = this.shadowRoot.querySelector(".toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(this._tt); this._tt = setTimeout(() => { this._tt = null; t.classList.remove("show"); }, 1800);
  }
  // none: no light set up; missing: set up but HA doesn't have it; down: unavailable/unknown; ok
  _status(k) { return this._statusId(this._cfg[k]); }
  _statusId(id) {
    if (!id) return "none";
    const s = this._hass && this._hass.states[id];
    if (!s) return "missing";
    return s.state === "on" || s.state === "off" ? "ok" : "down";
  }
  _why(k, st) {
    const n = ZONES[k] ? ZONES[k].name : k;
    return st === "none" ? `${n} has no smart light yet` : st === "missing" ? `${n}'s light isn't in Home Assistant`
      : `${n}'s light is unavailable`;
  }
  _more(k) {
    const st = this._status(k);
    if (st !== "ok" && st !== "down") return this._toast(this._why(k, st));
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._cfg[k] }, bubbles: true, composed: true }));
  }
  _tap(k, el) {
    const st = this._status(k);
    if (st !== "ok") return this._toast(this._why(k, st));
    el.classList.add("flash"); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("flash")));
    this._ask(k, { on: !this._lit(k).on });
  }
  _chip(name) {
    const c = CHIPS.find(x => x[0] === name);
    if (!c || this._status("loft") !== "ok") return;
    this._ask("loft", { on: true, rgb: c[1] });
  }
  // the latest wish per light is shown at once. Requests go one at a time per entity, so an older one can't land
  // last; a wish (sent or waiting) lasts PENDING at most, and a call that never answers stops blocking after that.
  _ask(k, w) {
    const id = this._cfg[k];
    w.k = k; w.seq = ++this._seq; w.until = Date.now() + PENDING; w.sent = null;
    this._want[id] = w; this._paint(); this._send(id);
  }
  _send(id) {
    const w = this._want[id];
    if (!w || w.sent || !this._hass || !this.isConnected) return;
    if (Date.now() > w.until) { delete this._want[id]; this._paint(); return; }   // waited too long: dropped
    const b = this._busy[id], k = w.k;
    if (b && Date.now() - b.at < PENDING) return;                  // waits for the call in flight
    const st = this._statusId(id);
    if (st !== "ok") {                                              // gone unavailable meanwhile: drop it
      delete this._want[id]; this._paint(); this._toast(this._why(k, st)); return;
    }
    const light = id.split(".")[0] !== "switch";
    let data = { entity_id: id };
    if (w.on && w.rgb !== undefined && light) data = w.rgb ? { ...data, rgb_color: w.rgb } : { ...data, color_temp_kelvin: 2700 };
    w.sent = this._hass.states[id];               // HA replaces a state object when it changes: newer = fresh
    w.until = Date.now() + PENDING;
    const req = this._busy[id] = { at: Date.now() };
    const done = ok => {
      if (this._busy[id] === req) delete this._busy[id];           // only the call that still owns the slot frees it
      if (!this.isConnected) return;
      if (!ok && this._want[id] === w) { delete this._want[id]; this._toast(`Couldn't reach ${ZONES[k].name}`); }
      this._send(id);                                               // a newer wish for this light waited
      this._paint();
    };
    this._hass.callService(light ? "light" : "switch", w.on ? "turn_on" : "turn_off", data).then(() => done(true), () => done(false));
  }
  // HA's view of a light: on/off only when it says so; warm = a reported colour temperature at or below WARM_K
  _real(k) {
    const s = this._status(k) === "ok" ? this._hass.states[this._cfg[k]] : null;
    if (!s) return { on: false, known: false, bri: 255, rgb: null, warm: false };
    const a = s.attributes || {}, on = s.state === "on";
    const warm = on && a.color_mode === "color_temp" && Number.isFinite(a.color_temp_kelvin) && a.color_temp_kelvin <= WARM_K;
    const rgb = on && !warm && RGB_MODES.includes(a.color_mode) && okRgb(a.rgb_color) ? a.rgb_color : null;
    return { on, known: true, bri: typeof a.brightness === "number" ? a.brightness : 255, rgb, warm };
  }
  // what the picture shows: a wish until a fresh report from HA confirms it (or it times out)
  _lit(k) {
    const r = this._real(k), id = this._cfg[k], w = id && this._want[id];
    if (!w) return r;
    const s = this._hass && this._hass.states[id];
    const fresh = w.sent && s && s !== w.sent && !this._busy[id];
    const colourOk = !w.on || w.rgb === undefined || (w.rgb ? !!r.rgb && near(r.rgb, w.rgb) : r.warm);
    if ((fresh && r.known && r.on === w.on && colourOk) || Date.now() > w.until) { delete this._want[id]; return r; }
    return { on: w.on, known: true, bri: w.on && !r.on ? 255 : r.bri, rgb: w.rgb === undefined ? r.rgb : w.rgb,
             warm: w.rgb === null ? true : w.rgb === undefined ? r.warm : false };
  }
  _set(key, v, fn) { if (this._out[key] !== v) { this._out[key] = v; fn(v); } }   // touch the DOM only on change
  _paint() {
    if (!this.shadowRoot || !this._hass) return;
    const R = this.shadowRoot; const lit = new Set();
    for (const k of DRAW) {
      let op = 0;
      if (k === "door") { const d = this._cfg.door && this._hass.states[this._cfg.door]; op = d && d.state === "on" ? 1 : 0; }
      else { const l = this._lit(k); if (l.on) { lit.add(this._cfg[k]); op = +(.55 + .45 * Math.min(1, l.bri / 255)).toFixed(3); } }
      this._set(`L.${k}`, op, v => { R.querySelector(`.L[data-k="${k}"]`).style.opacity = v; });
    }
    const loft = this._lit("loft");
    let mx = "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0";
    if (loft.rgb && okRgb(loft.rgb)) {                    // map the painted glow's brightness onto the colour
      const row = v => [.3, .59, .11].map(c => (v / 255 * 1.35 * c).toFixed(4)).join(" ") + " 0 0";
      mx = `${loft.rgb.map(row).join("  ")}  0 0 0 1 0`;
    }
    this._set("tint", mx, v => R.querySelector("#tint feColorMatrix").setAttribute("values", v));
    const show = this._status("loft") === "ok" && loft.on;
    const cur = loft.warm ? "warm" : !loft.rgb ? "" : (CHIPS.filter(c => c[1]).reduce((b, c) => (!b || dist(c[1], loft.rgb) < dist(b[1], loft.rgb) ? c : b), null) || [""])[0];
    this._set("chips", `${show}|${cur}`, () => {
      const chips = R.querySelector(".chips"); chips.classList.toggle("off", !show);
      for (const b of chips.querySelectorAll("button")) { b.disabled = !show; b.classList.toggle("on", b.dataset.c === cur); }
    });
    const mo = this._cfg.camera_motion && this._hass.states[this._cfg.camera_motion];
    this._set("cam", !!mo && mo.state === "on", v => R.querySelector(".cam").classList.toggle("moving", v));
    const rg = this._cfg.doorbell_ring && this._hass.states[this._cfg.doorbell_ring];
    this._set("bell", !!rg && rg.state === "on", v => R.querySelector(".bell").classList.toggle("ringing", v));
    const cnt = this._hass.states[this._cfg.count];
    const cars = cnt ? (cnt.attributes && cnt.attributes.label) || (/^\d+$/.test(cnt.state) ? `${cnt.state} car${cnt.state === "1" ? "" : "s"}` : "") : "";
    this._set("sub", [this._cfg.title, cars].filter(Boolean).join(" · "), v => { R.querySelector(".sub").textContent = v; });
    const n = lit.size;                                   // lights, not windows (two windows can share one)
    this._set("big", n ? `${n} light${n > 1 ? "s" : ""} on` : "All lights off", v => { R.querySelector(".big").textContent = v; });
    // one timer, for the earliest wish that may time out
    // and for a call stuck past PENDING that a newer wish is waiting behind (it is sent then)
    const ends = Object.entries(this._want).map(([id, w]) => !w.sent && this._busy[id] ? Math.min(w.until, this._busy[id].at + PENDING + 1) : w.until);
    clearTimeout(this._pt); this._pt = null;
    if (ends.length && this.isConnected) this._pt = setTimeout(() => {
      this._pt = null; for (const id of Object.keys(this._want)) this._send(id); this._paint(); }, Math.max(50, Math.min(...ends) - Date.now() + 20));
  }
  set hass(hass) {
    if (!this.shadowRoot) this._build();
    this._hass = hass;
    const sun = hass.states["sun.sun"], night = !!sun && sun.state === "below_horizon";
    this._set("night", night, v => { const w = this.shadowRoot.querySelector(".world"); w.classList.toggle("night", v); w.classList.toggle("day", !v); });
    this._paint();
    const first = !this._init; this._init = true;
    // which car each spot shows: the car of its colour. A family car is drawn once: if two spots report the same
    // one, the spot that changed last has it and the other shows a visitor (generic) until the sensors settle.
    // A true colour beats "black" (only a dusk guess at the BMW), then the newer change wins.
    const want = {}, when = {}, sure = {};
    for (const slot of ORDER) {
      const s = hass.states[this._cfg[slot]];
      want[slot] = (s && CAR_OF[s.state]) || "empty";
      when[slot] = s && s.last_changed ? Date.parse(s.last_changed) || 0 : 0;
      sure[slot] = s && s.state === "black" ? 0 : 1;
    }
    for (const car of ["grey", "blue", "white"]) {
      const has = ORDER.filter(sl => want[sl] === car);
      if (has.length < 2) continue;
      const keep = has.reduce((a, b) => (sure[b] > sure[a] || (sure[b] === sure[a] && when[b] > when[a]) ? b : a));
      for (const sl of has) if (sl !== keep) want[sl] = "generic";
    }
    for (const slot of ORDER) {
      const v = want[slot];
      if (this._shown[slot] === v) continue;
      this._shown[slot] = v;
      // drive only for a change seen as it happens; a stale one (page reload, reconnect) is placed at once
      const fresh = !when[slot] || Date.now() - when[slot] < FRESH_MS;
      this._swap(slot, v, !first && fresh);
    }
  }
  // A spot changed: its car (if any) reverses out, and a new one drives in (after the old one has mostly gone).
  // Progress t: 0 parked, 1 standing in the gate, GONE faded out past it. A car turning round mid-way starts from
  // where it is.
  _swap(slot, car, animate) {
    animate = animate && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    this._cars = this._cars || [];
    // the same car seen again while it is still pulling out (a flicker of the detection): it turns back in
    const back = animate && this._cars.find(c => c.slot === slot && c.to === GONE && c.car === car && c.t < 1);
    if (back) { this._drive(back, 0); return; }
    let delay = 0;
    // placed at once: the spot is set as it is now, so anything still pulling out of it goes too
    if (!animate) for (const c of this._cars.filter(c => c.slot === slot && c.to === GONE)) this._drop(c);
    for (const c of this._cars.filter(c => c.slot === slot && c.to !== GONE)) {
      if (!animate) { this._drop(c); continue; }
      delay = Math.max(delay, this._drive(c, GONE) * .75);
    }
    if (car !== "empty") {
      const sl = SLOTS[slot], nose = sl.nose;
      const [pf, pw, ph, ax, ay] = CARS[car][String(nose)], [rf, rw, rh] = CARS[car].rear;
      // where this spot's own car has its axle midpoint, relative to the spot's bottom-centre point
      const [, ow, oh, ox, oy] = CARS[sl.car][String(nose)];
      const dx = ox - ow / 2 - ax, dy = oy - oh - ay;               // parked picture's top-left from the lane point
      const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.setAttribute("class", "car");
      const W = pw * .85;                                          // soft shadow while it drives
      el.innerHTML = `<ellipse class="sh" rx="${f1(W * .58)}" ry="${f1(W * .2)}" fill="url(#carsh)" opacity="0"/>`
        + `<image class="pk" href="${BASE}${pf}.webp?v=${VER}" width="${pw}" height="${ph}"/>`
        + `<image class="rr" href="${BASE}${rf}.webp?v=${VER}" width="${rw}" height="${rh}" opacity="0"/>`;
      const c = { slot, car, el, nose, W, pw, ph, rw, rh, dx, dy, t: animate ? GONE : 0, to: 0 };
      this.shadowRoot.querySelector(".cars").appendChild(el);
      this._cars.push(c);
      this._place(c);
      if (animate) this._drive(c, 0, delay);
    }
    this._order();
  }
  _drop(c) { c.el.remove(); this._cars = this._cars.filter(x => x !== c); }
  // start moving car c to progress `to`; returns how long it takes (ms). Arriving slows into the spot; leaving
  // pulls away gently: exactly the arrival played backwards.
  _drive(c, to, delay = 0) {
    c.from = c.t; c.to = to; c.start = performance.now() + delay;
    c.dur = Math.max(400, DRIVE_MS * Math.abs(to - c.from) / GONE);
    this._tick();
    return c.dur;
  }
  _tick() {
    if (this._raf || !this.isConnected) return;
    this._raf = requestAnimationFrame(now => {
      this._raf = null;
      let more = false;
      for (const c of [...(this._cars || [])]) {
        if (c.start === undefined) continue;
        const u = Math.min(1, Math.max(0, (now - c.start) / c.dur));
        const e = c.to < c.from ? 1 - (1 - u) * (1 - u) : u * u;   // in: ease out; out: ease in
        c.t = c.from + (c.to - c.from) * e;
        if (u >= 1) { c.start = undefined; if (c.to >= GONE) { this._drop(c); continue; } } else more = true;
        this._place(c);
      }
      this._order();
      if (more) this._tick();
    });
  }
  // draw car c at its progress: position on the lane, the two pictures cross-faded by the way it faces, its shadow
  _place(c) {
    const sl = SLOTS[c.slot], t = c.t;
    let x, y, fade = 1;
    if (t <= 1) {
      const s = Math.max(0, t), a = (1 - s) ** 2, b = 2 * (1 - s) * s, d = s * s;
      x = a * sl.at[0] + b * sl.ctrl[0] + d * GATE[0]; y = a * sl.at[1] + b * sl.ctrl[1] + d * GATE[1];
    } else {                                                       // past the gate: on out of the picture, fading
      const u = (t - 1) / (GONE - 1);
      x = GATE[0] + EXIT[0] * u; y = GATE[1] + EXIT[1] * u; fade = 1 - smooth(u);
    }
    c.y = y;
    const p = Math.min(1, Math.max(0, t));
    const ang = p >= .5 ? -90 : p <= .1 ? c.nose : c.nose + (p - .1) / .4 * (-90 - c.nose);
    // the picture at the lower angle (A) leans clockwise as the angle grows, the other (B) comes upright
    const pk = { el: c.el.querySelector(".pk"), a: c.nose, w: c.pw, h: c.ph, dx: c.dx, dy: c.dy },
      rr = { el: c.el.querySelector(".rr"), a: -90, w: c.rw, h: c.rh, dx: -c.rw / 2, dy: -c.rh };
    const [A, B] = pk.a < rr.a ? [pk, rr] : [rr, pk];
    const s = smooth(((ang - A.a) / (B.a - A.a) - .2) / .6);
    for (const [v, op, rot] of [[A, 1 - s, TILT * s], [B, s, -TILT * (1 - s)]]) {
      v.el.setAttribute("x", f1(x + v.dx)); v.el.setAttribute("y", f1(y + v.dy));
      v.el.setAttribute("opacity", (op * fade).toFixed(3));
      v.el.setAttribute("transform", Math.abs(rot) > .05 ? `rotate(${rot.toFixed(2)} ${f1(x)} ${f1(y + v.dy + v.h / 2)})` : "");
    }
    const sh = c.el.querySelector(".sh");
    sh.setAttribute("cx", f1(x)); sh.setAttribute("cy", f1(y - c.W * .054));
    sh.setAttribute("opacity", (fade * smooth(t / .15)).toFixed(3));
  }
  _order() {                                                       // nearer the viewer (lower down) drawn later
    const g = this.shadowRoot.querySelector(".cars"), want = [...(this._cars || [])].sort((a, b) => a.y - b.y).map(c => c.el);
    if (want.some((el, i) => g.children[i] !== el)) for (const el of want) g.appendChild(el);
  }
}
const dist = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
if (!customElements.get("hearth-house-card")) customElements.define("hearth-house-card", HearthHouseCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "hearth-house-card", name: "Hearth house", description: "Tap the painted house to switch its lights (v" + VER + ")" });
