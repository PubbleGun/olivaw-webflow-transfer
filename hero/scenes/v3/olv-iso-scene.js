/*! <olv-iso-scene> v3 — a rendered isometric building in layers, with robots that drive its routes, and a roof
    that lifts off. Plays the scene files of v2 (schema 2) and of v1 (schema 1): this folder holds the element only,
    the scene files and pictures stay in ../v2/.
    New in v3 (15 Nov 2026): a page can drive the roof and the camera itself, one value per frame, so everything on
    it runs on one timeline: el.roofProgress = 0…1 (0 on, 1 off) and el.view = [x, y, w, h] (canvas pixels, shown at
    once); el.frameOf('close' | 'whole' | name) gives the frames of the scene file. For moves the element makes
    itself, the attributes roof-time and glide-time (seconds, 0.9 by default) and glide-ease (out, inout, in) set
    how long they take and how they run.
    Olivaw Hero Lab. No dependencies. Notes: NOTES.md in this folder. Everything the scene shows is simulated. */
(function (root) {
  'use strict';

  // ===================================================================================================================
  // 1. The scheduler. No DOM in this part: it also runs alone in Node for the long checks.
  //    World in metres: x runs to the lower right of the picture, y to the upper right, z up.
  // ===================================================================================================================

  const VIEWS = ['fr', 'br', 'bl', 'fl'];      // +x, +y, -x, -y: the order a robot turns through
  const CREEP = 0.06;                          // m/s for the last millimetres before a stop
  const EPS = 1e-6;
  const PATIENCE = 5;                          // s a robot waits for a natural gap before it asks traffic to stop
  const COURTESY = 6;                          // m of free loop before the junction that count as a natural gap
  const LEAVE = 8;                             // m: an occupant on its way out and this close to its junction is waited for
  const GIVE_UP = 12;                          // s a robot stands at a junction for a busy route before it drives on
  const ASK = [24, 4];                         // s a robot that waits to get out asks the loop to stop for it, and s it then lets traffic flow (schema 2)
  const BASE_HALF = 0.46 * 1.25;               // m: half the length of the largest robot the rooms were laid out for

  function mulberry(seed) {
    let a = (seed | 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const viewOf = (dx, dy) => (Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3));
  const mod = (v, m) => ((v % m) + m) % m;

  function makePath(pts, name) {
    const P = pts.map((p) => [p[0], p[1], p.length > 2 ? p[2] : 0]);
    const seg = [], cum = [0];
    for (let i = 0; i < P.length - 1; i++) {
      const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], len = Math.hypot(dx, dy);
      seg.push({ len, ux: dx / len, uy: dy / len, fwd: viewOf(dx, dy), back: viewOf(-dx, -dy) });
      cum.push(cum[i] + len);
    }
    return { P, seg, cum, len: cum[cum.length - 1], name: name || '' };
  }

  // the piece of a path that holds distance d; at a corner: the piece ahead in the direction of travel
  function segAt(path, d, dir) {
    const n = path.seg.length;
    if (dir >= 0) {
      for (let i = n - 1; i > 0; i--) if (d >= path.cum[i] - EPS) return i;
      return 0;
    }
    for (let i = 0; i < n - 1; i++) if (d <= path.cum[i + 1] + EPS) return i;
    return n - 1;
  }

  function pointAt(path, d, out) {
    const i = segAt(path, d, 1), g = path.seg[i], a = path.P[i], t = Math.max(0, Math.min(g.len, d - path.cum[i]));
    out.x = a[0] + g.ux * t; out.y = a[1] + g.uy * t; out.z = a[2];
  }

  class Sim {
    constructor(scene, opts) {
      opts = opts || {};
      this.scene = scene;
      this.T = scene.timing;
      this.v2 = scene.schema >= 2;             // the second set: larger robots on shorter loops; traffic lets a waiting robot out
      this.rate = this.T.rate || 30;           // steps per second
      this.dt = 1 / this.rate;
      this.scale = +opts.robotScale > 0 ? +opts.robotScale : this.T.robot_scale;
      const seed = opts.seed;
      this.seed = seed !== undefined && seed !== null && seed !== '' && isFinite(+seed) ? (+seed | 0) : 1;
      this.emit = null;                        // function (robot): called when a robot's state changes
      this.restarts = 0;
      this.build();
      this.reset();
    }

    build() {
      const sc = this.scene, T = this.T, k = this.scale;
      this.gap = T.gap * k;                    // room between two robots on one line, middle to middle
      this.clear = T.clear * k;                // a robot this close to a junction, on a spur, still blocks the loop
      this.baseHalf = T.base_half > 0 ? T.base_half : BASE_HALF;
      this.loop = makePath(sc.loop.concat([sc.loop[0]]), 'loop');
      this.L = this.loop.len;
      this.spurs = {};
      this.spurList = [];
      this.groups = {};                        // spurs that share their first piece share one lock
      this.groupList = [];
      for (const name of Object.keys(sc.spurs)) {
        const d = sc.spurs[name], path = makePath(d.path, name), last = path.seg.length - 1;
        const X = { name, kind: d.kind, def: d, path, at: d.at, out: d.kind === 'cross' ? d.to : d.at,
          occ: null, claim: false, ask: false, next: null, nextT: 0, usable: !(d.max_scale && k > d.max_scale + 1e-9) };
        if (d.group && !this.groups[d.group]) this.groupList.push(this.groups[d.group] = { name: d.group, busy: null });
        X.group = d.group ? this.groups[d.group] : null;
        X.trunk = d.trunk || 0;                // metres of its way that other spurs of the group use too
        X.stop = d.stop !== undefined ? d.stop : path.len;                  // where a visitor stands
        X.plane = d.out !== undefined ? d.out : Infinity;                   // from here on the robot is outside the building
        X.inSeg = this.segEnding(X.at);        // a robot that arrives is on this piece of the loop
        X.outSeg = this.segStarting(X.out);    // a robot that comes back goes on along this one
        X.turnIn = this.loop.seg[X.inSeg].fwd !== path.seg[0].fwd;
        X.turnOut = this.loop.seg[X.outSeg].fwd !== (d.kind === 'cross' ? path.seg[last].fwd : path.seg[0].back);
        this.spurs[name] = X;
        this.spurList.push(X);
      }
      this.stops = {};                         // places on the loop where a robot halts for a while
      for (const name of Object.keys(sc.stops || {})) {
        this.stops[name] = { name, kind: 'stop', def: sc.stops[name], at: sc.stops[name].at, usable: true, next: null, nextT: 0 };
      }
      this.lift = null;
      if (sc.lift && this.spurs[sc.lift.spur]) {
        const l = sc.lift;
        this.lift = { def: l, spur: this.spurs[l.spur], z0: l.levels[0], z1: l.levels.length > 1 ? l.levels[1] : null,
          top: l.top || 0, rise: l.rise || 0, up: l.path_up ? makePath(l.path_up, l.upper) : null };
      }
    }

    segEnding(s) {                             // piece i with cum[i] < s <= cum[i + 1]; the start of the loop is also its end
      const c = this.loop.cum, n = this.loop.seg.length;
      if (s <= EPS) return n - 1;
      for (let i = 0; i < n; i++) if (s <= c[i + 1] + EPS) return i;
      return n - 1;
    }

    segStarting(s) {                           // piece i with cum[i] <= s < cum[i + 1]
      const c = this.loop.cum;
      s = mod(s, this.L);
      for (let i = this.loop.seg.length - 1; i >= 0; i--) if (s >= c[i] - EPS) return i;
      return 0;
    }

    rnd(range) { return range[0] + (range[1] - range[0]) * this.rand(); }
    arc(r) { return this.loop.cum[r.k] + r.u; }
    ahead(r, s) {                              // metres of loop from robot r forward to the arc position s
      let d = s - this.arc(r);
      while (d < -EPS) d += this.L;
      return d;
    }
    brakeDist(v) { return v * v / (2 * this.T.brake); }
    // a robot larger than the ones the rooms were laid out for stops this far before the end of a spur
    short(r) { return Math.max(0, r.half * this.scale - this.baseHalf); }
    busy(X) { return X.occ || (X.group && X.group.busy) || null; }           // who keeps a robot from taking this spur
    take(r, X) { X.occ = r; r.enter = X; if (X.group) { X.group.busy = r; r.lockIn = true; } }
    unlock(r, X) { if (X && X.group && X.group.busy === r) X.group.busy = null; r.lockIn = false; }
    stay(r, X) { return this.rnd((r.dwell && r.dwell[X.name]) || X.def.dwell); }
    holdOf(len) { return Math.min(Math.max(this.gap, this.clear), len); }

    reset() {
      this.rand = mulberry(this.seed);
      this.jam = false;
      for (const X of this.spurList) { X.occ = null; X.claim = false; X.ask = false; X.next = null; X.nextT = 0; }
      for (const G of this.groupList) G.busy = null;
      const z0 = this.lift ? this.lift.z0 : 0;
      this.cab = { z: z0, pz: z0, v: 0, dir: 0, target: z0, user: null, idleT: 0, o: 1, po: 1 };
      this.robots = [];
      for (const def of this.scene.robots) this.robots.push(this.spawn(def));
      for (const r of this.robots) { this.place(r); r.sh = r.psh = r.inCab ? 0 : 1; r.px = r.x; r.py = r.y; r.pz = r.z; r.po = r.o; }
      this.cab.pz = this.cab.z; this.cab.po = this.cab.o;
      const emit = this.emit, steps = Math.round(this.T.preroll / this.dt);
      this.emit = null;
      this.n = -steps;
      this.t = this.n / this.rate;
      for (let i = 0; i < steps; i++) this.step();          // robots are under way when the scene begins
      this.emit = emit;
    }

    spawn(def) {
      const size = this.scene.sprites.types[def.type].size_m;
      const r = { id: def.id, type: def.type, colour: def.colour, plan: def.plan || [], pi: 0,
        half: Math.max(size[0], size[1]) / 2,
        on: 'loop', k: 0, u: 0, spur: null, path: null, d: 0, v: 0, inCab: false,
        x: 0, y: 0, z: 0, o: 1, sh: 1, px: 0, py: 0, pz: 0, po: 1, psh: 1, view: 0, want: 0, turnT: 0,
        target: null, passes: 0, armed: false, enter: null, holdFor: null, holdT: 0, missed: 0,
        job: null, pc: 0, opT: 0, state: 'driving', route: 'loop', waitT: 0, still: 0,
        outside: false, dwell: def.dwell || null, halt: null, pause: 0, lockIn: false, yields: new Set() };
      let X = def.home === 'loop' ? null : this.spurs[def.home], at = def.at;
      if (X && !X.usable) { at = this.freeSlot(X.at); X = null; }   // this robot size does not pass that door: it starts on the loop
      if (!X) {
        const s = mod(at, this.L);
        r.k = this.segStarting(s);
        r.u = s - this.loop.cum[r.k];
        r.view = r.want = this.loop.seg[r.k].fwd;
        this.nextTarget(r);
        return r;
      }
      // it starts at the far end of its home route, in the middle of that visit
      const p = X.path, out = p.seg[segAt(p, X.stop, -1)].back, i = r.plan.indexOf(X.name);
      r.pi = r.plan.length ? (i + 1) % r.plan.length : 0;
      r.job = this.jobFor(r, X, true);
      r.pc = r.job.start;
      r.job[r.pc].t = def.wait || 0;
      r.route = X.name; r.path = p; r.d = p.len; r.view = r.want = out;
      if (X.kind === 'door' && X.def.away) {   // outside and out of sight; the door stays free until it comes
        r.on = 'off'; r.o = 0; r.state = 'away';
      } else if (X.kind === 'lift' && this.lift.rise) {     // on the level above, out of sight; the lift stays free
        r.on = 'off'; r.o = 0; r.state = 'away';
      } else if (X.kind === 'lift' && this.lift.up) {       // on the upper level
        const up = this.lift.up;
        X.occ = r; r.spur = X; r.on = 'up'; r.path = up; r.d = up.len - this.short(r); r.route = up.name;
        r.view = r.want = up.seg[up.seg.length - 1].back; r.state = X.def.state;
      } else if (X.kind === 'lift') {          // away with the cab, above the picture
        X.occ = r; r.spur = X; r.on = 'spur'; r.inCab = true; r.o = 0; r.state = 'away';
        this.cab.z = this.cab.target = this.lift.z0 + this.lift.top; this.cab.o = 0; this.cab.user = r;
      } else {                                 // at the stop of the route (outside the door, in sight, if it is an entrance)
        X.occ = r; r.spur = X; r.on = 'spur'; r.d = X.stop - this.short(r); r.state = X.def.state;
        if (X.group && (X.kind === 'door' || r.d < X.trunk + this.clear)) X.group.busy = r;   // it keeps the piece the group shares
      }
      return r;
    }

    // a place on the loop at or after arc s with room to every robot that starts on the loop
    freeSlot(s) {
      const need = this.gap * 1.6, near = (a, b) => Math.min(mod(a - b, this.L), mod(b - a, this.L)) < need;
      for (let i = 0; i < 400; i++) {
        const c = mod(s + i * 0.5, this.L);
        if (!this.robots.some((q) => q.on === 'loop' && near(this.arc(q), c))
          && !this.scene.robots.some((d) => d.home === 'loop' && near(d.at, c))) return c;
      }
      return s;
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Plans: what a robot does next
    // ---------------------------------------------------------------------------------------------------------------

    // The next route of the plan. After a route that was busy (skipped) the robot takes no free lap: it has just had one.
    nextTarget(r, skipped) {
      r.target = null; r.armed = false;
      for (let i = 0; i < r.plan.length; i++) {
        const item = r.plan[r.pi];
        r.pi = (r.pi + 1) % r.plan.length;
        if (item === 'loop') { if (!skipped) r.passes++; continue; }
        const X = this.spurs[item] || this.stops[item];
        if (X && X.usable) { r.target = X; return; }
      }
      r.passes = 0;                            // nothing to visit: it circulates
    }

    // The visit of a route as a list of small steps. job.start is the step a robot begins with when the scene starts
    // with that robot already at the far end (home = true).
    jobFor(r, X, home) {
      const p = X.path, last = p.seg.length - 1;
      const drive = (path, to, carry) => ({ op: 'drive', path, to, carry: !!carry });
      const state = (s) => ({ op: 'state', s });
      let j;
      if (X.kind === 'cross') {                // a shortcut: in at one end, back on the loop at the other
        j = [{ op: 'exit', path: p, hold: p.len - this.holdOf(p.len), to: p.len, spur: X, s: 'driving' }, { op: 'merge', spur: X }];
        j.start = 0;
      } else if (X.kind === 'door' && !X.def.away) {        // out through the door, a stay outside in sight, back in
        const end = X.stop - this.short(r);
        j = [state('leaving'), drive(p, end), { op: 'face', view: p.seg[segAt(p, end, -1)].back }, state(X.def.state),
          { op: 'wait', t: this.stay(r, X) },
          { op: 'lock', spur: X }, state('entering'),
          { op: 'exit', path: p, hold: this.holdOf(end), to: 0, spur: X, s: 'entering' }, { op: 'merge', spur: X }];
        j.start = 4;
      } else if (X.kind === 'door') {          // out through this door, out of sight for a while, back in through door B
        const B = home ? X : this.spurs[X.def.back] || X, b = B.path;
        j = [state('leaving'), drive(p, p.len), { op: 'fade', to: 0 }, state('away'), { op: 'release', spur: X },
          { op: 'wait', t: this.rnd(X.def.away) },
          { op: 'reserve', spur: B }, { op: 'place', path: b, d: b.len, view: b.seg[b.seg.length - 1].back },
          state('entering'), { op: 'fade', to: 1 },
          { op: 'exit', path: b, hold: this.holdOf(b.len), to: 0, spur: B, s: 'entering' }, { op: 'merge', spur: B }];
        j.start = 5;
      } else if (X.kind === 'lift') {
        const L = this.lift, half = r.half * this.scale;
        const door0 = L.def.call_at !== undefined ? L.def.call_at             // where it stands in front of the door
          : Math.max(0.2, p.len - (L.def.door[0] + 0.2 + half));
        const head = [drive(p, door0), state('lift-call'), { op: 'call', level: 0 }, state('driving'), drive(p, p.len), state('riding')];
        const tail = [state('driving'), { op: 'exit', path: p, hold: p.len, to: 0, spur: X, s: 'driving' },
          { op: 'cabFree' }, { op: 'merge', spur: X }];
        if (L.rise) {                          // the level above is in the roof layer: up, out of sight for a while, back down
          const top = L.z0 + L.rise;
          j = head.concat([{ op: 'rideTo', z: top }, { op: 'fade', to: 0 }, state('away'), { op: 'cabFree' }, { op: 'release', spur: X },
            { op: 'wait', t: this.rnd(L.def.away) },
            { op: 'reserve', spur: X }, { op: 'summon', z: top },
            { op: 'place', path: p, d: p.len, view: p.seg[last].back, cab: true }, state('riding'), { op: 'fade', to: 1 },
            { op: 'rideTo', z: L.z0, leave: true }, state('driving'), drive(p, door0), { op: 'cabFree' },
            { op: 'exit', path: p, hold: Math.min(this.holdOf(p.len), door0), to: 0, spur: X, s: 'driving' }, { op: 'merge', spur: X }]);
          j.start = head.length + 5;
        } else if (L.up) {                     // up, along the upper route, a stay at its end, and back down
          const up = L.up, door1 = Math.min(up.len, L.def.door[1] + 0.2 + half), end = up.len - this.short(r);
          j = head.concat([{ op: 'ride', level: 1 }, state('driving'), drive(up, door1, true), { op: 'cabFree' }, drive(up, end),
            { op: 'face', view: up.seg[up.seg.length - 1].back }, state(X.def.state),
            { op: 'wait', t: this.rnd(X.def.dwell) },
            state('driving'), drive(up, door1), state('lift-call'), { op: 'call', level: 1 }, state('driving'),
            drive(up, 0), state('riding'), { op: 'ride', level: 0 }], tail);
          j.start = head.length + 7;
        } else {                               // the other levels are above the picture: the cab leaves and comes back
          j = head.concat([{ op: 'rideAway' }, state('away'), { op: 'face', view: p.seg[last].back },
            { op: 'wait', t: this.rnd(L.def.away) },
            state('riding'), { op: 'rideBack' }], tail);
          j.start = head.length + 3;
        }
      } else {                                 // drive in, turn, stay, drive back
        const end = X.stop - this.short(r);
        j = [drive(p, end), { op: 'face', view: p.seg[segAt(p, end, -1)].back }, state(X.def.state),
          { op: 'wait', t: this.stay(r, X) }];
        j.start = 3;
        if (X.group) j.push({ op: 'lock', spur: X });       // the piece it shares with other spurs has to be free
        j.push(state('driving'), { op: 'exit', path: p, hold: this.holdOf(end), to: 0, spur: X, s: 'driving' }, { op: 'merge', spur: X });
      }
      return j;
    }

    setState(r, s) {
      if (r.state === s) return;
      r.state = s;
      if (this.emit) this.emit(r);
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Motion
    // ---------------------------------------------------------------------------------------------------------------

    // turn on the spot towards a view, a quarter at a time; true while the robot is still turning
    turn(r, want, dt) {
      if (r.view !== want) {
        if (r.want !== want) { r.want = want; r.turnT = this.T.turn * 0.5; }
        r.turnT -= dt;
        if (r.turnT <= 0) {
          r.view = (r.view + ((want - r.view + 4) % 4 === 1 ? 1 : 3)) % 4;     // a half turn goes clockwise
          r.turnT = this.T.turn * (r.view === want ? 0.5 : 1);
        }
        return true;
      }
      r.want = want;
      if (r.turnT > 0) { r.turnT -= dt; return r.turnT > 0; }
      return false;
    }

    // drive along a path to distance `to`; stop and turn where the view changes; true when it is there
    advance(r, path, to, carry, dt) {
      const T = this.T, dir = to > r.d + EPS ? 1 : to < r.d - EPS ? -1 : 0;
      if (!dir) { if (!carry) r.v = 0; return true; }
      const i = segAt(path, r.d, dir);
      if (this.turn(r, dir > 0 ? path.seg[i].fwd : path.seg[i].back, dt)) { r.v = 0; return false; }
      let stop = to, hard = !carry;
      if (dir > 0) {
        for (let j = i + 1; j < path.seg.length && path.cum[j] < to - EPS; j++) {
          if (path.seg[j].fwd !== path.seg[j - 1].fwd) { stop = path.cum[j]; hard = true; break; }
        }
      } else {
        for (let j = i; j > 0 && path.cum[j] > to + EPS; j--) {
          if (path.seg[j - 1].back !== path.seg[j].back) { stop = path.cum[j]; hard = true; break; }
        }
      }
      const free = Math.abs(stop - r.d);
      r.v = Math.min(r.v + T.accel * dt, T.speed, hard ? Math.max(Math.sqrt(2 * T.brake * free), CREEP) : T.speed);
      const move = Math.min(r.v * dt, free);
      r.d += dir * move;
      if (move >= free - 1e-9) { r.d = stop; if (hard) r.v = 0; return stop === to; }
      return false;
    }

    // where the occupant of a spur blocks the loop: an arc position, or -1
    blocks(X) {
      const o = X.occ;
      if (!o || o.on !== 'spur' || o.spur !== X) return -1;
      if (X.kind === 'cross') return o.d < this.clear ? X.at : X.claim ? X.out : -1;
      return o.d < this.clear || X.claim ? X.at : -1;
    }

    // is the occupant of X on its way out, and near its junction?
    leaving(X) {
      const o = this.busy(X), op = o && o.on === 'spur' && o.job ? o.job[o.pc] : null;
      return !!op && op.op === 'exit' && (o.spur.kind === 'cross' ? o.spur.path.len - o.d : o.d) <= LEAVE;
    }

    // The route is busy: on to the next one of the plan. A robot that had to pass the same route twice is promised
    // the next turn, so nobody goes without.
    pass(r, X) {
      this.nextTarget(r, true);
      if (r.target !== X) r.missed = 0;
      else if (++r.missed >= 2 && !X.next) { X.next = r; X.nextT = this.t + 150; }
    }

    // may the occupant of X drive up to its junction and go on along the loop?
    claim(X, waited) {
      const s = X.out, gap = this.gap, L = this.L;
      const room = gap + (X.turnOut ? 0 : 0.8);             // a robot that goes on without a stop needs room to brake
      for (const q of this.robots) {
        if (q.on !== 'loop') continue;
        const up = mod(s - this.arc(q), L);    // q is this far before the junction,
        const down = mod(this.arc(q) - s, L);  // or this far behind it
        if (down < room - 1e-6 || up < gap - 1e-6) return false;
        if (q.v > 0.05) {
          if (up < gap + this.brakeDist(q.v) + 0.3) return false;             // it could not stop gently
          if (waited < PATIENCE && up < gap + COURTESY) return false;          // let it pass first
        }
      }
      for (const Y of this.spurList) {
        const at = Y === X ? -1 : this.blocks(Y);
        if (at >= 0 && Math.min(mod(at - s, L), mod(s - at, L)) < room) return false;
      }
      X.claim = true;
      return true;
    }

    stepLoop(r, dt) {
      const T = this.T, loop = this.loop, g = loop.seg[r.k], gap = this.gap;
      if (r.pause > 0) {                       // it stands at a stop of its plan
        r.v = 0;
        if ((r.pause -= dt) <= 0) { r.pause = 0; r.halt = null; this.nextTarget(r); this.setState(r, 'driving'); }
        return;
      }
      const turning = this.turn(r, g.fwd, dt);

      // ---- the plan: take the next spur, wait for it, or pass
      if (r.holdFor) {
        const X = r.holdFor;
        if (!this.busy(X)) { this.take(r, X); r.holdFor = null; r.missed = 0; }
        else if (r.v < 0.01 && (r.holdT += dt) > GIVE_UP) { r.holdFor = null; this.pass(r, X); }
      } else if (r.target && !r.enter && !r.halt) {
        const X = r.target, decide = gap + 0.1 + this.brakeDist(T.speed) + 0.4;
        let D = this.ahead(r, X.at);
        if (D < EPS) D = this.L;
        if (!r.armed) { if (D > decide + 1) r.armed = true; }
        else if (D <= decide) {
          r.armed = false;
          const mine = !X.next || X.next === r || this.t > X.nextT;         // nobody else was promised the next turn
          if (r.passes > 0) r.passes--;
          else if (X.kind === 'stop') r.halt = X;
          else if (!this.busy(X) && mine) { this.take(r, X); X.next = null; r.missed = 0; }
          else if (mine && this.leaving(X) && D >= gap + 0.1 + this.brakeDist(r.v) + 0.05) {     // the occupant is on its way out: wait for it
            r.holdFor = X; r.holdT = 0; X.next = null;
          } else this.pass(r, X);
        }
      }

      // ---- how far it may go: the end of this piece, its junction or waiting point, the robot ahead, a blocked junction
      let own = g.len - r.u, through = false, dj = -1;
      if (r.enter && r.enter.inSeg === r.k) {
        dj = this.ahead(r, r.enter.at);
        if (dj > own + EPS) dj = -1;           // the junction lies behind on this piece: next lap
        else { own = dj; through = !r.enter.turnIn; }
      }
      if (r.holdFor) {
        const dh = this.ahead(r, r.holdFor.at) - gap - 0.1;
        if (dh < own) { own = Math.max(0, dh); through = false; dj = -1; }
      }
      let ds = -1;                             // metres to the stop it is about to halt at, if that is on this piece
      if (r.halt) {
        ds = this.ahead(r, r.halt.at);
        if (ds > own + EPS) ds = -1; else own = ds = Math.max(0, ds);
      }
      let free = own;
      const me = this.arc(r);
      for (const q of this.robots) {
        if (q !== r && q.on === 'loop') free = Math.min(free, mod(this.arc(q) - me, this.L) - gap);
      }
      for (const X of this.spurList) {
        const at = this.blocks(X);
        if (at >= 0) free = Math.min(free, mod(at - me, this.L) - gap);
        else if (X.ask) {                      // its occupant has waited long: stop for it, if that can be done gently
          const d = mod(X.out - me, this.L) - gap;             // (and once it has begun to stop for it, it keeps to that)
          if (r.yields.has(X) || d >= (r.v > 0.05 ? this.brakeDist(r.v) + 0.3 : -1e-6)) { r.yields.add(X); free = Math.min(free, d); }
        } else if (r.yields.size) r.yields.delete(X);
      }
      if (free < 0) free = 0;

      // ---- speed: a gentle start, and a stop exactly where it has to stop
      const soft = through && free >= own - EPS;            // it leaves the loop here without stopping
      if (turning || free <= 1e-9) r.v = 0;
      else r.v = Math.min(r.v + T.accel * dt, T.speed, soft ? T.speed : Math.max(Math.sqrt(2 * T.brake * free), CREEP));
      const move = Math.min(r.v * dt, free);
      r.u += move;

      if (dj >= 0 && move >= dj - 1e-9) { this.enterSpur(r, r.enter, !through); return; }
      if (ds >= 0 && move >= ds - 1e-9) {      // at the stop: it stays for a while
        r.v = 0; r.waitT = 0;
        r.pause = Math.max(this.dt, this.stay(r, r.halt));
        this.setState(r, r.halt.def.state);
        return;
      }
      if (r.u >= g.len - 1e-9) {               // the corner: on to the next piece (the robot turns before it goes on)
        r.u = 0; r.k = (r.k + 1) % loop.seg.length; r.v = 0;
      }
      // ---- standing in traffic is a state of its own
      if (r.v < 0.01 && !turning) r.waitT += dt; else r.waitT = 0;
      if (r.waitT > 0.6) this.setState(r, 'waiting');
      else if (r.v > 0.15) this.setState(r, 'driving');
    }

    enterSpur(r, X, stop) {
      r.on = 'spur'; r.spur = X; r.path = X.path; r.d = 0; r.enter = null; r.holdFor = null; r.waitT = 0;
      if (stop) r.v = 0;
      r.route = X.name;
      r.job = this.jobFor(r, X, false); r.pc = 0; r.opT = 0;
      this.setState(r, X.kind === 'door' ? 'leaving' : 'driving');
    }

    stepJob(r, dt) {
      // On its way in it frees the piece the group shares once it is past it, with room for the next robot. A robot
      // that goes out through a door keeps it: it stands in sight outside and should not have to wait there.
      if (r.lockIn && r.spur && r.spur.kind !== 'door' && r.path === r.spur.path && r.d >= r.spur.trunk + this.clear) this.unlock(r, r.spur);
      for (let guard = 0; guard < 24 && r.job; guard++) {
        const op = r.job[r.pc];
        if (!op) { r.job = null; break; }
        if (!this.exec(r, op, dt)) break;
        if (r.job) { r.pc++; r.opT = 0; }
        dt = 0;                                // the next step begins with the next tick
      }
    }

    exec(r, op, dt) {
      const T = this.T, cab = this.cab, L = this.lift, X = op.spur;
      switch (op.op) {
        case 'state': this.setState(r, op.s); return true;
        case 'wait': return (r.opT += dt) >= op.t;
        case 'face': return !this.turn(r, op.view, dt);
        case 'drive':
          if (op.path !== r.path) { r.path = op.path; r.on = L && op.path === L.up ? 'up' : 'spur'; r.route = op.path.name; }
          return this.advance(r, op.path, op.to, op.carry, dt);
        case 'call':                           // the cab comes to this level; the call itself takes a moment
          cab.user = r; cab.target = op.level ? L.z1 : L.z0;
          return (r.opT += dt) >= L.def.call && Math.abs(cab.z - cab.target) < EPS;
        case 'ride':
          r.inCab = true; cab.user = r; cab.target = op.level ? L.z1 : L.z0;
          if (Math.abs(cab.z - cab.target) > EPS) return false;
          r.inCab = false;                     // it stands in the cab: the end of the way in is the start of the upper way
          r.path = op.level ? L.up : L.spur.path; r.d = op.level ? 0 : r.path.len;
          r.on = op.level ? 'up' : 'spur'; r.route = r.path.name;
          return true;
        case 'rideTo':                         // with the cab to a height; it stays in the cab unless told to leave
          r.inCab = true; cab.user = r; cab.target = op.z;
          if (Math.abs(cab.z - cab.target) > EPS) return false;
          if (op.leave) r.inCab = false;
          return true;
        case 'summon':                         // from the level above: the cab comes up empty
          cab.user = r; cab.target = op.z;
          return (r.opT += dt) >= L.def.call && Math.abs(cab.z - cab.target) < EPS;
        case 'lock':                           // the piece its spur shares with others: wait until nobody is on it
          if (!X.group) return true;
          if (X.group.busy && X.group.busy !== r) return false;
          X.group.busy = r; r.lockIn = false;
          return true;
        case 'rideAway':
          r.inCab = true; cab.user = r; cab.target = L.z0 + L.top;
          return Math.abs(cab.z - cab.target) < EPS;
        case 'rideBack':
          cab.target = L.z0;
          if (Math.abs(cab.z - cab.target) > EPS) return false;
          r.inCab = false; r.o = 1;
          return true;
        case 'cabFree': if (cab.user === r) { cab.user = null; cab.idleT = 0; } return true;
        case 'fade':
          r.o = op.to > r.o ? Math.min(op.to, r.o + dt / T.fade) : Math.max(op.to, r.o - dt / T.fade);
          return Math.abs(r.o - op.to) < EPS;
        case 'release': this.unlock(r, X); X.occ = null; X.claim = false; X.ask = false; r.spur = null; r.on = 'off'; r.inCab = false; return true;
        case 'reserve':
          if (this.busy(X)) return false;
          X.occ = r; r.spur = X;
          if (X.group) X.group.busy = r;
          return true;
        case 'place':
          r.path = op.path; r.d = op.d; r.on = 'spur'; r.route = op.path.name; r.view = r.want = op.view; r.turnT = 0; r.v = 0;
          if (op.cab) { r.inCab = true; r.sh = r.psh = 0; }
          this.place(r); r.px = r.x; r.py = r.y; r.pz = r.z;
          return true;
        case 'exit':                           // to the waiting point of the spur, and on to the loop when the junction is free
          if (op.path !== r.path) { r.path = op.path; r.on = 'spur'; r.route = op.path.name; }
          if (!op.go) {
            if (Math.abs(op.hold - r.d) <= this.brakeDist(r.v) + 0.35 && this.claim(X, r.opT)) op.go = true;
            else {
              if (this.advance(r, op.path, op.hold, false, dt) && (r.opT += dt) > 0.4) this.setState(r, 'waiting');
              if (this.v2) X.ask = r.opT > PATIENCE && (r.opT - PATIENCE) % (ASK[0] + ASK[1]) < ASK[0];
              return false;
            }
            X.ask = false;
            this.setState(r, op.s);
          }
          return this.advance(r, op.path, op.to, !X.turnOut, dt);
        case 'merge':                          // back on the loop
          r.on = 'loop'; r.k = X.outSeg; r.u = mod(X.out, this.L) - this.loop.cum[X.outSeg];
          r.spur = null; r.path = null; r.job = null; r.route = 'loop'; r.waitT = 0;
          if (X.turnOut) r.v = 0;
          X.occ = null; X.claim = false; X.ask = false;
          this.unlock(r, X);
          this.nextTarget(r);
          this.setState(r, 'driving');
          return true;
      }
      return true;
    }

    stepCab(dt) {
      const c = this.cab, L = this.lift;
      c.pz = c.z; c.po = c.o;
      if (!L) return;
      if (!c.user && (c.idleT += dt) > L.def.idle) c.target = L.z0;          // nobody needs it: it goes back down
      const dz = c.target - c.z, want = dz > EPS ? 1 : dz < -EPS ? -1 : 0;
      if (c.v > 0 && c.dir !== want) {         // a call against the way it moves: slow down first
        c.v = Math.max(0, c.v - L.def.accel * dt);
        c.z += c.dir * c.v * dt;
      } else if (want) {
        c.dir = want;
        c.v = Math.min(c.v + L.def.accel * dt, L.def.speed, Math.max(Math.sqrt(2 * L.def.accel * Math.abs(dz)), 0.04));
        const move = Math.min(c.v * dt, Math.abs(dz));
        c.z += want * move;
        if (move >= Math.abs(dz) - 1e-9) { c.z = c.target; c.v = 0; }
      } else c.v = 0;
      if (L.top) {                             // a cab that leaves the picture fades on the upper part of its way
        const f = Math.max(0, Math.min(1, (c.z - L.z0 - 0.4 * L.top) / (0.55 * L.top)));
        c.o = 1 - f * f * (3 - 2 * f);
      }
    }

    place(r) {
      if (r.on === 'loop') {
        const g = this.loop.seg[r.k], a = this.loop.P[r.k];
        r.x = a[0] + g.ux * r.u; r.y = a[1] + g.uy * r.u; r.z = 0;
      } else if (r.path) {
        pointAt(r.path, r.d, r);
        if (r.inCab) { r.z = this.cab.z; if (this.lift.top) r.o = this.cab.o; }
      }
      r.outside = r.on === 'spur' && !!r.spur && r.path === r.spur.path && r.d >= r.spur.plane;
    }

    step() {
      const dt = this.dt;
      for (const r of this.robots) { r.px = r.x; r.py = r.y; r.pz = r.z; r.po = r.o; r.psh = r.sh; }
      this.stepCab(dt);
      for (const r of this.robots) {
        if (r.on === 'loop') this.stepLoop(r, dt); else this.stepJob(r, dt);
        this.place(r);
        // the ground shadow would lie in the air beside a cab that rides: it fades while the robot is carried
        r.sh = r.inCab ? Math.max(0, r.sh - dt / 0.35) : Math.min(1, r.sh + dt / 0.35);
        if (r.x === r.px && r.y === r.py && r.z === r.pz && r.o === r.po) { if ((r.still += dt) > 90) this.jam = true; }
        else r.still = 0;
      }
      this.n++;
      this.t = this.n / this.rate;
      if (this.jam) { this.restarts++; this.reset(); }      // a safety net; the long checks never get here
    }

    advanceTo(t) {
      t = Math.max(0, +t || 0);
      const emit = this.emit;
      this.emit = null;
      if (t < this.t - 1e-9) this.reset();
      while ((this.n + 1) / this.rate <= t + 1e-9) this.step();
      this.emit = emit;
    }
  }

  // ===================================================================================================================
  // 2. The element
  // ===================================================================================================================

  // The stack, bottom to top: shadow, base, cab, the shadows of the robots (z-index 0, in this order), the robots
  // inside (1 to 99), front (100), the robots outside (101 to 199), canopy (200), roof (300).
  const ROOF_MS = 900;
  const CSS = `
    :host { display: block; position: relative; aspect-ratio: 3 / 2; overflow: hidden; contain: layout paint style;
      isolation: isolate; pointer-events: none; -webkit-user-select: none; user-select: none; }
    :host([hidden]) { display: none; }
    .stage { position: absolute; left: 0; top: 0; width: 100%; height: 100%; visibility: hidden; }
    .stage.ready { visibility: visible; }
    .layer { position: absolute; left: 0; top: 0; display: block; max-width: none; border: 0; z-index: 0; }
    .layer.shadow { opacity: var(--olv-scene-shadow, 1); }
    .cab { will-change: transform, opacity; }
    .front { z-index: 100; will-change: transform; }
    .canopy { z-index: 200; will-change: transform; }
    .roof { z-index: 300; will-change: transform, opacity; }
    .group { position: absolute; left: 0; top: 0; width: 100%; height: 100%; z-index: 0; }
    .sh, .rb { position: absolute; left: 0; top: 0; background-repeat: no-repeat; background-size: 400% 100%;
      will-change: transform, opacity; }`;
  const smooth = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));

  function define() {
    class OlvIsoScene extends HTMLElement {
      static get observedAttributes() { return ['src', 'paused', 'speed', 'seed', 'robot-scale', 'frame', 'roof']; }

      constructor() {
        super();
        this._sim = null; this._scene = null; this._parts = null; this._src = null;
        this._ready = false; this._near = false; this._loadNear = false;
        this._raf = 0; this._acc = 0; this._last = 0; this._token = 0; this._seekTo = null;
        this._k = 1; this._ox = 0; this._oy = 0; this._w = 0; this._h = 0; this._f = 1;
        this._fr = null; this._glide = 0;
        this._closed = false; this._roofP = 1; this._roofRaf = 0;      // _roofP: 0 = the roof is on, 1 = it is off
        this._fps = 0; this._script = 0;
        this._tick = this._tick.bind(this);
        this._sync = this._sync.bind(this);
      }

      connectedCallback() {
        if (!this.shadowRoot) {
          const sh = this.attachShadow({ mode: 'open' }), st = document.createElement('style');
          st.textContent = CSS;
          this._shape = document.createElement('style');       // the shape of the canvas, once the scene is known
          this._stage = document.createElement('div');
          this._stage.className = 'stage';
          sh.append(st, this._shape, this._stage);
          if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
          // reduced motion: one still frame until play()
          if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) this.setAttribute('paused', '');
        }
        this._ro = new ResizeObserver(() => this._measure());
        this._ro.observe(this);
        // it loads when it comes within a screen of the viewport, and runs within 240 px of it
        this._ioLoad = new IntersectionObserver((es) => {
          if (es[es.length - 1].isIntersecting) { this._loadNear = true; this._load(); }
        }, { rootMargin: '100% 0px' });
        this._ioLoad.observe(this);
        this._ioRun = new IntersectionObserver((es) => { this._near = es[es.length - 1].isIntersecting; this._sync(); }, { rootMargin: '240px' });
        this._ioRun.observe(this);
        document.addEventListener('visibilitychange', this._sync);
      }

      disconnectedCallback() {
        this._ro.disconnect(); this._ioLoad.disconnect(); this._ioRun.disconnect();
        document.removeEventListener('visibilitychange', this._sync);
        cancelAnimationFrame(this._glide);
        cancelAnimationFrame(this._roofRaf);
        this._near = false;
        this._stop();
      }

      attributeChangedCallback(name, was, now) {
        if (was === now || !this.shadowRoot) return;
        if (name === 'src') { if (this._loadNear) this._load(); }
        else if (name === 'seed' || name === 'robot-scale') this._start();
        else if (name === 'paused') this._sync();
        else if (name === 'frame') this._glideTo();
        else if (name === 'roof') this._roof();
      }

      // ---- roof="on": the roof layer lies on the building and hides what is inside. Anything else: it is lifted
      //      off (the default). A change lifts or lowers it in 0.9 s (transform and opacity; reduced motion: a
      //      cross-fade) and is announced with the event olv-scene-roof.
      _roof() {
        const closed = this.closed;
        if (closed === this._closed) return;
        this._closed = closed;
        if (this._ready) {
          this.dispatchEvent(new CustomEvent('olv-scene-roof', { bubbles: true, composed: true,
            detail: { id: this._scene.id, closed, open: !closed, duration: ROOF_MS } }));
        }
        this._roofTo(closed ? 0 : 1);
      }

      // The way of the roof from on (0) to off (1) at an even pace, also from where it stands when the state changes
      // on the way. The frames are its own: it moves while the scene is paused, too.
      _roofTo(to) {
        cancelAnimationFrame(this._roofRaf);
        const from = this._roofP, ms = this._time('roof-time', ROOF_MS) * Math.abs(to - from);
        this._roofHeld = false;                 // the attribute moves the roof again
        if (!this._ready || !this._parts || !this._parts.roof || !ms) { this._roofP = to; this._roofDraw(); return; }
        const t0 = performance.now();
        const step = (now) => {
          const u = Math.max(0, Math.min(1, (now - t0) / ms));
          this._roofP = from + (to - from) * u;
          this._roofDraw();
          if (u < 1) this._roofRaf = requestAnimationFrame(step);
        };
        this._roofRaf = requestAnimationFrame(step);
      }

      // It rises by 6 % of the canvas height, eased at both ends, and fades on the upper four fifths of that way.
      // Reduced motion: it stays where it is and fades.
      _roofDraw() {
        const parts = this._parts, scene = this._scene;
        if (!parts || !parts.roof || !scene) return;
        const p = this._roofP, still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const y = still ? 0 : -0.06 * scene.size[1] * this._k * smooth(p);
        const tf = y ? 'translate3d(0,' + y.toFixed(2) + 'px,0)' : 'none';
        const o = (1 - smooth(still ? p : (p - 0.2) / 0.8)).toFixed(3);
        if (tf !== parts.roofTf) { parts.roofTf = tf; parts.roof.style.transform = tf; }
        if (o !== parts.roofO) { parts.roofO = o; parts.roof.style.opacity = o; }
      }
      get closed() { return this.getAttribute('roof') === 'on' && !(this._parts && !this._parts.roof); }
      set closed(v) { this.setAttribute('roof', v ? 'on' : 'off'); }
      get open() { return !this.closed; }
      set open(v) { this.setAttribute('roof', v ? 'off' : 'on'); }

      // ---- frame="x,y,w,h": the part of the canvas (canvas pixels) that is fitted into the box, for a close view of
      //      one zone. frame="close": the close view the scene file names (close_frame), or any other name under
      //      "frames" in the scene file. Without it, or with a value that is neither, the whole canvas is fitted.
      _frameRect(scene) {
        const raw = (this.getAttribute('frame') || '').trim(), name = raw.toLowerCase();
        const named = name === 'close' && scene.close_frame ? scene.close_frame : scene.frames && scene.frames[name];
        const v = Array.isArray(named) ? named.map(Number) : raw.split(/[\s,]+/).map(Number);
        return v.length === 4 && v.every(isFinite) && v[2] > 0 && v[3] > 0 ? v : [0, 0, scene.size[0], scene.size[1]];
      }

      // a change of the frame glides for 0.9 s (sizes are set anew on these frames only); reduced motion: it snaps
      _glideTo() {
        const scene = this._scene;
        cancelAnimationFrame(this._glide);
        if (!scene || !this._w || !this._fr) { this._fr = null; this._measure(true); return; }
        const to = this._frameRect(scene), from = this._fr.slice(), t0 = performance.now();
        this._held = false;                     // the attribute moves the camera again
        if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) { this._fr = to; this._measure(true); return; }
        const ms = this._time('glide-time', 900), kind = (this.getAttribute('glide-ease') || 'out').toLowerCase();
        const curve = kind === 'in' ? (u) => u * u * u : kind === 'inout' ? (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2) : (u) => 1 - Math.pow(1 - u, 3);
        const step = (now) => {
          const u = Math.max(0, Math.min(1, (now - t0) / ms)), e = curve(u);
          this._fr = from.map((v, i) => v + (to[i] - v) * e);
          this._measure(true);
          if (u < 1) this._glide = requestAnimationFrame(step);
        };
        this._glide = requestAnimationFrame(step);
      }

      // a length of time from an attribute in seconds, or the default in milliseconds
      _time(name, def) { const v = parseFloat(this.getAttribute(name)); return v >= 0 ? v * 1000 : def; }

      // ---- v3: the roof and the camera driven from outside, one value per frame. Nothing here starts a move of its
      //      own; a later change of the roof or frame attribute takes over again.
      get roofProgress() { return this._roofP; }
      set roofProgress(p) {
        cancelAnimationFrame(this._roofRaf);
        this._roofHeld = true;
        this._roofP = Math.max(0, Math.min(1, +p || 0));
        this._roofDraw();
      }
      // the part of the canvas on show now, [x, y, w, h] in canvas pixels; setting it shows that part at once
      get view() { return this._fr ? this._fr.slice() : null; }
      set view(r) {
        if (!Array.isArray(r) || r.length !== 4 || !r.every((v) => isFinite(v)) || !(r[2] > 0) || !(r[3] > 0)) return;
        cancelAnimationFrame(this._glide);
        this._held = true;
        this._fr = r.map(Number);
        this._measure(true);
      }
      // the frame a name stands for in the scene file: 'close', a name under "frames", or 'whole' (the canvas);
      // null until the scene file has loaded
      frameOf(name) {
        const scene = this._scene, n = String(name || '').toLowerCase();
        if (!scene) return null;
        const named = n === 'close' && scene.close_frame ? scene.close_frame : scene.frames && scene.frames[n];
        return Array.isArray(named) && named.length === 4 ? named.map(Number) : [0, 0, scene.size[0], scene.size[1]];
      }

      // ---- loading: the scene file, then every picture, then the first frame
      _load() {
        const src = this.getAttribute('src');
        if (!src || src === this._src) return;
        const token = ++this._token, base = new URL(src, document.baseURI);
        this._src = src;
        this._ready = false;
        this._stop();
        this.removeAttribute('data-failed');
        fetch(base.href).then((res) => {
          if (!res.ok) throw new Error('scene file: HTTP ' + res.status);
          return res.json();
        }).then((scene) => (token === this._token ? this._build(scene, base) : null)).then((scene) => {
          if (!scene || token !== this._token) return;
          this._scene = scene;
          this._start();
          this._stage.classList.add('ready');
          this.dispatchEvent(new CustomEvent('olv-scene-ready', { bubbles: true, composed: true, detail: { id: scene.id } }));
        }).catch((err) => {
          if (token !== this._token) return;
          this.setAttribute('data-failed', '');
          if (root.console) console.warn('olv-iso-scene: ' + (err && err.message || err));
        });
      }

      _build(scene, base) {
        const stage = document.createElement('div'), waits = [], seen = new Set();
        const parts = { layers: [], cab: null, roof: null, sh: [], rb: [] };
        const picture = (url) => {             // loaded and decoded before the scene shows
          const im = new Image();
          im.decoding = 'async'; im.alt = ''; im.draggable = false;
          waits.push(new Promise((ok, fail) => {
            im.onload = () => (im.decode ? im.decode().then(ok, ok) : ok());
            im.onerror = () => fail(new Error('picture not found: ' + url));
          }));
          im.src = url;
          return im;
        };
        let shadows = null;
        stage.className = 'stage';
        for (const l of scene.layers) {
          if (l.id === 'robots') {               // the ground shadows of all robots lie here; the robots themselves are
            shadows = document.createElement('div'); shadows.className = 'group';     // children of the stage (z-index)
            stage.append(shadows);
            continue;
          }
          if (!l.src) continue;                  // "robots-outside": a place in the order, not a picture
          const im = picture(new URL(l.src, base).href);
          im.className = 'layer ' + l.id;
          stage.append(im);
          parts.layers.push({ el: im, box: l.box });
          if (l.id === 'cab') parts.cab = { el: im, y: null, o: null };
          if (l.id === 'roof') parts.roof = im;
        }
        for (const def of scene.robots) {
          const t = scene.sprites.types[def.type];
          const body = new URL(t.sheets[def.colour].src, base).href, shadow = new URL(t.shadow.src, base).href;
          for (const u of [body, shadow]) if (!seen.has(u)) { seen.add(u); picture(u); }
          const s = document.createElement('div'), b = document.createElement('div');
          s.className = 'sh'; s.style.backgroundImage = 'url("' + shadow + '")';
          b.className = 'rb'; b.style.backgroundImage = 'url("' + body + '")';
          shadows.append(s);
          stage.append(b);
          parts.sh.push({ el: s, t: t.shadow, tf: '', o: -1 });
          parts.rb.push({ el: b, t, tf: '', o: -1, view: -1, zi: -1, x: 0, y: 0, key: 0 });
        }
        parts.cell = VIEWS.map((v) => scene.sprites.views.indexOf(v));         // the cell of each view in a sheet
        parts.order = scene.robots.map((_, i) => i);
        return Promise.all(waits).then(() => {
          this._parts = parts;
          cancelAnimationFrame(this._roofRaf);
          this._closed = this.closed;
          if (!this._roofHeld) this._roofP = this._closed ? 0 : 1;                   // the roof as the attribute has it now, without a move
          this._shape.textContent = ':host { aspect-ratio: ' + scene.size[0] + ' / ' + scene.size[1] + '; }';
          this._stage.replaceWith(stage);      // the new scene replaces the old one only when it is complete
          this._stage = stage;
          if (!this.hasAttribute('aria-label') || this._label === this.getAttribute('aria-label')) {
            this._label = scene.title + ': an isometric building with robots at work. Simulated.';
            this.setAttribute('aria-label', this._label);
          }
          return scene;
        });
      }

      // ---- a fresh run: a new scheduler with the seed and the robot size of the attributes
      _start() {
        const scene = this._scene;
        if (!scene || !this._parts) return;
        const size = parseFloat(this.getAttribute('robot-scale'));
        this._sim = new Sim(scene, { seed: this.getAttribute('seed'), robotScale: size > 0 ? Math.max(0.5, Math.min(3, size)) : undefined });
        this._sim.emit = (r) => this.dispatchEvent(new CustomEvent('olv-scene', { bubbles: true, composed: true,
          detail: { id: r.id, state: r.state, type: r.type, route: r.route } }));
        if (this._seekTo !== null) { this._sim.advanceTo(this._seekTo); this._seekTo = null; }
        this._acc = this._sim.dt;               // the picture stands on the latest step of the scheduler
        this._ready = true;
        cancelAnimationFrame(this._glide);
        if (!this._held) this._fr = null;       // the frame of the attribute, without a glide (a held camera stays)
        this._measure(true);
        this._sync();
      }

      // ---- the box: the canvas of the scene (or the part named by frame) fitted into it, whole and undistorted
      _measure(force) {
        const w = this.clientWidth, h = this.clientHeight, scene = this._scene, parts = this._parts;
        if (!scene || !parts || !this._sim || !w || !h || (!force && w === this._w && h === this._h)) return;
        const fr = this._fr || (this._fr = this._frameRect(scene));
        const k = Math.min(w / fr[2], h / fr[3]);
        const ox = (w - fr[2] * k) / 2 - fr[0] * k, oy = (h - fr[3] * k) / 2 - fr[1] * k;
        this._w = w; this._h = h; this._k = k; this._ox = ox; this._oy = oy;
        for (const l of parts.layers) {
          const s = l.el.style;
          s.left = (ox + l.box[0] * k).toFixed(3) + 'px'; s.top = (oy + l.box[1] * k).toFixed(3) + 'px';
          s.width = (l.box[2] * k).toFixed(3) + 'px'; s.height = (l.box[3] * k).toFixed(3) + 'px';
        }
        const f = this._f = scene.px_per_m * this._sim.scale / scene.sprites.px_per_m * k;     // sheet px to CSS px
        for (const p of parts.rb.concat(parts.sh)) {
          p.el.style.width = (p.t.cell[0] * f).toFixed(3) + 'px';
          p.el.style.height = (p.t.cell[1] * f).toFixed(3) + 'px';
          p.tf = '';
        }
        if (parts.cab) parts.cab.y = null;
        this._roofDraw();
        this._draw();
      }

      // ---- one frame: transforms and opacity, nothing else. The picture lies between the last two steps of the
      //      scheduler (_acc runs from 0 to one step), so it moves evenly at any refresh rate.
      _draw() {
        const sim = this._sim, parts = this._parts, scene = this._scene;
        if (!sim || !parts || !this._w) return;
        const a = Math.max(0, Math.min(1, this._acc / sim.dt));
        const k = this._k, ox = this._ox, oy = this._oy, iso = scene.iso, o0 = scene.origin, f = this._f;
        const order = parts.order, n = sim.robots.length;
        for (let i = 0; i < n; i++) {
          const r = sim.robots[i], p = parts.rb[i], s = parts.sh[i];
          const x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a;
          const X = ox + (o0[0] + iso[0] * (x + y)) * k, Y = oy + (o0[1] + iso[1] * (x - y) - iso[2] * z) * k;
          p.x = X; p.y = Y; p.key = Math.round(z * 100) * 1000 + (x - y);
          let tf = 'translate3d(' + (X - p.t.anchor[0] * f).toFixed(2) + 'px,' + (Y - p.t.anchor[1] * f).toFixed(2) + 'px,0)';
          if (tf !== p.tf) { p.tf = tf; p.el.style.transform = tf; }
          tf = 'translate3d(' + (X - s.t.anchor[0] * f).toFixed(2) + 'px,' + (Y - s.t.anchor[1] * f).toFixed(2) + 'px,0)';
          if (tf !== s.tf) { s.tf = tf; s.el.style.transform = tf; }
          const o = Math.round((r.po + (r.o - r.po) * a) * 100) / 100, so = Math.round(o * (r.psh + (r.sh - r.psh) * a) * 100) / 100;
          if (o !== p.o) { p.o = o; p.el.style.opacity = o; }
          if (so !== s.o) { s.o = so; s.el.style.opacity = so; }
          if (r.view !== p.view) {
            p.view = r.view;
            p.el.style.backgroundPositionX = s.el.style.backgroundPositionX = (parts.cell[r.view] * 100 / 3).toFixed(4) + '%';
          }
        }
        for (let i = 1; i < n; i++) {          // lower level first, then far to near
          const v = order[i];
          let j = i - 1;
          while (j >= 0 && parts.rb[order[j]].key > parts.rb[v].key) { order[j + 1] = order[j]; j--; }
          order[j + 1] = v;
        }
        for (let i = 0; i < n; i++) {          // inside: under the front layer; outside: above it, under canopy and roof
          const p = parts.rb[order[i]], zi = i + (sim.robots[order[i]].outside ? 101 : 1);
          if (p.zi !== zi) { p.zi = zi; p.el.style.zIndex = zi; }
        }
        if (parts.cab && sim.lift) {           // the cab rides straight up, with whoever is in it
          const c = sim.cab, rise = Math.round((c.pz + (c.z - c.pz) * a - sim.lift.z0) * iso[2] * k * 100) / 100;
          const o = Math.round((c.po + (c.o - c.po) * a) * 100) / 100;
          if (rise !== parts.cab.y) { parts.cab.y = rise; parts.cab.el.style.transform = 'translate3d(0,' + (-rise) + 'px,0)'; }
          if (o !== parts.cab.o) { parts.cab.o = o; parts.cab.el.style.opacity = o; }
        }
      }

      _tick(now) {
        this._raf = 0;
        if (!this._running()) return;
        const t0 = performance.now(), sim = this._sim, ms = this._last ? now - this._last : 1000 / 60;
        this._last = now;
        if (ms > 0) this._fps = this._fps ? this._fps * 0.92 + (1000 / ms) * 0.08 : 1000 / ms;
        this._acc += Math.min(0.1, ms / 1000) * this._speed();
        const steps = Math.min(12, Math.floor(this._acc / sim.dt));
        for (let i = 0; i < steps; i++) sim.step();
        this._acc = Math.min(sim.dt, this._acc - steps * sim.dt);
        this._draw();
        const cost = performance.now() - t0;
        this._script = this._script ? this._script * 0.92 + cost * 0.08 : cost;
        this._raf = requestAnimationFrame(this._tick);
      }

      _speed() {
        const v = parseFloat(this.getAttribute('speed'));
        return v > 0 ? Math.max(0.1, Math.min(8, v)) : 1;
      }
      _running() { return this._ready && this._near && !document.hidden && !this.hasAttribute('paused'); }
      _stop() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = 0; this._last = 0; this._fps = 0; }
      _sync() {
        if (!this._running()) this._stop();
        else if (!this._raf) { this._last = 0; this._raf = requestAnimationFrame(this._tick); }
      }

      // ---- the API
      play() { this.removeAttribute('paused'); this._sync(); }
      pause() { this.setAttribute('paused', ''); this._sync(); }
      get playing() { return !this.hasAttribute('paused'); }
      get time() { return this._sim ? Math.max(0, this._sim.t - this._sim.dt + this._acc) : 0; }

      seek(seconds) {
        if (!this._sim) { this._seekTo = Math.max(0, +seconds || 0); return; }
        this._sim.advanceTo(seconds);
        this._acc = this._sim.dt;
        this._draw();
      }

      // every robot of the scene: the middle of its body in CSS pixels of the element's box
      robots() {
        const sim = this._sim, parts = this._parts, f = this._f;
        if (!sim || !parts || !this._w) return [];
        this._draw();
        const half = sim.lift && sim.lift.z1 !== null ? (sim.lift.z0 + sim.lift.z1) / 2 : Infinity;
        return sim.robots.map((r, i) => {
          const p = parts.rb[i];
          return { id: r.id, type: r.type, colour: r.colour, state: r.state, level: r.z > half ? 1 : 0,
            x: Math.round((p.x + p.t.mid[0] * f) * 10) / 10, y: Math.round((p.y + p.t.mid[1] * f) * 10) / 10,
            route: r.route, visible: r.o > 0.5, outside: !!r.outside };
        });
      }

      // targets for data lines: the lift cab where it is now, and the middle of the threshold of every door
      anchors() {
        const sim = this._sim, scene = this._scene, k = this._k, ox = this._ox, oy = this._oy;
        if (!sim || !scene || !this._w) return { lift: null, doors: [] };
        let lift = null;
        if (sim.lift) {
          const l = sim.lift, c = sim.cab, a = Math.max(0, Math.min(1, this._acc / sim.dt)), z = c.pz + (c.z - c.pz) * a;
          const mid = l.def.mid || [0, 0], iso = scene.iso;
          const fx = scene.origin[0] + iso[0] * (l.def.cab[0] + l.def.cab[1]), fy = scene.origin[1] + iso[1] * (l.def.cab[0] - l.def.cab[1]) - iso[2] * z;
          const up = l.z1 !== null ? l.z1 : l.rise ? l.z0 + l.rise : null;      // the upper stop of the cab, if it has one
          lift = { x: Math.round((ox + (fx + mid[0]) * k) * 10) / 10, y: Math.round((oy + (fy + mid[1]) * k) * 10) / 10,
            level: up !== null && z > (l.z0 + up) / 2 ? 1 : 0, state: c.v > 0 ? 'moving' : 'idle', visible: c.o > 0.5 };
        }
        const doors = scene.doors.map((d) => ({ id: d.id, x: Math.round((ox + d.at[0] * k) * 10) / 10,
          y: Math.round((oy + d.at[1] * k) * 10) / 10, route: d.route, kind: d.kind }));
        return { lift, doors };
      }

      stats() {
        const sim = this._sim, run = this._running();
        return { ready: this._ready, playing: this.playing, running: run, time: this.time, speed: this._speed(),
          fps: run ? this._fps : 0, script: run ? this._script : 0,
          robots: sim ? sim.robots.length : 0, visible: sim ? sim.robots.filter((r) => r.o > 0.5).length : 0,
          robotScale: sim ? sim.scale : 0, seed: sim ? sim.seed : 0, scale: this._k, restarts: sim ? sim.restarts : 0,
          closed: this.closed, outside: sim ? sim.robots.filter((r) => r.outside && r.o > 0.5).length : 0 };
      }
    }
    customElements.define('olv-iso-scene', OlvIsoScene);
  }

  if (typeof module === 'object' && module.exports) module.exports = { Sim, VIEWS };
  if (root.customElements && !root.customElements.get('olv-iso-scene')) define();
})(typeof window !== 'undefined' ? window : globalThis);
