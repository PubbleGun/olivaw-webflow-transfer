/* <olv-fleet-ui-6> — the simplified Robot Fleet interface on the screen of the hero tablet, v6 (23 Nov 2026, afternoon).
   v6 against v5, after Pavel's look at v5 (the change did not show): a notification at least every 1.2 s (v5: 1.6), a
   system message every 3 to 4 s (v5: 4.5 to 6), each stays 5 s (v5: 6), in 0.24 s (v5: 0.3); three confirmations
   ("No incidents detected", "Robot connected", "Elevator taken successfully") on a pale Soft Green card that shows,
   the alert on a pale red one; the others white.
   v5 (23 Nov 2026):
   v5 against v4, after Oliver's comment on the hero (22 Nov): the notifications come a little sooner one after another
   (NOTE_GAP 1.6 s, was 2.2) and move a little faster (in 0.3 s, was 0.4); most stay white, two of the confirmations
   ("Robot connected", "Elevator taken successfully") get a very pale green card and the alert a very pale red one.
   Nothing else changed. Its own tag, so that it can stand on a page next to v4 (the Hero Lab registers v4).
   v4 (17 Nov 2026):
   v4 against v3, after Pavel's look at v3 (variant c only; a and b are those of v2 and v3, unchanged):
   · the robots stand on the white card, the grey tile behind them is gone;
   · seven more notifications with Pavel's texts, nine in all, and the page can send any of them: notify(),
     clearNotes(), messages, and the attribute notify="manual";
   · a notification that newer ones push off the screen is gone for good (in v3 it could come back).
   Plain JS, shadow DOM, no libraries.
   Built from Figma "Olivaw Design Vibe 01": variant a = frame 894:3537 (1490 × 996), variant b = frame 896:10786
   (1760 × 1143), variant c = the wide frame with sidebar (1944 × 624; v3: 1030:4588, v4: its copy with white stages).

   <olv-fleet-ui variant="c"></olv-fleet-ui>

   variant   "a" (default), "b" or "c"
   paused    stops the demo; play() / pause() set and remove it
   speed     clock factor of the demo, default 1 (tests: 20). Transitions get shorter with it
   seed      whole number, default 1: the same seed always gives the same run
   media     folder of the robot pictures, default "media/" next to this file
   notify    variant c only: "manual" switches the demo's own notifications off (only notify() sends them then)
   parts     variant c only, for layer exports: a list (spaces) of the parts to draw; without it everything is drawn.
             bg · sidebar · header · cards · card-1 … card-4 · notes · note-1 · note-2. What is not listed keeps
             its place and is not drawn; without "bg" the background is transparent

   The element fills its box. Inside, the interface is laid out at the size of the Figma frame and scaled to the
   width of the box; what is taller than the box is cut, and the rail keeps its bottom margin. Only ordinary layout:
   no fixed positions, no viewport units, so it can sit inside a transformed slot.

   The demo is a small state machine with a seeded clock: progress grows at a steady pace (a task takes 10-15 s), a
   blocked route is reviewed and the robot works on, a ready robot gets a new task, a charging robot fills up,
   becomes ready and gets a task. It never restarts, so there is no jump. It stops off-screen, in a hidden tab and
   with the paused attribute. With "reduce motion" nothing is animated and the cards step at a slow pace.
   Variant c has notifications, all one size. Nine messages: "Route blocked" (the alert) and "Ready for a new task"
   from the state lines of the cards, and Pavel's seven: "Task initiated", "No incidents detected", "Robot connected",
   "Communication established", "Robot-to-robot communication active", "System synchronized", "Elevator taken
   successfully". The demo sends them itself: a blocked route, a robot that becomes ready, a task that starts and an
   issue that is reviewed each send theirs, and every 4.5-6 s one of the five system messages takes its turn. At most
   two are shown (the alert first, then the newest), at least 2.2 s apart, each for 6 s of the demo clock or until
   newer ones take both places; the alert closes when the issue is reviewed. The page can send any of them with
   notify().
   All values are simulated demo data.

   API     el.play() · el.pause() · el.playing · el.time (seconds of the demo clock) · el.seek(seconds) for stills
           el.robots → [{ robot, state, index, id, name }] as they are now
           el.notes → [{ type, kind, title, details, time }] the notifications on the screen now, top first (variant c)
           el.notify(type, details) → show one of the nine messages now; el.clearNotes() → take all off (variant c)
           el.messages → [{ type, kind, title }] every message there is (variant c)
           el.ping(kind) → the first card of that kind ("cleaner" or "delivery") answers with a soft ring for 0.6 s;
           false when the screen has no card of that kind (it does not touch the demo)
   Event   "olv-fleet" (bubbles, composed) on every change of a robot's state:
           detail { robot, state, from, index, id, name, time } — state and from are "working", "issue", "ready" or
           "charging"; robot is the fleet id in lower case, with "-2" on the second card of the same robot
   Three colours can be re-pointed from outside to try the brand tokens: --olv-fleet-blue (#149BFF in the frames),
   --olv-fleet-bg (#E5EAED; variant c: #EEF2F6), --olv-fleet-card (#EFF2F3).
   Never change this file after it is published: copy the folder to v5 and change the copy. */
(() => {
  'use strict';

  const SCRIPT = document.currentScript || document.querySelector('script[src*="olv-fleet-ui"]');
  const HERE = (SCRIPT && SCRIPT.src) || document.baseURI;
  const EASE = 'cubic-bezier(.45, 0, .2, 1)';
  const LABEL = 'Robot fleet screen of the Olivaw platform. Simulated demo data.';   // the page's alt text + the note of the World demo

  /* ------------------------------------------------------------------ content: every string is from the two frames
     or, where the frames show no such state, from the World demo (see NOTES.md). All of it is simulated data. */
  const ROBOTS = {
    phantas: { name: 'Phantas', maker: 'Gausium', id: 'CLN-014', kind: 'cleaner', place: 'Building A · Floor 2', dock: 'Floor 2', pic: ['phantas.webp', 160, 195, -0.5] },
    cc1: { name: 'CC1', maker: 'Pudu Robotics', id: 'CLN-008', kind: 'cleaner', place: 'Building B · Floor 1', dock: 'Floor 1', pic: ['cc1.webp', 305, 238, 0] },
    lucki: { name: 'LuckiBot Pro', maker: 'OrionStar', id: 'DLV-006', kind: 'delivery', place: 'Building C · Lobby', dock: 'Lobby dock', pic: ['luckibot.webp', 305, 238, 0] },
    cleani: { name: 'CleaniBot C5', maker: 'OrionStar', id: 'CLN-021', kind: 'cleaner', place: 'Building A · Floor 3', dock: 'Floor 3', pic: ['cleanibot.webp', 305, 238, 0] },
  };
  const STATUS = { working: 'Working', issue: 'Needs attention', charging: 'Charging', ready: 'Ready' };
  const ACTION = { working: ['View task', 61], issue: ['Review issue', 82], charging: ['Schedule', 59], ready: ['New task', 59] };   // label, width of its Figma text box
  const TASKS = {
    cleaner: ['Cleaning · East corridor', 'Cleaning · West corridor', 'Cleaning · South corridor', 'Cleaning · Lobby', 'Cleaning · Breakout'],
    delivery: ['Delivering · Room 1.04', 'Delivering · Meeting room', 'Delivering · Conference room'],
  };
  const FIRST_TASK = 'Cleaning · East corridor', PAUSED_TASK = 'Cleaning · South corridor';

  /* The cards of each frame, in frame order. top = where the picture sits in the white stage (frame px).
     Start values are the ones in the frames; first / hold / inc only spread the cards in time
     (first and hold are in seconds of the v1 clock: the Sim divides them by TEMPO). */
  const VARIANTS = {
    a: {
      w: 1490, h: 996, cols: '429px 428px 428px', main: 1318, stage: 300, place: true, railBottom: 40,
      cards: [
        { robot: 'phantas', top: 72, state: 'working', task: [FIRST_TASK, 68, 37.5], batt: 78, first: 2.4 },
        { robot: 'cc1', top: 31, state: 'issue', task: [PAUSED_TASK, 41, 34], batt: 42, paused: 192, hold: 7.5 },
        { robot: 'lucki', top: 40, state: 'charging', batt: 64, first: 3.3, inc: 4, ago: 18 },
        { robot: 'cleani', top: 31, state: 'ready', batt: 96, ago: 12, hold: 4.6 },
        { robot: 'cleani', top: 30, state: 'ready', batt: 96, ago: 12, hold: 13.4 },
        { robot: 'lucki', top: 41, state: 'charging', batt: 64, first: 1.5, inc: 6, ago: 18 },
      ],
    },
    b: {
      w: 1760, h: 1143, cols: '385px 384px 385px 385px', main: 1587, stage: 276, place: false, railBottom: 32,
      cards: [
        { robot: 'phantas', top: 72, state: 'working', task: [FIRST_TASK, 68, 37.5], batt: 78, first: 2.4 },
        { robot: 'cc1', top: 19, state: 'issue', task: [PAUSED_TASK, 41, 34], batt: 42, paused: 192, hold: 7.5 },
        { robot: 'cleani', top: 19, state: 'ready', batt: 96, ago: 12, hold: 4.6 },
        { robot: 'lucki', top: 29, state: 'charging', batt: 64, first: 3.3, inc: 4, ago: 18 },
        { robot: 'lucki', top: 40, state: 'charging', batt: 64, first: 1.5, inc: 6, ago: 18 },
        { robot: 'cleani', top: 30, state: 'ready', batt: 96, ago: 12, hold: 13.4 },
        { robot: 'phantas', top: 72, state: 'working', task: [FIRST_TASK, 68, 37.5], batt: 78, first: 1.1 },
      ],
    },
    /* c: the wide frame 1030:4588. box = where the picture sits in the 184 × 172 stage (left, top, width, height) */
    c: {
      w: 1944, h: 624, wide: true,
      cards: [
        { robot: 'phantas', box: [38, 18, 112, 136], state: 'working', task: [FIRST_TASK, 68, 37.5], batt: 78, first: 2.4 },
        { robot: 'cc1', box: [-27, -3, 238, 186], state: 'issue', task: [PAUSED_TASK, 41, 34], batt: 42, paused: 192, hold: 7.5 },
        { robot: 'cleani', box: [-16, 4, 216, 168], state: 'ready', batt: 96, ago: 12, hold: 4.6 },
        { robot: 'lucki', box: [-3, 8, 190, 148], state: 'charging', batt: 64, first: 3.3, inc: 4, ago: 18 },
      ],
    },
  };
  const COUNTS = { all: 44, working: 19, issues: 4, offline: 21 };   // header chips of the frames

  /* ------------------------------------------------------------------ the demo clock (seconds)
     v2: every time of v1 divided by TEMPO, so the same story runs three times faster. */
  const TEMPO = 3;
  const per = (a, b) => [a / TEMPO, b / TEMPO];
  const STEP = per(2.4, 3.3);         // one step of a charging card; a working card checks battery and route this often
  const TASK_TIME = [10, 15];         // a task from 0 to 100 %, at a steady pace
  const START_TIME = [10, 12];        // the pace of a task that is already running at the start (keeps the order of the v1 story)
  const READY_HOLD = per(6.5, 9.5);   // a ready robot waits this long for its new task
  const ISSUE_HOLD = per(8, 11);      // a blocked robot waits this long for the operator
  const ISSUE_GAP = per(20, 28);      // quiet time after an issue; one issue at a time
  const DONE_HOLD = 0.8;              // 100 % stays for a moment (v1: 1.6 s; a third of that is too short to read)
  const PRESS = 0.26;                 // the operator's click: a short fade, as in v1
  const TRICKLE = 2.4 / TEMPO;        // a docked robot gains 1 % of battery
  const AGO_STEP = 3 / TEMPO;         // "Last task · N min ago" counts one up
  const REDUCED_RATE = 0.5 / TEMPO, REDUCED_GAP = 6000;   // reduce motion: the pace of v1 (half of the v1 clock), a card changes at most every 6 s
  const REDUCED_TICK = 500;           // reduce motion: no frame loop, a timer
  const MAX_FRAME = 0.25;             // a stalled frame moves the clock by this much at most, so the bars never leap
  const MIN_PER_PCT = 25 / 36;    // charging, from the frame: 64 % charged, ready in ~25 min
  const NOTE_LIFE = 5;            // variant c: a notification stays this long (seconds of the demo clock; v5: 6)
  const NOTE_NOW = 2.5;           // its time label reads "Now" this long, then "1 min"
  const NOTE_CLOSE = 0.5;         // the alert closes this long after the issue is reviewed
  const NOTE_STEP = 96;           // one notification and the gap under it (80 + 16 frame px)
  const NOTE_DROP = 24;           // a new notification comes down this far into its place (frame px)
  const NOTE_GAP = 1.2;           // at least this long between two notifications that are not alerts (v5: 1.6, v4: 2.2)
  const NOTE_WAIT = { 'ready': 0, 'task-initiated': 0.8 };   // a message that would have to wait longer than this for its turn is dropped ...
  const NOTE_WAIT_MOST = 3;       // ... the others wait up to this long (Pavel's messages come before the two state lines)
  const SYS_EVERY = [3, 4];       // a system message this often (v5: 4.5 to 6)
  /* The messages of variant c: name → [look, title]. Look: alert = the orange card; neutral, ok and info = the white
     card with a grey, green or blue dot. "Route blocked" and "Ready for a new task" are state lines of the cards;
     the other seven titles are Pavel's (17 Nov 2026). */
  const NOTE_TYPES = {
    'route-blocked': ['alert', 'Route blocked'],
    'ready': ['neutral', 'Ready for a new task'],
    'task-initiated': ['info', 'Task initiated'],
    'no-incidents': ['ok', 'No incidents detected'],
    'robot-connected': ['ok', 'Robot connected'],
    'communication': ['info', 'Communication established'],
    'robot-to-robot': ['info', 'Robot-to-robot communication active'],
    'synchronized': ['ok', 'System synchronized'],
    'elevator': ['ok', 'Elevator taken successfully'],
  };
  const SYS_ORDER = ['robot-connected', 'communication', 'synchronized', 'robot-to-robot', 'elevator'];   // the system messages take turns

  function mulberry(seed) {      // small seeded generator: the same seed gives the same demo
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rnd, a, b) => a + (b - a) * rnd();
  const chargeMin = (batt) => Math.max(1, Math.round((100 - batt) * MIN_PER_PCT));
  const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  class Sim {
    constructor(def, seed, auto = true) {
      this.t = 0;
      this.rnd = mulberry(seed * 7919 + 17);
      this.counts = { working: COUNTS.working, issues: COUNTS.issues };
      this.pool = { cleaner: 1, delivery: 0 };
      this.issue = null; this.lastIssue = null; this.issueFree = 0;
      this.events = [];
      this.notes = []; this.noteId = 0; this.noteFree = 0;
      this.wide = !!def.wide; this.auto = auto;                 // variant c only; auto = the demo sends its own messages
      this.sysRnd = mulberry(seed * 977 + 5); this.sysAt = 0; this.sysRobot = 0;
      this.sysNext = this.wide ? pick(this.sysRnd, 3.5, 4.5) : Infinity;
      const seen = {};
      this.robots = def.cards.map((c, i) => {
        const m = ROBOTS[c.robot], n = (seen[c.robot] = (seen[c.robot] || 0) + 1);
        const r = {
          i, m, key: m.id.toLowerCase() + (n > 1 ? `-${n}` : ''), rnd: mulberry((seed * 131 + i + 1) * 2654435761),
          state: c.state, phase: '', since: 0, next: (c.first || c.hold || 2) / TEMPO,
          batt: c.batt, batt0: c.batt, drain: 0, chg: c.inc || 4,
          task: null,
          paused0: c.paused || 0, ago0: c.ago || 1, agoDock: c.ago || 0, dockMin: chargeMin(c.batt),
        };
        /* a task is one straight line: p0 % at the time t0, then rate % per second while it runs */
        if (c.task) r.task = { title: c.task[0], total: c.task[2], p0: c.task[1], t0: 0, rate: 100 / pick(r.rnd, START_TIME[0], START_TIME[1]), run: c.state === 'working' };
        if (c.state === 'working') r.next = Math.min(r.next, this._end(r.task));
        if (c.state === 'issue') this.issue = r;
        return r;
      });
      /* the picture at the start, as in the frame: the alert of the blocked robot is new, the note of the first
         ready robot is older ("1 min") */
      const blocked = this.robots.find((r) => r.state === 'issue'), docked = this.robots.find((r) => r.state === 'ready');
      if (this.auto && this.wide) {
        if (docked) this._note('ready', docked, -NOTE_NOW, true);
        if (blocked) this._note('route-blocked', blocked, 0, true);
      }
    }

    /* move the clock on by dt seconds; returns the state changes that happened */
    advance(dt) {
      const end = this.t + dt;
      for (let guard = 0; guard < 1e6; guard++) {
        let r = null;
        for (const q of this.robots) if (q.next <= end && (!r || q.next < r.next)) r = q;
        if (this.sysNext <= end && (!r || this.sysNext <= r.next)) { this.t = Math.max(this.t, this.sysNext); this._sys(); continue; }
        if (!r) break;
        this.t = Math.max(this.t, r.next);
        this._step(r);
      }
      this.t = end;
      this._settle(end);
      const ev = this.events; this.events = [];
      return ev;
    }

    /* progress of the robot's task now, 0-100, not rounded: it grows evenly with the clock */
    progress(r) {
      const k = r.task;
      if (!k) return 0;
      return k.run ? Math.min(100, k.p0 + (this.t - k.t0) * k.rate) : k.p0;
    }
    _end(k) { return k.t0 + (100 - k.p0) / k.rate; }   // the time a running task reaches 100 %

    batt(r) { return r.state === 'ready' ? Math.min(100, r.batt0 + Math.floor((this.t - r.since) / TRICKLE)) : r.batt; }
    paused(r) { return r.paused0 + Math.floor(this.t - r.since); }
    ago(r) { return r.ago0 + Math.floor((this.t - r.since) / AGO_STEP); }

    _step(r) {
      const t = this.t, rnd = r.rnd;
      if (r.state === 'working') {
        if (r.phase === 'done') { this._to(r, r.m.kind === 'delivery' && r.batt < 60 ? 'charging' : 'ready'); return; }
        const k = r.task, p = this.progress(r);
        if (r.m.kind === 'delivery') r.batt = Math.max(21, r.batt - (rnd() < 0.5 ? 3 : 4));
        else if ((r.drain += 0.4) >= 1) { r.drain -= 1; r.batt = Math.max(21, r.batt - 1); }
        if (p >= 100 - 1e-6) { k.p0 = 100; k.run = false; r.phase = 'done'; r.next = t + DONE_HOLD; return; }
        if (!this.issue && t >= this.issueFree && r !== this.lastIssue && p >= 20 && p <= 78) { k.p0 = p; k.run = false; this._to(r, 'issue'); return; }
        r.next = Math.min(t + pick(rnd, STEP[0], STEP[1]), this._end(k));
      } else if (r.state === 'issue') {
        if (r.phase !== 'press') { r.phase = 'press'; r.next = t + PRESS; } else this._to(r, 'working');
      } else if (r.state === 'ready') {
        if (r.phase === 'press') this._to(r, 'working');
        else if (this.batt(r) < 40) r.next = t + TRICKLE;          // stays on the dock a little longer
        else { r.phase = 'press'; r.next = t + PRESS; }
      } else {
        r.batt = Math.min(100, r.batt + r.chg);
        if (r.batt >= 100) this._to(r, 'ready'); else r.next = t + pick(rnd, STEP[0], STEP[1]);
      }
    }

    _to(r, state) {
      const t = this.t, rnd = r.rnd, from = r.state;
      if (from === 'ready') r.batt = this.batt(r);
      r.state = state; r.phase = ''; r.since = t;
      if (state === 'working' && from === 'issue') {            // the same task goes on
        this.issue = null; this.lastIssue = r; this.issueFree = t + pick(this.rnd, ISSUE_GAP[0], ISSUE_GAP[1]);
        this.counts.issues--; this.counts.working++;
        r.task.t0 = t; r.task.run = true;
        r.next = Math.min(t + pick(rnd, 1.6, 2.4) / TEMPO, this._end(r.task));
      } else if (state === 'working') {                         // a new task
        r.task = { title: this._title(r), total: Math.round(pick(rnd, 24, 40)), p0: 0, t0: t, rate: 100 / pick(rnd, TASK_TIME[0], TASK_TIME[1]), run: true };
        r.next = t + pick(rnd, 1.4, 2.2) / TEMPO;
      } else if (state === 'issue') {
        this.issue = r; this.counts.issues++; this.counts.working--;
        r.paused0 = 0; r.next = t + pick(rnd, ISSUE_HOLD[0], ISSUE_HOLD[1]);
      } else if (state === 'ready') {
        r.ago0 = from === 'charging' ? Math.max(1, r.agoDock + r.dockMin) : 1;
        r.batt0 = r.batt; r.next = t + pick(rnd, READY_HOLD[0], READY_HOLD[1]);
      } else {
        r.agoDock = 0; r.dockMin = chargeMin(r.batt); r.chg = Math.round(pick(rnd, 4, 6));
        r.next = t + pick(rnd, STEP[0], STEP[1]);
      }
      if (state === 'issue') this._auto('route-blocked', r);
      else if (state === 'ready') this._auto('ready', r);
      else if (state === 'working') this._auto(from === 'issue' ? 'no-incidents' : 'task-initiated', r);
      if (from === 'issue') for (const n of this.notes) if (n.r === r && n.kind === 'alert') n.end = Math.min(n.end, t + NOTE_CLOSE);
      this.events.push({ robot: r.key, state, from, index: r.i, id: r.m.id, name: r.m.name, time: +t.toFixed(2) });
    }

    /* the second line of a message: the robot it is about, with its place or its task. Only strings of the interface */
    details(type, r) {
      const m = r.m;
      if (type === 'synchronized') return 'All sites';
      if (type === 'ready') return `${m.name} · Docked · ${m.dock}`;
      if (type === 'task-initiated' && r.task) return `${m.name} · ${r.task.title}`;
      if (type === 'robot-to-robot') return `${m.name} · ${this.robots[(r.i + 1) % this.robots.length].m.name}`;
      return `${m.name} · ${m.place}`;
    }
    /* add a message (variant c). now: at the given time (an alert, a message the page asks for); otherwise it takes
       its turn, NOTE_GAP after the one before, and is dropped when the wait would be long */
    _note(type, r, t0, now, text) {
      const [kind, title] = NOTE_TYPES[type];
      if (!now) {
        const at = Math.max(t0, this.noteFree), wait = NOTE_WAIT[type];
        if (at - t0 > (wait === undefined ? NOTE_WAIT_MOST : wait)) return;
        t0 = at;
      }
      if (kind !== 'alert') this.noteFree = Math.max(this.noteFree, t0 + NOTE_GAP);
      this.notes.push({ id: ++this.noteId, type, kind, r, t0, end: t0 + NOTE_LIFE, title, details: text == null ? this.details(type, r) : text, on: false });
      if (this.notes.length > 16) this.notes.splice(0, this.notes.length - 16);
      if (now) this._settle(this.t);
    }
    /* every notification that has come on the screen by now takes its place, in the order they came: what no longer
       fits the two places ends there and then, so it never comes back when a newer one leaves early */
    _settle(until) {
      const due = this.notes.filter((n) => !n.on && n.t0 <= until).sort((a, b) => a.t0 - b.t0 || a.id - b.id);
      for (const n of due) {
        n.on = true;
        const live = this.notes.filter((m) => m.on && m.t0 <= n.t0 && n.t0 < m.end).sort(Sim.order);
        for (const m of live.slice(2)) m.end = n.t0;
      }
    }
    static order(a, b) { return (b.kind === 'alert') - (a.kind === 'alert') || b.t0 - a.t0 || b.id - a.id; }   // the alert first, then the newest
    /* a message of the demo itself: only in variant c and only while the automatic messages are on */
    _auto(type, r) { if (this.auto && this.wide) this._note(type, r, this.t, NOTE_TYPES[type][0] === 'alert'); }
    /* a system message: they take turns, each about the next robot */
    _sys() {
      this._auto(SYS_ORDER[this.sysAt++ % SYS_ORDER.length], this.robots[this.sysRobot++ % this.robots.length]);
      this.sysNext = this.t + pick(this.sysRnd, SYS_EVERY[0], SYS_EVERY[1]);
    }
    /* the notifications on the screen now, two at most: the alert first, then the newest */
    shown() {
      const t = this.t;
      return this.notes.filter((n) => n.t0 <= t && t < n.end).sort(Sim.order).slice(0, 2);
    }
    label(n) { return this.t - n.t0 < NOTE_NOW ? 'Now' : '1 min'; }

    /* the next title of the robot's list: first one that no other card is working on and that is not its last one,
       then one that no other card is working on, then any */
    _title(r) {
      const list = TASKS[r.m.kind], at = this.pool[r.m.kind], last = r.task && r.task.title;
      const busy = new Set(this.robots.filter((q) => q !== r && q.task && (q.state === 'working' || q.state === 'issue')).map((q) => q.task.title));
      const order = list.map((_, j) => (at + j) % list.length);
      let hit = order.find((k) => !busy.has(list[k]) && list[k] !== last);
      if (hit === undefined) hit = order.find((k) => !busy.has(list[k]));
      if (hit === undefined) hit = at;
      this.pool[r.m.kind] = (hit + 1) % list.length;
      return list[hit];
    }
  }

  /* ------------------------------------------------------------------ icons: SVG exports of the Figma layers.
     [layer width, layer height, viewBox, markup]; strokes hang over the layer box as they do in Figma. */
  const ICON = {
    'logo': [44, 44, '0 0 44 44', '<path d="M39.6094 8.81093C42.3664 12.486 44 17.0522 44 22C44 34.1502 34.1502 44 22 44C17.0522 44 12.486 42.3664 8.81093 39.6094L10.5641 37.8562C13.0372 35.3832 16.9037 35.1818 20.3769 35.5926C20.9091 35.6556 21.4508 35.688 22 35.688C29.5596 35.688 35.688 29.5596 35.688 22C35.688 21.4508 35.6556 20.9091 35.5926 20.3769C35.1818 16.9037 35.3832 13.0372 37.8562 10.5641L39.6094 8.81093ZM22 0C26.9477 6.97894e-06 31.5138 1.63351 35.1888 4.39031L33.4354 6.14366C30.9625 8.61663 27.0961 8.8181 23.623 8.40733C23.0908 8.34438 22.5492 8.312 22 8.31199C14.4404 8.312 8.31203 14.4404 8.31199 22C8.312 22.5492 8.34438 23.0908 8.40733 23.623C8.81811 27.0961 8.61663 30.9625 6.14367 33.4354L4.39004 35.1891C1.63323 31.5141 6.97811e-06 26.9477 0 22C3.65577e-05 9.84979 9.84978 9.14052e-06 22 0Z" fill="#191D32"/><path d="M22 0C26.9477 6.97894e-06 31.5138 1.63351 35.1888 4.39031L33.4354 6.14366C30.9625 8.61663 27.0961 8.8181 23.623 8.40733C23.0908 8.34438 22.5492 8.312 22 8.31199C14.4404 8.312 8.31203 14.4404 8.31199 22C8.312 22.5492 8.34438 23.0908 8.40733 23.623C8.81811 27.0961 8.61663 30.9625 6.14367 33.4354L4.39004 35.1891C1.63323 31.5141 6.97811e-06 26.9477 0 22C3.65577e-05 9.84979 9.84978 9.14052e-06 22 0Z" fill="#0D82FF"/>'],
    'dashboard': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="#F1F4F5"/><path d="M16.1973 20.2818C16.0625 19.9564 16.0625 19.5439 16.0625 18.7188C16.0625 17.8936 16.0625 17.4811 16.1973 17.1557C16.377 16.7217 16.7217 16.377 17.1557 16.1973C17.4811 16.0625 17.8936 16.0625 18.7188 16.0625C19.5439 16.0625 19.9564 16.0625 20.2818 16.1973C20.7158 16.377 21.0605 16.7217 21.2402 17.1557C21.375 17.4811 21.375 17.8936 21.375 18.7188C21.375 19.5439 21.375 19.9564 21.2402 20.2818C21.0605 20.7158 20.7158 21.0605 20.2818 21.2402C19.9564 21.375 19.5439 21.375 18.7188 21.375C17.8936 21.375 17.4811 21.375 17.1557 21.2402C16.7217 21.0605 16.377 20.7158 16.1973 20.2818Z" stroke="#52616F" stroke-width="1.41667" stroke-linecap="square" stroke-linejoin="round"/><path d="M16.1973 12.8443C16.0625 12.5189 16.0625 12.1064 16.0625 11.2812C16.0625 10.4561 16.0625 10.0436 16.1973 9.71816C16.377 9.28426 16.7217 8.93953 17.1557 8.7598C17.4811 8.625 17.8936 8.625 18.7188 8.625C19.5439 8.625 19.9564 8.625 20.2818 8.7598C20.7158 8.93953 21.0605 9.28426 21.2402 9.71816C21.375 10.0436 21.375 10.4561 21.375 11.2812C21.375 12.1064 21.375 12.5189 21.2402 12.8443C21.0605 13.2782 20.7158 13.623 20.2818 13.8027C19.9564 13.9375 19.5439 13.9375 18.7188 13.9375C17.8936 13.9375 17.4811 13.9375 17.1557 13.8027C16.7217 13.623 16.377 13.2782 16.1973 12.8443Z" stroke="#52616F" stroke-width="1.41667" stroke-linecap="square" stroke-linejoin="round"/><path d="M8.7598 20.2818C8.625 19.9564 8.625 19.5439 8.625 18.7188C8.625 17.8936 8.625 17.4811 8.7598 17.1557C8.93953 16.7217 9.28426 16.377 9.71816 16.1973C10.0436 16.0625 10.4561 16.0625 11.2812 16.0625C12.1064 16.0625 12.5189 16.0625 12.8443 16.1973C13.2782 16.377 13.623 16.7217 13.8027 17.1557C13.9375 17.4811 13.9375 17.8936 13.9375 18.7188C13.9375 19.5439 13.9375 19.9564 13.8027 20.2818C13.623 20.7158 13.2782 21.0605 12.8443 21.2402C12.5189 21.375 12.1064 21.375 11.2812 21.375C10.4561 21.375 10.0436 21.375 9.71816 21.2402C9.28426 21.0605 8.93953 20.7158 8.7598 20.2818Z" stroke="#52616F" stroke-width="1.41667" stroke-linecap="square" stroke-linejoin="round"/><path d="M8.7598 12.8443C8.625 12.5189 8.625 12.1064 8.625 11.2812C8.625 10.4561 8.625 10.0436 8.7598 9.71816C8.93953 9.28426 9.28426 8.93953 9.71816 8.7598C10.0436 8.625 10.4561 8.625 11.2812 8.625C12.1064 8.625 12.5189 8.625 12.8443 8.7598C13.2782 8.93953 13.623 9.28426 13.8027 9.71816C13.9375 10.0436 13.9375 10.4561 13.9375 11.2812C13.9375 12.1064 13.9375 12.5189 13.8027 12.8443C13.623 13.2782 13.2782 13.623 12.8443 13.8027C12.5189 13.9375 12.1064 13.9375 11.2812 13.9375C10.4561 13.9375 10.0436 13.9375 9.71816 13.8027C9.28426 13.623 8.93953 13.2782 8.7598 12.8443Z" stroke="#52616F" stroke-width="1.41667" stroke-linecap="square" stroke-linejoin="round"/>'],
    'bot': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="#CDEAFF"/><path d="M9 16.5C9 14.3933 9 13.34 9.50559 12.5833C9.72447 12.2557 10.0057 11.9745 10.3333 11.7556C11.09 11.25 12.1433 11.25 14.25 11.25H15.75C17.8567 11.25 18.9101 11.25 19.6667 11.7556C19.9943 11.9745 20.2755 12.2557 20.4944 12.5833C21 13.34 21 14.3933 21 16.5M9 16.5C9 18.6067 9 19.6601 9.50559 20.4167C9.72447 20.7443 10.0057 21.0255 10.3333 21.2444C11.09 21.75 12.1433 21.75 14.25 21.75H15.75C17.8567 21.75 18.9101 21.75 19.6667 21.2444C19.9943 21.0255 20.2755 20.7443 20.4944 20.4167C21 19.6601 21 18.6067 21 16.5M9 16.5H7.5M21 16.5H22.5M13.5 18.75H16.5M17.25 14.25V15.75M12.75 14.25V15.75M15 11.25C15 9.83579 15 9.12868 14.5606 8.68934C14.1213 8.25 13.4142 8.25 12 8.25" stroke="#149BFF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'],
    'location': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="#F1F4F5"/><path d="M16.1449 21.635C15.8378 21.9225 15.4271 22.0833 14.9998 22.0833C14.5725 22.0833 14.1619 21.9225 13.8547 21.635C11.0416 18.9851 7.27165 16.0249 9.11013 11.7273C10.1042 9.40358 12.4903 7.91667 14.9998 7.91667C17.5093 7.91667 19.8954 9.40358 20.8895 11.7273C22.7257 16.0195 18.965 18.9942 16.1449 21.635Z" stroke="#53616F" stroke-width="1.41667"/><path d="M17.4782 14.2917C17.4782 15.6609 16.3682 16.7708 14.999 16.7708C13.6298 16.7708 12.5199 15.6609 12.5199 14.2917C12.5199 12.9225 13.6298 11.8125 14.999 11.8125C16.3682 11.8125 17.4782 12.9225 17.4782 14.2917Z" stroke="#53616F" stroke-width="1.41667"/>'],
    'pie': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="#F1F4F5"/><path d="M22.0837 15.3549C22.0837 14.9637 21.7665 14.6465 21.3753 14.6465C20.9841 14.6465 20.667 14.9637 20.667 15.3549H21.3753H22.0837ZM14.6462 9.334C15.0374 9.334 15.3545 9.01687 15.3545 8.62567C15.3545 8.23447 15.0374 7.91733 14.6462 7.91733V8.62567V9.334ZM16.2078 11.7308L16.8793 11.956L16.8793 11.9559L16.2078 11.7308ZM16.8282 9.88031L16.1566 9.65511L16.1566 9.65514L16.8282 9.88031ZM19.8099 8.70895L19.3772 9.26977L19.3772 9.26978L19.8099 8.70895ZM21.2907 10.1897L21.8515 9.75702L21.8515 9.75699L21.2907 10.1897ZM20.1193 13.1714L20.3445 13.843L20.3445 13.843L20.1193 13.1714ZM18.2689 13.7919L18.0437 13.1203L18.0437 13.1203L18.2689 13.7919ZM15.884 14.1156L15.3831 14.6165L15.3832 14.6166L15.884 14.1156ZM21.3753 15.3549H20.667C20.667 18.6801 17.9714 21.3757 14.6462 21.3757V22.084V22.7924C18.7538 22.7924 22.0837 19.4625 22.0837 15.3549H21.3753ZM14.6462 22.084V21.3757C11.3209 21.3757 8.62533 18.6801 8.62533 15.3549H7.91699H7.20866C7.20866 19.4625 10.5385 22.7924 14.6462 22.7924V22.084ZM7.91699 15.3549H8.62533C8.62533 12.0296 11.3209 9.334 14.6462 9.334V8.62567V7.91733C10.5385 7.91733 7.20866 11.2472 7.20866 15.3549H7.91699ZM16.2078 11.7308L16.8793 11.9559L17.4998 10.1055L16.8282 9.88031L16.1566 9.65514L15.5362 11.5056L16.2078 11.7308ZM16.8282 9.88031L17.4998 10.1055C17.7016 9.50345 17.8248 9.14472 17.9582 8.9035C18.0679 8.70509 18.1383 8.66986 18.2163 8.64614L18.0103 7.96842L17.8043 7.2907C17.2799 7.45008 16.9525 7.79453 16.7183 8.21815C16.5078 8.59897 16.3412 9.10464 16.1566 9.65511L16.8282 9.88031ZM18.0103 7.96842L18.2163 8.64614C18.3301 8.61156 18.3984 8.61484 18.5319 8.67848C18.7228 8.76951 18.9542 8.94338 19.3772 9.26977L19.8099 8.70895L20.2426 8.14814C19.8675 7.85877 19.5004 7.57083 19.1416 7.39975C18.7254 7.2013 18.293 7.14218 17.8043 7.2907L18.0103 7.96842ZM19.8099 8.70895L19.3772 9.26978C19.884 9.66073 20.3389 10.1157 20.7299 10.6224L21.2907 10.1897L21.8515 9.75699C21.3864 9.15425 20.8454 8.6132 20.2426 8.14813L19.8099 8.70895ZM21.2907 10.1897L20.7299 10.6224C21.0562 11.0454 21.2301 11.2768 21.3211 11.4677C21.3848 11.6012 21.388 11.6695 21.3535 11.7833L22.0312 11.9893L22.7089 12.1953C22.8574 11.7066 22.7983 11.2742 22.5999 10.858C22.4288 10.4993 22.1409 10.1321 21.8515 9.75702L21.2907 10.1897ZM22.0312 11.9893L21.3535 11.7833C21.3297 11.8613 21.2945 11.9317 21.0961 12.0414C20.8549 12.1747 20.4962 12.2979 19.8941 12.4998L20.1193 13.1714L20.3445 13.843C20.895 13.6584 21.4006 13.4918 21.7815 13.2813C22.2051 13.0471 22.5495 12.7197 22.7089 12.1953L22.0312 11.9893ZM20.1193 13.1714L19.8941 12.4998L18.0437 13.1203L18.2689 13.7919L18.494 14.4634L20.3445 13.843L20.1193 13.1714ZM18.2689 13.7919L18.0437 13.1203C17.3447 13.3547 16.8968 13.5029 16.5776 13.5603C16.2529 13.6187 16.3062 13.5361 16.3848 13.6147L15.884 14.1156L15.3832 14.6166C15.8183 15.0516 16.3878 15.0338 16.8284 14.9546C17.2745 14.8744 17.8408 14.6825 18.4941 14.4634L18.2689 13.7919ZM15.884 14.1156L16.3849 13.6148C16.4635 13.6934 16.3809 13.7467 16.4393 13.422C16.4967 13.1028 16.6449 12.655 16.8793 11.956L16.2078 11.7308L15.5362 11.5056C15.3171 12.1588 15.1252 12.7252 15.045 13.1712C14.9658 13.6118 14.948 14.1813 15.3831 14.6165L15.884 14.1156Z" fill="#53616F"/>'],
    'aichat': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="#F1F4F5"/><path d="M11.8128 17.125L13.1175 13.211C13.1844 13.0103 13.3721 12.875 13.5837 12.875C13.7952 12.875 13.9829 13.0103 14.0498 13.211L15.3545 17.125M17.4795 12.875V17.125M12.5212 15.7083H14.6462M16.5378 21.2974C19.5008 21.1005 21.861 18.7068 22.0552 15.7019C22.0931 15.1138 22.0931 14.5048 22.0552 13.9167C21.861 10.9118 19.5008 8.51813 16.5378 8.32117C15.527 8.25398 14.4716 8.25412 13.4628 8.32117C10.4998 8.51813 8.1397 10.9118 7.94549 13.9167C7.90749 14.5048 7.90749 15.1138 7.94549 15.7019C8.01623 16.7963 8.50025 17.8097 9.07009 18.6653C9.40096 19.2644 9.1826 20.012 8.83797 20.6651C8.58949 21.136 8.46525 21.3715 8.565 21.5415C8.66476 21.7116 8.88759 21.717 9.33325 21.7279C10.2146 21.7493 10.8089 21.4994 11.2806 21.1516C11.5482 20.9543 11.682 20.8556 11.7742 20.8443C11.8664 20.833 12.0478 20.9077 12.4107 21.0572C12.7368 21.1915 13.1154 21.2743 13.4628 21.2974C14.4716 21.3645 15.527 21.3647 16.5378 21.2974Z" stroke="#52616F" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
    'assistant': [28, 28, '0 0 28 28', '<rect width="28" height="28" rx="14" fill="white"/><path d="M10.8128 16.125L12.1175 12.211C12.1844 12.0103 12.3721 11.875 12.5837 11.875C12.7952 11.875 12.9829 12.0103 13.0498 12.211L14.3545 16.125M16.4795 11.875V16.125M11.5212 14.7083H13.6462M15.5378 20.2974C18.5008 20.1005 20.861 17.7068 21.0552 14.7019C21.0931 14.1138 21.0931 13.5048 21.0552 12.9167C20.861 9.91175 18.5008 7.51811 15.5378 7.32115C14.527 7.25396 13.4716 7.2541 12.4628 7.32115C9.49985 7.51811 7.1397 9.91175 6.94549 12.9167C6.90749 13.5048 6.90749 14.1138 6.94549 14.7019C7.01623 15.7963 7.50025 16.8097 8.07009 17.6653C8.40096 18.2644 8.1826 19.012 7.83797 19.6651C7.58949 20.136 7.46525 20.3714 7.565 20.5415C7.66476 20.7116 7.88759 20.717 8.33325 20.7279C9.21459 20.7493 9.80889 20.4994 10.2806 20.1516C10.5482 19.9543 10.682 19.8556 10.7742 19.8443C10.8664 19.833 11.0478 19.9077 11.4107 20.0571C11.7368 20.1914 12.1154 20.2743 12.4628 20.2974C13.4716 20.3645 14.527 20.3646 15.5378 20.2974Z" stroke="#149BFF" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
    'batt-med': [11.667, 7, '0.583 0.5833 11.667 7', '<path d="M10.4997 2.625L11.0989 2.72487C11.4963 2.79111 11.695 2.82422 11.8458 2.92058C11.9941 3.01531 12.1104 3.15257 12.1794 3.31444C12.2497 3.479 12.2497 3.68042 12.2497 4.08333C12.2497 4.48624 12.2497 4.68767 12.1794 4.85223C12.1104 5.0141 11.9941 5.15136 11.8458 5.24609C11.695 5.34246 11.4963 5.37559 11.0989 5.4418L10.4997 5.54167M2.91634 2.91667V5.25M4.66634 2.91667V5.25M0.583008 4.08333C0.583008 2.43342 0.583008 1.60846 1.09557 1.0959C1.60813 0.583335 2.43309 0.583335 4.08301 0.583335H6.99967C8.64957 0.583335 9.47452 0.583335 9.9871 1.0959C10.4997 1.60846 10.4997 2.43342 10.4997 4.08333C10.4997 5.73323 10.4997 6.55818 9.9871 7.07076C9.47452 7.58333 8.64957 7.58333 6.99967 7.58333H4.08301C2.43309 7.58333 1.60813 7.58333 1.09557 7.07076C0.583008 6.55818 0.583008 5.73323 0.583008 4.08333Z" stroke="#667683" stroke-width="1.16667" stroke-linecap="round"/>'],
    'batt-full': [11.667, 7, '0.583 0.5833 11.667 7', '<path d="M10.4997 2.62498L11.0989 2.72485C11.4963 2.79108 11.695 2.8242 11.8458 2.92055C11.9941 3.01529 12.1104 3.15255 12.1794 3.31442C12.2497 3.47898 12.2497 3.6804 12.2497 4.08331C12.2497 4.48621 12.2497 4.68765 12.1794 4.8522C12.1104 5.01408 11.9941 5.15134 11.8458 5.24607C11.695 5.34244 11.4963 5.37557 11.0989 5.44178L10.4997 5.54165M2.91634 2.91665V5.24998M4.66634 2.91665V5.24998M6.41634 2.91665V5.24998M8.16634 2.91665V5.24998M0.583008 4.08331C0.583008 2.4334 0.583008 1.60844 1.09557 1.09588C1.60813 0.583313 2.43309 0.583313 4.08301 0.583313H6.99967C8.64957 0.583313 9.47452 0.583313 9.9871 1.09588C10.4997 1.60844 10.4997 2.4334 10.4997 4.08331C10.4997 5.73321 10.4997 6.55816 9.9871 7.07074C9.47452 7.58331 8.64957 7.58331 6.99967 7.58331H4.08301C2.43309 7.58331 1.60813 7.58331 1.09557 7.07074C0.583008 6.55816 0.583008 5.73321 0.583008 4.08331Z" stroke="#667683" stroke-width="1.16667" stroke-linecap="round"/>'],
    'batt-charge': [13.333, 8, '0 0.6667 13.333 8', '<path d="M11.3333 2.99999L12.0181 3.11412C12.4723 3.18982 12.6994 3.22767 12.8717 3.33779C13.0412 3.44606 13.1741 3.60292 13.2531 3.78792C13.3333 3.97599 13.3333 4.20619 13.3333 4.66665C13.3333 5.12711 13.3333 5.35732 13.2531 5.54539C13.1741 5.73039 13.0412 5.88726 12.8717 5.99552C12.6994 6.10566 12.4723 6.14352 12.0181 6.21919L11.3333 6.33332M2.66667 3.33332V5.99999M4.66667 3.33332V5.99999M0 4.66666C0 2.78104 0 1.83823 0.585787 1.25244C1.17157 0.666657 2.11438 0.666656 4 0.666656H7.33333C9.21893 0.666656 10.1617 0.666657 10.7475 1.25244C11.3333 1.83823 11.3333 2.78104 11.3333 4.66666C11.3333 6.55226 11.3333 7.49506 10.7475 8.08086C10.1617 8.66666 9.21893 8.66666 7.33333 8.66666H4C2.11438 8.66666 1.17157 8.66666 0.585787 8.08086C0 7.49506 0 6.55226 0 4.66666Z" stroke="#7987AC" stroke-width="1.33333" stroke-linecap="round"/>'],
    'wifi': [27, 27, '0 0 27 27', '<rect width="27" height="27" rx="13.5" fill="#EEF6F9"/><path d="M10.8441 15.2708C12.2607 13.8542 14.7399 13.8542 16.1566 15.2708M18.1045 13.1458C15.4358 10.7847 11.7295 10.7847 8.89616 13.1458M6.41699 11.0208C10.8907 7.24307 16.11 7.24307 20.5837 11.0208M14.5628 17.75C14.5628 18.3368 14.0871 18.8125 13.5003 18.8125C12.9135 18.8125 12.4378 18.3368 12.4378 17.75C12.4378 17.1632 12.9135 16.6875 13.5003 16.6875C14.0871 16.6875 14.5628 17.1632 14.5628 17.75Z" stroke="#00DA95" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
    'more': [30, 30, '0 0 30 30', '<rect width="30" height="30" rx="15" fill="white" fill-opacity="0.84"/><path d="M10.7503 15V14.6458M19.2503 15V14.6458M15.0003 15V14.6458M11.4587 15C11.4587 14.6088 11.1415 14.2917 10.7503 14.2917C10.3591 14.2917 10.042 14.6088 10.042 15C10.042 15.3912 10.3591 15.7083 10.7503 15.7083C11.1415 15.7083 11.4587 15.3912 11.4587 15ZM19.9587 15C19.9587 14.6088 19.6415 14.2917 19.2503 14.2917C18.8591 14.2917 18.542 14.6088 18.542 15C18.542 15.3912 18.8591 15.7083 19.2503 15.7083C19.6415 15.7083 19.9587 15.3912 19.9587 15ZM15.7087 15C15.7087 14.6088 15.3915 14.2917 15.0003 14.2917C14.6091 14.2917 14.292 14.6088 14.292 15C14.292 15.3912 14.6091 15.7083 15.0003 15.7083C15.3915 15.7083 15.7087 15.3912 15.7087 15Z" stroke="#60707D" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
    'pin': [11.251, 12.5, '0.625 0.625 11.251 12.5', '<path d="M7.26106 12.7294C6.99006 12.9831 6.62775 13.125 6.25069 13.125C5.87362 13.125 5.51138 12.9831 5.24031 12.7294C2.75814 10.3913 -0.568275 7.77931 1.05392 3.98729C1.93102 1.93698 4.03646 0.625 6.25069 0.625C8.46494 0.625 10.5704 1.93698 11.4475 3.98729C13.0676 7.77456 9.74937 10.3993 7.26106 12.7294Z" stroke="#1D1E1C" stroke-width="1.25"/><path d="M8.4375 6.25C8.4375 7.45812 7.45812 8.4375 6.25 8.4375C5.04188 8.4375 4.0625 7.45812 4.0625 6.25C4.0625 5.04188 5.04188 4.0625 6.25 4.0625C7.45812 4.0625 8.4375 5.04188 8.4375 6.25Z" stroke="#1D1E1C" stroke-width="1.25"/>'],
    'alert': [14.167, 12.75, '0 0.7083 14.167 12.75', '<path d="M7.08334 4.95834V7.79168M7.17188 10.4479H7.08334M8.44674 13.4583H5.71994C2.44004 13.4583 0.800101 13.4583 0.195758 12.3915C-0.408585 11.3248 0.430216 9.91058 2.10782 7.08228L3.47124 4.78362C5.08271 2.06677 5.88845 0.708344 7.08334 0.708344C8.27822 0.708344 9.08395 2.06676 10.6954 4.78361L12.0589 7.08228C13.7364 9.91058 14.5752 11.3248 13.9709 12.3915C13.3665 13.4583 11.7266 13.4583 8.44674 13.4583ZM7.26042 10.4479C7.26042 10.5457 7.18116 10.625 7.08334 10.625C6.98552 10.625 6.90625 10.5457 6.90625 10.4479C6.90625 10.3501 6.98552 10.2708 7.08334 10.2708C7.18116 10.2708 7.26042 10.3501 7.26042 10.4479Z" stroke="#D99049" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
    'clock': [10.833, 10.833, '0 0.5417 10.833 10.833', '<path d="M5.95833 3.79166C5.95833 3.4925 5.71582 3.24999 5.41667 3.24999C5.11751 3.24999 4.875 3.4925 4.875 3.79166H5.41667H5.95833ZM5.41667 5.95832H4.875C4.875 6.10198 4.93207 6.23976 5.03365 6.34134L5.41667 5.95832ZM6.11698 7.42467C6.32852 7.63621 6.67148 7.63621 6.88302 7.42467C7.09455 7.21314 7.09455 6.87017 6.88302 6.65864L6.5 7.04166L6.11698 7.42467ZM10.8333 5.95832H10.2917C10.2917 8.65071 8.10906 10.8333 5.41667 10.8333V11.375V11.9167C8.70736 11.9167 11.375 9.24902 11.375 5.95832H10.8333ZM5.41667 11.375V10.8333C2.72428 10.8333 0.541667 8.65071 0.541667 5.95832H0H-0.541667C-0.541667 9.24902 2.12597 11.9167 5.41667 11.9167V11.375ZM0 5.95832H0.541667C0.541667 3.26593 2.72428 1.08332 5.41667 1.08332V0.541656V-1.01924e-05C2.12597 -1.01924e-05 -0.541667 2.66763 -0.541667 5.95832H0ZM5.41667 0.541656V1.08332C8.10906 1.08332 10.2917 3.26593 10.2917 5.95832H10.8333H11.375C11.375 2.66763 8.70736 -1.01924e-05 5.41667 -1.01924e-05V0.541656ZM5.41667 3.79166H4.875V5.95832H5.41667H5.95833V3.79166H5.41667ZM5.41667 5.95832L5.03365 6.34134L6.11698 7.42467L6.5 7.04166L6.88302 6.65864L5.79968 5.57531L5.41667 5.95832Z" fill="#D99049"/>'],
    'check': [14.167, 14.167, '0 0 14.167 14.167', '<path d="M14.1667 7.08333C14.1667 3.17131 10.9953 0 7.08333 0C3.17131 0 0 3.17131 0 7.08333C0 10.9953 3.17131 14.1667 7.08333 14.1667C10.9953 14.1667 14.1667 10.9953 14.1667 7.08333ZM4.25 7.4375L6.02083 9.20833L9.91667 4.95833" stroke="#24A383" stroke-width="1.41667" stroke-linecap="round" stroke-linejoin="round"/>'],
  };
  /* icons of the wide frame (variant c): the vector layers of Figma frame 1030:4588, coordinates to two decimals.
     Navigation icons take the text colour of their item. */
  const WICON = {
    'logo': '<svg class="i" width="152" height="61.17" viewBox="0 0 152 61.17" fill="none" aria-hidden="true"><path d="M142.64 61.17C141.76 61.17 140.91 61.05 140.08 60.8C139.25 60.54 138.55 60.18 137.98 59.71L139.08 57.99C139.36 58.24 139.7 58.47 140.09 58.65C140.48 58.84 140.89 58.98 141.33 59.09C141.77 59.19 142.21 59.24 142.64 59.24C143.37 59.24 143.96 59.1 144.42 58.83C144.87 58.56 145.1 58.17 145.1 57.66C145.1 57.26 144.94 56.92 144.62 56.65C144.31 56.38 143.73 56.12 142.89 55.89L141.7 55.55C140.51 55.21 139.65 54.76 139.11 54.19C138.58 53.62 138.32 52.93 138.32 52.1C138.32 51.56 138.43 51.06 138.65 50.62C138.87 50.17 139.18 49.78 139.58 49.46C139.99 49.13 140.47 48.88 141.02 48.7C141.57 48.53 142.18 48.44 142.83 48.44C143.68 48.44 144.48 48.57 145.21 48.82C145.94 49.06 146.54 49.4 147.01 49.82L145.88 51.49C145.64 51.26 145.35 51.06 145.02 50.89C144.69 50.73 144.33 50.6 143.94 50.51C143.56 50.42 143.17 50.37 142.78 50.37C142.32 50.37 141.92 50.44 141.58 50.56C141.24 50.69 140.97 50.87 140.78 51.11C140.59 51.35 140.49 51.64 140.49 51.99C140.49 52.24 140.55 52.45 140.68 52.64C140.81 52.83 141.04 53 141.36 53.15C141.68 53.31 142.12 53.47 142.69 53.63L143.93 54C145.1 54.34 145.95 54.79 146.48 55.33C147.02 55.86 147.29 56.56 147.29 57.42C147.29 58.16 147.1 58.81 146.73 59.38C146.35 59.94 145.82 60.38 145.12 60.7C144.43 61.02 143.6 61.17 142.64 61.17Z" fill="#071426"/><path d="M129.7 61.17C128.43 61.17 127.32 60.91 126.37 60.39C125.42 59.86 124.67 59.13 124.14 58.18C123.61 57.23 123.35 56.11 123.35 54.82C123.35 53.88 123.5 53.03 123.81 52.26C124.13 51.48 124.57 50.8 125.14 50.23C125.71 49.66 126.39 49.21 127.16 48.91C127.94 48.59 128.8 48.43 129.73 48.43C130.69 48.43 131.51 48.56 132.19 48.8C132.87 49.04 133.47 49.38 134 49.82L132.84 51.68C132.47 51.33 132.03 51.06 131.53 50.89C131.04 50.72 130.49 50.63 129.89 50.63C129.24 50.63 128.66 50.73 128.15 50.92C127.64 51.11 127.2 51.39 126.84 51.76C126.48 52.12 126.2 52.56 126.01 53.07C125.82 53.58 125.72 54.16 125.72 54.8C125.72 55.67 125.89 56.42 126.24 57.05C126.58 57.66 127.07 58.14 127.7 58.47C128.34 58.8 129.09 58.97 129.96 58.97C130.55 58.97 131.12 58.88 131.68 58.7C132.25 58.52 132.78 58.23 133.28 57.83L134.33 59.74C133.74 60.2 133.07 60.55 132.3 60.8C131.54 61.05 130.67 61.17 129.7 61.17Z" fill="#071426"/><path d="M116.49 60.91V48.7H118.76V60.91H116.49Z" fill="#071426"/><path d="M106.6 60.91V50.77H103.22V48.7H112.25V50.77H108.87V60.91H106.6Z" fill="#071426"/><path d="M93.82 61.17C92.9 61.17 92.04 61.01 91.25 60.69C90.46 60.37 89.78 59.92 89.2 59.34C88.62 58.77 88.17 58.09 87.85 57.32C87.53 56.54 87.37 55.71 87.37 54.8C87.37 53.9 87.53 53.06 87.85 52.28C88.17 51.51 88.62 50.83 89.2 50.26C89.78 49.68 90.46 49.23 91.25 48.91C92.04 48.59 92.9 48.43 93.82 48.43C94.74 48.43 95.6 48.6 96.38 48.92C97.17 49.25 97.85 49.7 98.43 50.28C99.01 50.87 99.47 51.54 99.79 52.32C100.12 53.08 100.28 53.91 100.28 54.8C100.28 55.71 100.12 56.54 99.79 57.32C99.47 58.09 99.01 58.77 98.43 59.34C97.85 59.92 97.17 60.37 96.38 60.69C95.6 61.01 94.74 61.17 93.82 61.17ZM93.82 59.04C94.4 59.04 94.94 58.94 95.43 58.74C95.93 58.54 96.36 58.25 96.73 57.88C97.1 57.51 97.39 57.07 97.59 56.55C97.8 56.03 97.91 55.44 97.91 54.8C97.91 53.95 97.73 53.2 97.37 52.57C97.01 51.94 96.52 51.44 95.9 51.1C95.28 50.75 94.59 50.57 93.82 50.57C93.24 50.57 92.7 50.67 92.21 50.87C91.72 51.07 91.28 51.35 90.91 51.72C90.54 52.1 90.26 52.54 90.05 53.06C89.84 53.58 89.74 54.16 89.74 54.8C89.74 55.66 89.92 56.4 90.27 57.04C90.63 57.67 91.12 58.16 91.74 58.51C92.36 58.86 93.05 59.04 93.82 59.04Z" fill="#071426"/><path d="M74.66 60.91V48.7H79.03C80.23 48.7 81.19 48.96 81.91 49.48C82.65 50 83.01 50.77 83.01 51.78C83.01 52.16 82.93 52.52 82.75 52.86C82.58 53.2 82.35 53.49 82.07 53.75C81.79 54 81.49 54.19 81.18 54.32C81.84 54.53 82.39 54.91 82.82 55.45C83.25 55.99 83.47 56.65 83.47 57.43C83.47 58.12 83.29 58.72 82.94 59.25C82.6 59.77 82.11 60.18 81.47 60.48C80.83 60.77 80.07 60.91 79.2 60.91H74.66ZM76.93 59.18H78.84C79.6 59.18 80.17 59.02 80.55 58.72C80.93 58.41 81.12 57.95 81.12 57.34C81.12 56.74 80.93 56.28 80.55 55.96C80.18 55.64 79.61 55.48 78.85 55.48H76.93V59.18ZM76.93 53.84H78.7C79.13 53.84 79.5 53.77 79.81 53.63C80.12 53.5 80.37 53.29 80.54 53.03C80.72 52.77 80.8 52.45 80.8 52.08C80.8 51.55 80.62 51.14 80.25 50.86C79.88 50.57 79.35 50.43 78.67 50.43H76.93V53.84Z" fill="#071426"/><path d="M63.62 61.17C62.7 61.17 61.84 61.01 61.05 60.69C60.26 60.37 59.58 59.92 59 59.34C58.42 58.77 57.97 58.09 57.65 57.32C57.33 56.54 57.17 55.71 57.17 54.8C57.17 53.9 57.33 53.06 57.65 52.28C57.97 51.51 58.42 50.83 59 50.26C59.58 49.68 60.26 49.23 61.05 48.91C61.84 48.59 62.7 48.43 63.62 48.43C64.54 48.43 65.39 48.6 66.18 48.92C66.96 49.25 67.65 49.7 68.23 50.28C68.81 50.87 69.27 51.54 69.59 52.32C69.92 53.08 70.08 53.91 70.08 54.8C70.08 55.71 69.92 56.54 69.59 57.32C69.27 58.09 68.81 58.77 68.23 59.34C67.65 59.92 66.96 60.37 66.18 60.69C65.39 61.01 64.54 61.17 63.62 61.17ZM63.62 59.04C64.2 59.04 64.73 58.94 65.23 58.74C65.73 58.54 66.16 58.25 66.53 57.88C66.9 57.51 67.19 57.07 67.39 56.55C67.6 56.03 67.71 55.44 67.71 54.8C67.71 53.95 67.53 53.2 67.17 52.57C66.8 51.94 66.32 51.44 65.7 51.1C65.08 50.75 64.39 50.57 63.62 50.57C63.04 50.57 62.5 50.67 62.01 50.87C61.51 51.07 61.08 51.35 60.71 51.72C60.34 52.1 60.05 52.54 59.84 53.06C59.64 53.58 59.54 54.16 59.54 54.8C59.54 55.66 59.72 56.4 60.07 57.04C60.43 57.67 60.92 58.16 61.54 58.51C62.15 58.86 62.85 59.04 63.62 59.04Z" fill="#071426"/><path d="M44.1 60.91V48.7H48.83C49.7 48.7 50.45 48.84 51.09 49.14C51.73 49.43 52.22 49.85 52.57 50.4C52.92 50.94 53.1 51.6 53.1 52.35C53.1 52.96 52.97 53.49 52.72 53.95C52.47 54.41 52.13 54.79 51.68 55.09C51.25 55.39 50.74 55.61 50.17 55.73L53.72 60.91H50.99L47.84 56.13H46.37V60.91H44.1ZM46.37 54.27H48.5C49.23 54.27 49.79 54.12 50.2 53.82C50.61 53.51 50.81 53.06 50.81 52.47C50.81 51.86 50.63 51.4 50.25 51.08C49.88 50.76 49.33 50.6 48.61 50.6H46.37V54.27Z" fill="#071426"/><path d="M123.34 38.04L116.48 15.48H122.85L126.87 30.54L131.43 15.48H137.53L141.88 30.54L145.9 15.48H152L145.14 38.04H138.6L134.35 23.52L129.89 38.04H123.34Z" fill="#071426"/><path d="M100.47 38.71C98.95 38.71 97.59 38.42 96.4 37.84C95.21 37.26 94.27 36.43 93.59 35.36C92.9 34.28 92.56 32.98 92.56 31.48C92.56 30.19 92.88 29.06 93.52 28.06C94.16 27.06 95.13 26.24 96.42 25.6C97.74 24.95 99.39 24.51 101.38 24.28C103.39 24.04 105.76 24.06 108.49 24.33L108.55 28.48C106.93 28.21 105.49 28.09 104.24 28.1C103.01 28.12 101.96 28.24 101.12 28.48C100.28 28.72 99.65 29.07 99.22 29.53C98.79 29.98 98.57 30.52 98.57 31.16C98.57 32.04 98.9 32.72 99.55 33.2C100.21 33.66 101.09 33.89 102.21 33.89C103.18 33.89 104.05 33.72 104.82 33.37C105.6 33.03 106.22 32.53 106.68 31.88C107.14 31.22 107.37 30.43 107.37 29.49V24.08C107.37 23.2 107.18 22.44 106.81 21.78C106.45 21.11 105.89 20.6 105.11 20.24C104.34 19.87 103.33 19.68 102.08 19.68C100.92 19.68 99.75 19.86 98.59 20.22C97.44 20.56 96.4 21.09 95.44 21.8L93.72 17.25C95.17 16.32 96.7 15.65 98.32 15.24C99.95 14.8 101.53 14.59 103.08 14.59C105.2 14.59 107.04 14.92 108.62 15.59C110.2 16.26 111.42 17.3 112.28 18.7C113.16 20.08 113.6 21.85 113.6 23.99V38.04H107.93V35.56C107.18 36.58 106.16 37.36 104.87 37.91C103.57 38.44 102.11 38.71 100.47 38.71Z" fill="#071426"/><path d="M75.1 38.04L66.97 15.48H74L79.28 32.41H78.49L83.65 15.48H90.53L82.65 38.04H75.1Z" fill="#071426"/><path d="M56.82 38.04V15.48H63.35V38.04H56.82ZM60.09 11.45C59.13 11.45 58.31 11.15 57.62 10.57C56.93 9.97 56.58 9.17 56.58 8.18C56.58 7.17 56.93 6.38 57.62 5.79C58.31 5.19 59.13 4.89 60.09 4.89C61.04 4.89 61.86 5.19 62.55 5.79C63.24 6.38 63.59 7.17 63.59 8.18C63.59 9.17 63.24 9.97 62.55 10.57C61.86 11.15 61.04 11.45 60.09 11.45Z" fill="#071426"/><path d="M43.95 38.04V5.88H50.48V38.04H43.95Z" fill="#071426"/><path d="M34.56 7.69C36.97 10.89 38.39 14.88 38.39 19.2C38.39 29.8 29.8 38.39 19.2 38.39C14.88 38.39 10.89 36.97 7.69 34.56L9.51 32.74C11.5 30.75 14.59 30.57 17.37 31C17.96 31.09 18.57 31.14 19.2 31.14C25.79 31.14 31.14 25.79 31.14 19.2C31.14 18.57 31.09 17.96 31 17.37C30.57 14.59 30.75 11.5 32.74 9.51L34.56 7.69Z" fill="#071426"/><path d="M19.2 0C23.51 0 27.5 1.43 30.7 3.83L28.88 5.65C26.89 7.64 23.8 7.82 21.02 7.39C20.43 7.3 19.82 7.25 19.2 7.25C12.6 7.25 7.25 12.6 7.25 19.2C7.25 19.82 7.3 20.43 7.39 21.02C7.82 23.8 7.64 26.89 5.65 28.88L3.83 30.7C1.43 27.5 0 23.51 0 19.2C0 8.59 8.59 0 19.2 0Z" fill="#0D82FF"/></svg>',
    'chevron': '<svg class="i" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6.5L8 10.5L12 6.5" stroke="#596976" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'dashboard': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1)" d="M10.69 16.46C10.5 16 10.5 15.41 10.5 14.25C10.5 13.09 10.5 12.5 10.69 12.04C10.94 11.43 11.43 10.94 12.04 10.69C12.5 10.5 13.09 10.5 14.25 10.5C15.41 10.5 16 10.5 16.46 10.69C17.07 10.94 17.56 11.43 17.81 12.04C18 12.5 18 13.09 18 14.25C18 15.41 18 16 17.81 16.46C17.56 17.07 17.07 17.56 16.46 17.81C16 18 15.41 18 14.25 18C13.09 18 12.5 18 12.04 17.81C11.43 17.56 10.94 17.07 10.69 16.46Z M10.69 5.96C10.5 5.5 10.5 4.91 10.5 3.75C10.5 2.59 10.5 2 10.69 1.54C10.94 0.93 11.43 0.44 12.04 0.19C12.5 0 13.09 0 14.25 0C15.41 0 16 0 16.46 0.19C17.07 0.44 17.56 0.93 17.81 1.54C18 2 18 2.59 18 3.75C18 4.91 18 5.5 17.81 5.96C17.56 6.57 17.07 7.06 16.46 7.31C16 7.5 15.41 7.5 14.25 7.5C13.09 7.5 12.5 7.5 12.04 7.31C11.43 7.06 10.94 6.57 10.69 5.96Z M0.19 16.46C0 16 0 15.41 0 14.25C0 13.09 0 12.5 0.19 12.04C0.44 11.43 0.93 10.94 1.54 10.69C2 10.5 2.59 10.5 3.75 10.5C4.91 10.5 5.5 10.5 5.96 10.69C6.57 10.94 7.06 11.43 7.31 12.04C7.5 12.5 7.5 13.09 7.5 14.25C7.5 15.41 7.5 16 7.31 16.46C7.06 17.07 6.57 17.56 5.96 17.81C5.5 18 4.91 18 3.75 18C2.59 18 2 18 1.54 17.81C0.93 17.56 0.44 17.07 0.19 16.46Z M0.19 5.96C0 5.5 0 4.91 0 3.75C0 2.59 0 2 0.19 1.54C0.44 0.93 0.93 0.44 1.54 0.19C2 0 2.59 0 3.75 0C4.91 0 5.5 0 5.96 0.19C6.57 0.44 7.06 0.93 7.31 1.54C7.5 2 7.5 2.59 7.5 3.75C7.5 4.91 7.5 5.5 7.31 5.96C7.06 6.57 6.57 7.06 5.96 7.31C5.5 7.5 4.91 7.5 3.75 7.5C2.59 7.5 2 7.5 1.54 7.31C0.93 7.06 0.44 6.57 0.19 5.96Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'robots': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1.9)" d="M9.9 3.6L8.1 3.6C5.57 3.6 4.31 3.6 3.4 4.21C3.01 4.47 2.67 4.81 2.41 5.2C1.8 6.11 1.8 7.37 1.8 9.9C1.8 12.43 1.8 13.69 2.41 14.6C2.67 14.99 3.01 15.33 3.4 15.59C4.31 16.2 5.57 16.2 8.1 16.2L9.9 16.2C12.43 16.2 13.69 16.2 14.6 15.59C14.99 15.33 15.33 14.99 15.59 14.6C16.2 13.69 16.2 12.43 16.2 9.9C16.2 7.37 16.2 6.11 15.59 5.2C15.33 4.81 14.99 4.47 14.6 4.21C13.69 3.6 12.43 3.6 9.9 3.6Z M1.8 9.9L0 9.9M16.2 9.9L18 9.9M7.2 12.6L10.8 12.6M11.7 7.2L11.7 9M6.3 7.2L6.3 9M9 3.6C9 1.9 9 1.05 8.47 0.53C7.95 0 7.1 0 5.4 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'orgs': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1.9 1)" d="M9.56 17.43C9.17 17.8 8.64 18 8.1 18C7.56 18 7.04 17.8 6.65 17.43C3.07 14.06 -1.72 10.3 0.62 4.84C1.88 1.89 4.91 0 8.1 0C11.29 0 14.32 1.89 15.58 4.84C17.92 10.3 13.14 14.08 9.56 17.43Z M11.25 8.1C11.25 9.84 9.84 11.25 8.1 11.25C6.36 11.25 4.95 9.84 4.95 8.1C4.95 6.36 6.36 4.95 8.1 4.95C9.84 4.95 11.25 6.36 11.25 8.1Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'automations': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1)" d="M3.6 3.15C3.6 2.31 3.6 1.89 3.78 1.58C3.9 1.37 4.07 1.2 4.27 1.08C4.59 0.9 5.01 0.9 5.85 0.9L8.55 0.9C9.39 0.9 9.81 0.9 10.12 1.08C10.33 1.2 10.5 1.37 10.62 1.58C10.8 1.89 10.8 2.31 10.8 3.15C10.8 3.99 10.8 4.41 10.62 4.73C10.5 4.93 10.33 5.1 10.12 5.22C9.81 5.4 9.39 5.4 8.55 5.4L5.85 5.4C5.01 5.4 4.59 5.4 4.27 5.22C4.07 5.1 3.9 4.93 3.78 4.73C3.6 4.41 3.6 3.99 3.6 3.15Z M3.6 12.15C3.6 11.31 3.6 10.89 3.78 10.57C3.9 10.37 4.07 10.2 4.27 10.08C4.59 9.9 5.01 9.9 5.85 9.9L8.55 9.9C9.39 9.9 9.81 9.9 10.12 10.08C10.33 10.2 10.5 10.37 10.62 10.57C10.8 10.89 10.8 11.31 10.8 12.15C10.8 12.99 10.8 13.41 10.62 13.73C10.5 13.93 10.33 14.1 10.12 14.22C9.81 14.4 9.39 14.4 8.55 14.4L5.85 14.4C5.01 14.4 4.59 14.4 4.27 14.22C4.07 14.1 3.9 13.93 3.78 13.73C3.6 13.41 3.6 12.99 3.6 12.15Z M16.96 13.63C17.65 12.93 18 12.58 18 12.15C18 11.72 17.65 11.37 16.96 10.67L16.78 10.49C16.08 9.8 15.73 9.45 15.3 9.45C14.87 9.45 14.52 9.8 13.82 10.49L13.64 10.67C12.95 11.37 12.6 11.72 12.6 12.15C12.6 12.58 12.95 12.93 13.64 13.63L13.82 13.81C14.52 14.5 14.87 14.85 15.3 14.85C15.73 14.85 16.08 14.5 16.78 13.81L16.96 13.63Z M15.3 9.45L15.3 6.75C15.3 5.05 15.3 4.2 14.77 3.68C14.25 3.15 13.4 3.15 11.7 3.15L10.8 3.15M3.61 3.15L0.01 3.15M0.01 3.15L0.01 0M0.01 3.15L0.01 9C0.01 9.99 -0.13 11.22 0.81 11.85C1.26 12.15 1.89 12.15 3.16 12.15M10.8 12.15L12.6 12.15M18 18C17.16 18 16.74 18 16.41 17.88C15.97 17.73 15.62 17.43 15.44 17.05C15.3 16.76 15.3 16.4 15.3 15.69L15.3 15.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'reports': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1)" d="M10.53 4.85L11.32 2.5C11.81 1.03 12.06 0.3 12.82 0.07C13.59 -0.17 14.1 0.23 15.11 1.01C15.81 1.55 16.45 2.18 16.99 2.89C17.77 3.9 18.16 4.41 17.93 5.18C17.7 5.94 16.97 6.19 15.5 6.68L13.15 7.47C11.43 8.04 10.57 8.33 10.12 7.88C9.67 7.42 9.96 6.56 10.53 4.85Z M17.1 9.45C17.1 14.17 13.27 18 8.55 18C3.83 18 0 14.17 0 9.45C0 4.73 3.83 0.9 8.55 0.9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'roi': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 3.7)" d="M12.6 0L5.4 0C2.85 0 1.58 0 0.79 0.79C0 1.58 0 2.85 0 5.4L0 7.2C0 9.75 0 11.02 0.79 11.81C1.58 12.6 2.85 12.6 5.4 12.6L12.6 12.6C15.15 12.6 16.42 12.6 17.21 11.81C18 11.02 18 9.75 18 7.2L18 5.4C18 2.85 18 1.58 17.21 0.79C16.42 0 15.15 0 12.6 0Z M11.7 6.3C11.7 7.79 10.49 9 9 9C7.51 9 6.3 7.79 6.3 6.3C6.3 4.81 7.51 3.6 9 3.6C10.49 3.6 11.7 4.81 11.7 6.3Z M0.02 9C2 9 3.6 10.6 3.6 12.58M14.4 12.58L14.4 12.5C14.4 10.57 15.97 9 17.9 9M3.6 0.02C3.6 2 2 3.6 0.02 3.6M14.4 0.02C14.4 1.98 15.99 3.57 17.95 3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'agents': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1.45)" d="M10.95 16.55C14.72 16.3 17.72 13.26 17.96 9.44C18.01 8.69 18.01 7.92 17.96 7.17C17.72 3.36 14.72 0.31 10.95 0.06C9.67 -0.02 8.33 -0.02 7.05 0.06C3.28 0.31 0.28 3.36 0.04 7.17C-0.01 7.92 -0.01 8.69 0.04 9.44C0.13 10.83 0.74 12.12 1.47 13.21C1.89 13.97 1.61 14.92 1.17 15.75C0.85 16.35 0.7 16.65 0.82 16.86C0.95 17.08 1.23 17.08 1.8 17.1C2.92 17.13 3.67 16.81 4.27 16.37C4.61 16.12 4.78 15.99 4.9 15.98C5.02 15.96 5.25 16.06 5.71 16.25C6.12 16.42 6.61 16.52 7.05 16.55C8.33 16.64 9.67 16.64 10.95 16.55Z M4.95 11.25L6.61 6.28C6.69 6.02 6.93 5.85 7.2 5.85C7.47 5.85 7.71 6.02 7.79 6.28L9.45 11.25M12.15 5.85L12.15 11.25M5.85 9.45L8.55 9.45" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'organization': '<svg class="i" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path transform="translate(1 1)" d="M12.6 7.2L14.53 7.78C15.77 8.15 16.39 8.34 16.74 8.81C17.1 9.29 17.1 9.94 17.1 11.23L17.1 18M5.4 6.3L8.1 6.3M5.4 9.9L8.1 9.9M9 18L9 15.3C9 14.45 9 14.03 8.74 13.76C8.47 13.5 8.05 13.5 7.2 13.5L6.3 13.5C5.45 13.5 5.03 13.5 4.76 13.76C4.5 14.03 4.5 14.45 4.5 15.3L4.5 18M0 18L18 18M0.9 18L0.9 4.25C0.9 1.99 0.9 0.86 1.61 0.3C2.32 -0.27 3.37 0.04 5.47 0.65L9.97 1.95C11.24 2.32 11.87 2.51 12.23 3.01C12.6 3.51 12.6 4.19 12.6 5.55L12.6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'battery': '<svg class="i" width="16.33" height="9.8" viewBox="0 0 16.33 9.8" fill="none" aria-hidden="true"><path d="M0 4.9C0 2.59 0 1.44 0.72 0.72C1.44 0 2.59 0 4.9 0L8.98 0C11.29 0 12.45 0 13.17 0.72C13.88 1.44 13.88 2.59 13.88 4.9C13.88 7.21 13.88 8.36 13.17 9.08C12.45 9.8 11.29 9.8 8.98 9.8L4.9 9.8C2.59 9.8 1.44 9.8 0.72 9.08C0 8.36 0 7.21 0 4.9Z M13.88 2.86L14.72 3C15.28 3.09 15.56 3.14 15.77 3.27C15.98 3.4 16.14 3.6 16.24 3.82C16.33 4.05 16.33 4.34 16.33 4.9C16.33 5.46 16.33 5.75 16.24 5.98C16.14 6.2 15.98 6.4 15.77 6.53C15.56 6.66 15.28 6.71 14.72 6.8L13.88 6.94M3.27 3.27L3.27 6.53M5.72 3.27L5.72 6.53" stroke="#667683" stroke-width="1.63" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'wifi': '<svg class="i" width="17.71" height="13.28" viewBox="0 0 17.71 13.28" fill="none" aria-hidden="true"><path d="M8.85 13.28C9.59 13.28 10.18 12.69 10.18 11.95C10.18 11.22 9.59 10.63 8.85 10.63C8.12 10.63 7.53 11.22 7.53 11.95C7.53 12.69 8.12 13.28 8.85 13.28Z M5.53 8.85C7.3 7.08 10.4 7.08 12.17 8.85M14.61 6.2C11.27 3.25 6.64 3.25 3.1 6.2M0 3.54C5.59 -1.18 12.12 -1.18 17.71 3.54" stroke="#00DA95" stroke-width="1.77" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const icon = (name, cls = '') => {
    const [w, h, box, body] = ICON[name];
    return `<svg class="i ${cls}" width="${w}" height="${h}" viewBox="${box}" fill="none" aria-hidden="true">${body}</svg>`;
  };

  /* ------------------------------------------------------------------ styles (frame px) */
  const FADE = `calc(.3s * var(--tk))`, LATE = `calc(.15s * var(--tk))`, GONE = `calc(.45s * var(--tk))`;
  const CSS = `
:host { display: block; position: relative; width: 100%; height: 100%; overflow: hidden; contain: layout paint style;
  --blue: var(--olv-fleet-blue, #149bff); --bg: var(--olv-fleet-bg, #e5eaed); --card: var(--olv-fleet-card, #eff2f3);
  background: var(--bg); font-family: Roboto, system-ui, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
  user-select: none; -webkit-user-select: none; cursor: default; }
:host([hidden]) { display: none; }
:host([variant="b" i]) { aspect-ratio: 1760 / 1143; }
:host(:not([variant="b" i]):not([variant="c" i])) { aspect-ratio: 1490 / 996; }
:host([variant="c" i]) { aspect-ratio: 1944 / 624; --bg: var(--olv-fleet-bg, #eef2f6); }
.frame { position: absolute; left: 0; top: 0; transform-origin: 0 0; visibility: hidden; --tk: 1;
  font-weight: 600; font-size: 12px; line-height: 14px; color: #171e25; font-variant-numeric: tabular-nums; white-space: nowrap;
  font-style: normal; letter-spacing: normal; word-spacing: normal; text-align: left; text-transform: none; text-indent: 0; text-shadow: none; direction: ltr;
  background:
    radial-gradient(ellipse 520px 380px at 1060px 910px, rgba(209, 239, 246, .504) 0%, rgba(209, 239, 246, .486) 30%, rgba(209, 239, 246, .462) 40%, rgba(209, 239, 246, .429) 48%, rgba(209, 239, 246, .377) 56%, rgba(209, 239, 246, .313) 64%, rgba(209, 239, 246, .236) 72%, rgba(209, 239, 246, .157) 80%, rgba(209, 239, 246, .089) 88%, rgba(209, 239, 246, .051) 96%, rgba(209, 239, 246, 0) 100%),
    radial-gradient(ellipse 565px 500px at 75px 830px, rgba(248, 239, 226, .632) 0%, rgba(248, 239, 226, .627) 30%, rgba(248, 239, 226, .613) 40%, rgba(248, 239, 226, .584) 48%, rgba(248, 239, 226, .525) 56%, rgba(248, 239, 226, .433) 64%, rgba(248, 239, 226, .315) 72%, rgba(248, 239, 226, .193) 80%, rgba(248, 239, 226, .096) 88%, rgba(248, 239, 226, .045) 96%, rgba(248, 239, 226, 0) 100%),
    radial-gradient(ellipse 590px 570px at 1550px 55px, rgba(167, 216, 251, .521) 0%, rgba(167, 216, 251, .518) 30%, rgba(167, 216, 251, .505) 40%, rgba(167, 216, 251, .472) 48%, rgba(167, 216, 251, .407) 56%, rgba(167, 216, 251, .307) 64%, rgba(167, 216, 251, .194) 72%, rgba(167, 216, 251, .099) 80%, rgba(167, 216, 251, .039) 88%, rgba(167, 216, 251, .014) 96%, rgba(167, 216, 251, 0) 100%),
    var(--bg); }
.frame.is-fit { visibility: visible; }
.frame *, .frame *::after { box-sizing: border-box; margin: 0; padding: 0; }
.frame.still *, .frame.still *::after { transition: none !important; }
.i { display: block; flex: none; overflow: visible; }
.i [stroke="#149BFF"] { stroke: var(--blue); }

/* rail */
.rail { position: absolute; left: 30px; top: 40px; bottom: var(--rail-bottom); width: 72px; padding: 15px 0; border-radius: 36px;
  background: rgba(244, 246, 246, .5); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .82);
  display: flex; flex-direction: column; align-items: center; justify-content: space-between; }
.rail-top, .rail-foot, .nav { display: flex; flex-direction: column; align-items: center; }
.rail-top { gap: 32px; } .nav { gap: 8px; } .rail-foot { gap: 10px; }
.dot44 { width: 44px; height: 44px; border-radius: 22px; background: rgba(255, 255, 255, .5); display: flex; align-items: center; justify-content: center; }
.dot44.is-on { background: #fff; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .65); }
.dot44.ai { background: var(--blue); } .dot44.acct { background: #fff; }
.me { width: 32px; height: 32px; border-radius: 50%; background: #222a32; color: #fdfdfd; font-size: 20px; line-height: 23px; display: flex; align-items: center; justify-content: center; }

/* header */
.main { position: absolute; left: 134px; top: 40px; width: var(--main); }
.bar { height: 32px; margin-bottom: 24px; display: flex; align-items: center; justify-content: space-between; }
.chips { display: flex; gap: 8px; } .views { display: flex; gap: 4px; }
.chip { height: 32px; padding: 0 13px; border-radius: 999px; background: rgba(255, 255, 255, .5); color: #566572; display: flex; align-items: center; gap: 7px; }
.chip b { font-weight: 600; color: #202b35; } .chip i { width: 6px; height: 6px; border-radius: 50%; flex: none; } .chip span, .chip b { flex: none; }
.chip.is-on { background: var(--blue); color: #fff; } .chip.is-on b { color: #fff; }
.view { height: 32px; padding: 0 16px; border-radius: 999px; background: rgba(255, 255, 255, .55); color: #3b4652; font-size: 13px; line-height: 15px; display: flex; align-items: center; }
.view.is-on { background: var(--blue); color: #fff; font-weight: 700; }

/* cards */
.grid { display: grid; grid-template-columns: var(--cols); gap: 16px; }
.card { padding: 17px; border-radius: 32px; background: var(--card); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .72); display: flex; flex-direction: column; gap: 16px; }
.body { display: flex; flex-direction: column; gap: 8px; }
.stage { position: relative; height: var(--stage); border-radius: 16px; background: #fff; overflow: hidden; }
.pic { position: absolute; display: block; max-width: none; -webkit-user-drag: none; }
.status { position: absolute; left: 0; right: 0; top: 0; height: 43px; padding: 0 8px; display: flex; align-items: center; justify-content: space-between; }
.pills { position: relative; height: 25px; }
.pill { position: absolute; left: 0; top: 0; height: 25px; padding: 0 10px; border-radius: 999px; font-size: 11.5px; line-height: 13px; display: flex; align-items: center; gap: 6px; }
.pill i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.pill.s-working { background: #e0f2ff; color: #6775a1; } .pill.s-working i { background: var(--blue); }
.pill.s-issue { background: #fbf1e9; color: #a66b39; } .pill.s-issue i { background: #dd9153; }
.pill.s-charging { background: #edeff4; color: #6775a1; } .pill.s-charging i { background: #7783ac; }
.pill.s-ready { background: #e1fff0; color: #168367; } .pill.s-ready i { background: #24a383; }
.right { display: flex; align-items: center; gap: 5px; }
.batt { height: 23px; padding: 0 7px; border-radius: 999px; background: #eef6f9; color: #4b5865; font-size: 11px; line-height: 13px; display: flex; align-items: center; gap: 3px; }
.bi { position: relative; width: 11.667px; height: 7px; flex: none; }
.bi .i { position: absolute; left: 0; top: 0; transition: opacity ${FADE} ${EASE}; }
.bi .full, .bi.is-full .med { opacity: 0; } .bi.is-full .full { opacity: 1; }
.ident { display: flex; flex-direction: column; gap: 8px; }
.idrow { height: 45px; display: flex; align-items: center; justify-content: space-between; gap: 5px; }
.names { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.name { font-size: 19px; line-height: 22px; color: #171e25; } .maker { color: #7b8792; }
.place { height: 30px; padding: 0 8px; border-radius: 16px; background: rgba(255, 255, 255, .5); color: #1d1e1c; display: flex; align-items: center; gap: 6px; }

/* the block that changes: four faces, one on */
.panel { position: relative; height: 76px; }
.face { position: absolute; inset: 0; padding: 8px 12px; border-radius: 16px; display: flex; flex-direction: column; gap: 8px; }
.face.s-working, .face.s-charging { background: #fcfcfd; } .face.s-issue { background: #fff8f3; } .face.s-ready { background: #f3fff8; }
.r1 { height: 19px; display: flex; align-items: flex-start; justify-content: space-between; }
.tt { font-size: 13px; line-height: 15px; color: #242e38; } .pct { color: #0b88d1; }
.track { position: relative; flex: none; height: 5px; border-radius: 99px; background: #e7edf2; overflow: hidden; }
.fill { position: absolute; inset: 0; border-radius: 99px; background: var(--blue); transform-origin: 0 50%; transform: scaleX(0); }   /* no transition: set on every frame from the demo clock */
.r3 { height: 18px; font-size: 11px; line-height: 13px; display: flex; align-items: flex-start; justify-content: space-between; }
.sub { color: #1d1e1c; } .eta { color: #516474; }
.ti { font-size: 13px; line-height: 15px; color: #26313a; display: flex; align-items: center; gap: 7px; }
.l2 { color: #303a42; }
.l3 { font-size: 11px; line-height: 13px; display: flex; align-items: center; gap: 6px; }
.s-issue .l3 { color: #b1743c; } .s-charging .l3 { color: #7987ac; } .s-ready .l3 { color: #82909c; }

/* buttons */
.actions { height: 42px; display: flex; gap: 8px; }
.btn { height: 42px; border-radius: 9999px; font-size: 14px; line-height: 24px; display: flex; align-items: center; justify-content: center; }
.btn.details { flex: none; width: 96px; background: rgba(255, 255, 255, .86); box-shadow: inset 0 0 0 1px rgba(202, 209, 216, .35); color: #222a32; }
.prim { position: relative; flex: 1 1 0; min-width: 0; }
.prim .btn { position: absolute; inset: 0; }
.btn.s-working, .btn.s-ready { background: var(--blue); color: #fff; }
.btn.s-issue { background: #fff; box-shadow: inset 0 0 0 1.5px #e58a3a; color: #e58a3a; }
.btn.s-charging { background: #fff; box-shadow: inset 0 0 0 1.5px #6775a1; color: #6775a1; }
.prim .btn::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: #071426; opacity: 0; transition: opacity calc(.2s * var(--tk)) ${EASE}; }
.btn.s-issue::after, .btn.s-charging::after { background: currentColor; }
.prim .btn.is-press { transform: scale(.97); } .prim .btn.is-press::after { opacity: .14; }


/* ---------------- variant c: the wide frame 1030:4588 (1944 × 624) */
.frame.wide { background: var(--bg); font-size: 16px; line-height: 24px; }
.wide p { display: block; }
.wside { position: absolute; left: 0; top: 0; bottom: 0; width: 328px; padding: 24px 17px 16px 16px; background: rgba(255, 255, 255, .72);
  box-shadow: inset -1px 0 0 #dde4ec; display: flex; flex-direction: column; gap: 20px; }
.wbrand { flex: none; height: 72px; padding-left: 16px; }
.wws { flex: none; padding: 0 8px; display: flex; flex-direction: column; gap: 8px; }
.wover { position: relative; top: 1px; height: 16px; font-size: 11px; line-height: 16px; letter-spacing: .9px; color: #89939e; }   /* top: the text sits where Figma draws it */
.wsel { height: 40px; padding: 0 17px; border-radius: 12px; background: #fff; box-shadow: inset 0 0 0 1px #dde4ec; color: #27313b;
  display: flex; align-items: center; justify-content: space-between; }
.wsec { flex: none; display: flex; flex-direction: column; gap: 4px; }
.wsec .wover { padding-left: 8px; }
.wnav { height: 36px; padding: 0 16px 0 20px; border-radius: 12px; display: flex; align-items: center; gap: 16px; font-weight: 500; color: #3b4652; }
.wnav .i { color: #596976; }
.wnav.is-on { background: rgba(20, 155, 255, .13); background: color-mix(in srgb, var(--blue) 13%, transparent); font-weight: 600; color: var(--blue); }
.wnav.is-on .i { color: var(--blue); }

.wmain { position: absolute; left: 328px; top: 0; width: 1616px; padding: 40px 40px 32px; display: flex; flex-direction: column; gap: 32px; }
.whead { height: 48px; display: flex; align-items: center; }
.wtitle { width: 388px; font-size: 36px; line-height: 44px; }
.wviews { height: 48px; padding: 4px; border-radius: 24px; background: rgba(255, 255, 255, .6); box-shadow: inset 0 0 0 1px #fff; display: flex; gap: 4px; }
.wview { height: 40px; padding: 0 20px; border-radius: 20px; color: var(--blue); display: flex; align-items: center; justify-content: center; }
.wview.is-on { background: #fff; color: #171e25; box-shadow: 0 2px 8px rgba(23, 30, 37, .1); }
.wchips { height: 44px; display: flex; gap: 16px; }
.wchip { height: 44px; padding: 0 18px; border-radius: 22px; background: #fff; color: #566572; display: flex; align-items: center; gap: 8px; }
.wchip b { font-weight: 700; color: #202b35; } .wchip i { width: 8px; height: 8px; border-radius: 50%; flex: none; } .wchip span, .wchip b { flex: none; }
.wchip.is-on { background: rgba(20, 155, 255, .13); background: color-mix(in srgb, var(--blue) 13%, transparent); color: #171e25; } .wchip.is-on b { color: #171e25; }

.wgrid { display: flex; gap: 24px; }
.wcard { flex: 1 1 0; min-width: 0; height: 396px; padding: 16px 16px 20px; border-radius: 24px; background: #fff; box-shadow: 0 4px 16px rgba(23, 30, 37, .06);
  display: flex; flex-direction: column; align-items: center; gap: 24px; }
.wtop { align-self: stretch; flex: none; height: 32px; display: flex; align-items: center; justify-content: space-between; }
.wpills { position: relative; flex: 1 1 0; height: 32px; }
.wpill { position: absolute; left: 0; top: 0; height: 32px; padding: 0 14px; border-radius: 16px; font-size: 14px; line-height: 16px; display: flex; align-items: center; gap: 8px; }
.wpill i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.wpill.s-working { background: rgba(20, 155, 255, .13); background: color-mix(in srgb, var(--blue) 13%, transparent); color: #6775a1; } .wpill.s-working i { background: var(--blue); }
.wpill.s-issue { background: rgba(221, 145, 83, .13); color: #a66b39; } .wpill.s-issue i { background: #dd9153; }
.wpill.s-ready { background: rgba(24, 254, 139, .13); color: #168367; } .wpill.s-ready i { background: #24a383; }
.wpill.s-charging { background: rgba(119, 131, 172, .13); color: #6775a1; } .wpill.s-charging i { background: #7783ac; }
.wright { flex: none; display: flex; align-items: center; gap: 8px; }
.wbatt { height: 32px; padding: 0 12px; border-radius: 16px; background: #eef6f9; color: #4b5865; font-size: 14px; line-height: 16px; display: flex; align-items: center; gap: 6px; }
.wwifi { width: 32px; height: 32px; border-radius: 16px; background: #eef6f9; display: flex; align-items: center; justify-content: center; }
.wstage { position: relative; flex: none; width: 184px; height: 172px; border-radius: 16px; overflow: hidden; }   /* no tile: the robot stands on the white card */
.wident { align-self: stretch; flex: none; height: 52px; display: flex; flex-direction: column; gap: 4px; }
.wname { position: relative; top: 1px; font-size: 22px; line-height: 28px; color: #171e25; } .wmaker { font-size: 15px; line-height: 20px; font-weight: 500; color: #7b8792; }
.wstate { position: relative; align-self: stretch; flex: none; height: 32px; }
.wface { position: absolute; inset: 0; display: flex; align-items: center; gap: 12px; }
.wtag { flex: none; height: 32px; padding: 0 14px; border-radius: 16px; font-size: 14px; line-height: 16px; display: flex; align-items: center; }
.wval { font-size: 15px; line-height: 20px; font-weight: 700; color: #171e25; }
.wface.s-working .wtag { background: rgba(20, 155, 255, .13); background: color-mix(in srgb, var(--blue) 13%, transparent); color: #0b88d1; }
.wface.s-issue .wtag { background: rgba(221, 145, 83, .13); color: #a66b39; }
.wface.s-ready .wtag { background: rgba(24, 254, 139, .13); color: #168367; }
.wface.s-charging .wtag { background: rgba(119, 131, 172, .13); color: #6775a1; }

/* notifications: one size (560 × 80), the alert first, then the newest; a new one comes down into its place, an old one fades */
.wnotes { position: absolute; left: 1364px; top: 16px; width: 560px; height: 176px; }
.wnote { position: absolute; left: 0; top: 0; width: 560px; height: 80px; padding: 0 24px; border-radius: 20px; background: #fff; box-shadow: 0 8px 24px rgba(23, 30, 37, .1);
  display: flex; align-items: center; gap: 16px; transition: transform calc(.24s * var(--tk)) ${EASE}, opacity calc(.18s * var(--tk)) ${EASE}; }
.wnote.k-alert { padding: 0 25.5px; background: #fdeceb; box-shadow: 0 8px 24px rgba(23, 30, 37, .08), inset 0 0 0 1.5px rgba(222, 96, 84, .45); }
/* v6: a pale Soft Green card for three of the confirmations (the others stay white) */
.wnote.t-no-incidents, .wnote.t-robot-connected, .wnote.t-elevator { background: #e9f8e4; box-shadow: 0 8px 24px rgba(23, 30, 37, .08), inset 0 0 0 1.5px rgba(122, 196, 104, .5); }
.wnote > i { width: 12px; height: 12px; border-radius: 50%; background: #88959e; flex: none; } .wnote.k-alert > i { background: #dd9153; }
.wnote.k-ok > i { background: #24a383; } .wnote.k-info > i { background: var(--blue); }
.wnt { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.wn1 { font-size: 20px; line-height: 28px; color: #171e25; } .k-alert .wn1 { color: #a66b39; }
.wn2 { font-size: 15px; line-height: 20px; font-weight: 500; color: #7b8792; }
.wn3 { align-self: flex-start; margin-top: 20px; font-size: 13px; line-height: 16px; font-weight: 700; color: #89939e; } .k-alert .wn3 { margin-top: 21px; color: #b1743c; }
.wnote.is-new { opacity: 0; }
.wnote.is-out { opacity: 0; }

/* layer exports: parts="…" draws only the listed parts (see the head of this file). The children are named too:
   a pill or a state line that is on sets its own visibility and would show through a hidden card */
:host([parts]:not([parts~="bg"])), :host([parts]:not([parts~="bg"])) .frame.wide { background: transparent; }
:host([parts]:not([parts~="sidebar"])) .wside, :host([parts]:not([parts~="sidebar"])) .wside *,
:host([parts]:not([parts~="header"])) .whead, :host([parts]:not([parts~="header"])) .whead *,
:host([parts]:not([parts~="header"])) .wchips, :host([parts]:not([parts~="header"])) .wchips *,
:host([parts]:not([parts~="cards"]):not([parts~="card-1"])) .wcard:nth-child(1), :host([parts]:not([parts~="cards"]):not([parts~="card-1"])) .wcard:nth-child(1) *,
:host([parts]:not([parts~="cards"]):not([parts~="card-2"])) .wcard:nth-child(2), :host([parts]:not([parts~="cards"]):not([parts~="card-2"])) .wcard:nth-child(2) *,
:host([parts]:not([parts~="cards"]):not([parts~="card-3"])) .wcard:nth-child(3), :host([parts]:not([parts~="cards"]):not([parts~="card-3"])) .wcard:nth-child(3) *,
:host([parts]:not([parts~="cards"]):not([parts~="card-4"])) .wcard:nth-child(4), :host([parts]:not([parts~="cards"]):not([parts~="card-4"])) .wcard:nth-child(4) *,
:host([parts]:not([parts~="notes"]):not([parts~="note-1"])) .wnote[data-slot="1"], :host([parts]:not([parts~="notes"]):not([parts~="note-1"])) .wnote[data-slot="1"] *,
:host([parts]:not([parts~="notes"]):not([parts~="note-2"])) .wnote[data-slot="2"], :host([parts]:not([parts~="notes"]):not([parts~="note-2"])) .wnote[data-slot="2"] * { visibility: hidden !important; }

/* a change is a dissolve: the new one comes in on top, then the old one goes */
.pill, .face, .prim .btn, .wpill, .wface { opacity: 0; visibility: hidden; transition: opacity ${FADE} ${EASE} ${LATE}, visibility 0s linear ${GONE}, transform calc(.2s * var(--tk)) ${EASE}; }
.pill.is-on, .face.is-on, .prim .btn.is-on, .wpill.is-on, .wface.is-on { opacity: 1; visibility: visible; z-index: 1; transition: opacity ${FADE} ${EASE}, visibility 0s, transform calc(.2s * var(--tk)) ${EASE}; }

@media (prefers-reduced-motion: reduce) { .frame *, .frame *::after { transition: none !important; } }
`;

  /* ------------------------------------------------------------------ markup */
  const STATES = ['working', 'issue', 'charging', 'ready'];
  const cardHtml = (c, i, def, base) => {
    const m = ROBOTS[c.robot], [file, pw, ph, dx] = m.pic;
    const cols = def.cols.split(' ').map(parseFloat), stage = cols[i % cols.length] - 34;   // card minus padding and border
    const left = Math.floor((stage - pw) / 2 + dx);                                         // whole pixels keep the picture sharp
    return `<article class="card">
  <div class="body">
    <div class="stage">
      <img class="pic" src="${base}${file}" alt="" width="${pw}" height="${ph}" draggable="false" decoding="async" style="left:${left}px;top:${c.top}px">
      <div class="status">
        <div class="pills">${STATES.map((s) => `<span class="pill s-${s}"><i></i>${STATUS[s]}</span>`).join('')}</div>
        <div class="right"><span class="batt"><span class="bi">${icon('batt-med', 'med')}${icon('batt-full', 'full')}</span><span data-k="bv"></span></span>${icon('wifi')}</div>
      </div>
    </div>
    <div class="ident">
      <div class="idrow"><div class="names"><p class="name">${m.name}</p><p class="maker">${m.maker} · ${m.id}</p></div>${icon('more')}</div>
      ${def.place ? `<div class="place">${icon('pin')}<span>${m.place}</span></div>` : ''}
    </div>
    <div class="panel">
      <div class="face s-working"><div class="r1"><span class="tt" data-k="tt"></span><span class="pct" data-k="pct"></span></div><div class="track"><i class="fill"></i></div><div class="r3"><span class="sub" data-k="sub"></span><span class="eta" data-k="eta"></span></div></div>
      <div class="face s-issue"><div class="ti">${icon('alert')}<span>Route blocked</span></div><p class="l2">Obstacle detected ahead</p><div class="l3">${icon('clock')}<span data-k="paused"></span></div></div>
      <div class="face s-charging"><div class="ti">${icon('batt-charge')}<span>Charging at dock</span></div><p class="l2" data-k="chg"></p><p class="l3" data-k="rdy"></p></div>
      <div class="face s-ready"><div class="ti">${icon('check')}<span>Ready for a new task</span></div><p class="l2">Docked · ${m.dock}</p><p class="l3" data-k="ago"></p></div>
    </div>
  </div>
  <div class="actions"><span class="btn details"><span style="min-width:44px">Details</span></span><span class="prim">${STATES.map((s) => `<span class="btn s-${s}"><span style="min-width:${ACTION[s][1]}px">${ACTION[s][0]}</span></span>`).join('')}</span></div>
</article>`;
  };
  /* a header chip; the widths are the Figma text boxes (Figma rounds each one up to a whole pixel) */
  const chip = (label, w, count, cw, dot, key) => `<span class="chip${dot ? '' : ' is-on'}">${dot ? `<i style="background:${dot}"></i>` : ''}<span style="min-width:${w}px">${label}</span><b style="min-width:${cw}px"${key ? ` data-k="${key}"` : ''}>${count}</b></span>`;
  const frameHtml = (def, base) => `<div class="frame" aria-hidden="true" style="width:${def.w}px;--cols:${def.cols};--main:${def.main}px;--stage:${def.stage}px;--rail-bottom:${def.railBottom}px">
  <div class="rail">
    <div class="rail-top">${icon('logo')}<div class="nav"><span class="dot44">${icon('dashboard')}</span><span class="dot44 is-on">${icon('bot')}</span><span class="dot44">${icon('location')}</span><span class="dot44">${icon('pie')}</span><span class="dot44">${icon('aichat')}</span></div></div>
    <div class="rail-foot"><span class="dot44 ai">${icon('assistant')}</span><span class="dot44 acct"><span class="me">P</span></span></div>
  </div>
  <div class="main">
    <div class="bar">
      <div class="chips">${chip('All', 15, COUNTS.all, 14, '', '')}${chip('Working', 45, '', 14, '#24a78b', 'cw')}${chip('Issues', 36, '', 7, '#ed9156', 'ci')}${chip('Offline', 36, COUNTS.offline, 14, '#88959e', '')}</div>
      <div class="views"><span class="view is-on" style="min-width:74px">Robots</span><span class="view" style="min-width:58px">Map</span><span class="view" style="min-width:88px">Isometric</span></div>
    </div>
    <div class="grid">${def.cards.map((c, i) => cardHtml(c, i, def, base)).join('')}</div>
  </div>
</div>`;

  /* ---- variant c. Text boxes keep the widths of the Figma layers (min-width), as in a and b */
  const NAV = [
    ['OPERATIONS', [['dashboard', 'Dashboard'], ['robots', 'Robots', 1], ['orgs', 'Orgs & Locations'], ['automations', 'Automations']]],
    ['INSIGHTS', [['reports', 'Reports'], ['roi', 'Fleet ROI']]],
    ['AI & ADMIN', [['agents', 'AI Agents'], ['organization', 'Organization']]],
  ];
  const PILL_W = { working: 52, issue: 100, charging: 57, ready: 39 };      // width of the label's Figma text box
  const amp = (s) => s.replace(/&/g, '&amp;');
  const wchip = (label, w, count, cw, dot, key) => `<span class="wchip${dot ? '' : ' is-on'}">${dot ? `<i style="background:${dot}"></i>` : ''}<span style="min-width:${w}px">${label}</span><b style="min-width:${cw}px"${key ? ` data-k="${key}"` : ''}>${count}</b></span>`;
  const wcardHtml = (c, base) => {
    const m = ROBOTS[c.robot], [left, top, w, h] = c.box;
    return `<article class="wcard">
  <div class="wtop">
    <div class="wpills">${STATES.map((s) => `<span class="wpill s-${s}"><i></i><span style="min-width:${PILL_W[s]}px">${STATUS[s]}</span></span>`).join('')}</div>
    <div class="wright"><span class="wbatt">${WICON.battery}<span style="min-width:27px" data-k="bv"></span></span><span class="wwifi">${WICON.wifi}</span></div>
  </div>
  <div class="wstage"><img class="pic" src="${base}${m.pic[0]}" alt="" width="${w}" height="${h}" draggable="false" decoding="async" style="left:${left}px;top:${top}px"></div>
  <div class="wident"><p class="wname">${m.name}</p><p class="wmaker">${m.maker} · ${m.id}</p></div>
  <div class="wstate">
    <div class="wface s-working"><span class="wtag" data-k="tt"></span><span class="wval" data-k="pct"></span></div>
    <div class="wface s-issue"><span class="wtag">Route blocked</span><span class="wval" data-k="paused"></span></div>
    <div class="wface s-charging"><span class="wtag">Charging at dock</span><span class="wval" data-k="chv"></span></div>
    <div class="wface s-ready"><span class="wtag">Ready for a new task</span></div>
  </div>
</article>`;
  };
  const wideHtml = (def, base) => `<div class="frame wide" aria-hidden="true" style="width:${def.w}px">
  <div class="wside">
    <div class="wbrand">${WICON.logo}</div>
    <div class="wws"><p class="wover">WORKSPACE</p><div class="wsel"><span>All sites</span>${WICON.chevron}</div></div>
    ${NAV.map(([title, items]) => `<div class="wsec"><p class="wover">${amp(title)}</p>${items.map(([ic, label, on]) => `<div class="wnav${on ? ' is-on' : ''}">${WICON[ic]}<span>${amp(label)}</span></div>`).join('')}</div>`).join('\n    ')}
  </div>
  <div class="wmain">
    <div class="whead"><p class="wtitle">Robot fleet</p><div class="wviews"><span class="wview is-on"><span style="min-width:51px">Robots</span></span><span class="wview"><span style="min-width:32px">Map</span></span><span class="wview"><span style="min-width:69px">Isometric</span></span></div></div>
    <div class="wchips">${wchip('All', 19, COUNTS.all, 19, '', '')}${wchip('Working', 60, '', 19, '#24a78b', 'cw')}${wchip('Issues', 47, '', 10, '#ed9156', 'ci')}${wchip('Offline', 48, COUNTS.offline, 19, '#88959e', '')}</div>
    <div class="wgrid">${def.cards.map((c) => wcardHtml(c, base)).join('')}</div>
  </div>
  <div class="wnotes"></div>
</div>`;

  /* ------------------------------------------------------------------ the element */
  class OlvFleetUi extends HTMLElement {
    static get observedAttributes() { return ['variant', 'paused', 'speed', 'seed', 'media', 'notify']; }

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._on = false; this._inView = false; this._timer = 0; this._raf = 0; this._last = 0; this._reduced = false;
    }

    connectedCallback() {
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label') && !this.hasAttribute('aria-labelledby')) this.setAttribute('aria-label', LABEL);
      this._mq = matchMedia('(prefers-reduced-motion: reduce)');
      this._reduced = this._mq.matches;
      this._onMq = () => { this._reduced = this._mq.matches; this._render(true); this._sync(); };
      this._mq.addEventListener('change', this._onMq);
      if (!this._sim) this._build();                       // moved in the page: the demo goes on where it was
      this._ro = new ResizeObserver(() => this._fit()); this._ro.observe(this);
      this._io = new IntersectionObserver((es) => { this._inView = es[es.length - 1].isIntersecting; this._sync(); });
      this._io.observe(this);
      this._onVis = () => this._sync();
      document.addEventListener('visibilitychange', this._onVis);
      this._sync();
    }

    disconnectedCallback() {
      this._ro && this._ro.disconnect(); this._io && this._io.disconnect();
      document.removeEventListener('visibilitychange', this._onVis);
      this._mq && this._mq.removeEventListener('change', this._onMq);
      this._inView = false; this._sync();
    }

    attributeChangedCallback(name, old, v) {
      if (old === v || !this.isConnected) return;
      if (name === 'variant' || name === 'seed' || name === 'media') this._build();
      if (name === 'notify' && this._sim) this._sim.auto = this.auto;
      this._sync();
    }

    get variant() { const v = (this.getAttribute('variant') || '').toLowerCase(); return v === 'b' || v === 'c' ? v : 'a'; }
    /* the notifications on the screen now, top first (variant c; the other variants have none) */
    get notes() { return this._sim && this._def.wide ? this._sim.shown().map((n) => ({ type: n.type, kind: n.kind, title: n.title, details: n.details, time: this._sim.label(n) })) : []; }
    /* every message there is: [{ type, kind, title }] (variant c) */
    get messages() { return Object.entries(NOTE_TYPES).map(([type, [kind, title]]) => ({ type, kind, title })); }
    /* notify="manual": the demo sends no messages of its own, only notify() does */
    get auto() { return (this.getAttribute('notify') || '').toLowerCase() !== 'manual'; }

    /* notify(type, details): show a message now (variant c). type: route-blocked, ready, task-initiated, no-incidents,
       robot-connected, communication, robot-to-robot, synchronized or elevator. details: the second line; without it
       the next robot with its place. It comes in like any other (at once and without animation while paused). Returns
       false for a type that does not exist. clearNotes() takes every message off the screen. */
    notify(type, details) {
      const sim = this._sim, key = String(type || '').toLowerCase();
      if (!sim || !this._def.wide || !Object.prototype.hasOwnProperty.call(NOTE_TYPES, key)) return false;
      sim._note(key, sim.robots[sim.sysRobot++ % sim.robots.length], sim.t, true, details == null ? null : String(details));
      this._render(!this._on);
      return true;
    }
    clearNotes() {
      if (!this._sim) return;
      this._sim.notes = []; this._sim.noteFree = this._sim.t;
      this._render(!this._on);
    }
    get speed() { const s = parseFloat(this.getAttribute('speed')); return s > 0 ? s : 1; }
    get seed() { const s = parseInt(this.getAttribute('seed'), 10); return Number.isFinite(s) ? s : 1; }
    get playing() { return this._on; }
    get time() { return this._sim ? this._sim.t : 0; }
    get robots() { return this._sim ? this._sim.robots.map((r) => ({ robot: r.key, state: r.state, index: r.i, id: r.m.id, name: r.m.name })) : []; }
    play() { this.removeAttribute('paused'); }
    pause() { this.setAttribute('paused', ''); }

    /* ping(kind): the first card of that kind ("cleaner" or "delivery") answers with a soft ring, 2 px of Electric
       Blue on the screen, that fades out in 0.6 s. Returns false when the screen has no card of that kind. With
       reduce motion it draws nothing. One overlay per card, opacity only; the demo and the layout are not touched. */
    ping(kind) {
      const sim = this._sim, cards = this._cards, want = String(kind || '').toLowerCase();
      const i = sim && cards ? sim.robots.findIndex((r) => r.m.kind === want) : -1;
      if (i < 0) return false;
      const c = cards[i], card = c.el, box = card.offsetParent;
      if (this._reduced || !box || typeof card.animate !== 'function') return true;
      if (!c.ring || c.ring.parentNode !== box) {
        c.ring = document.createElement('i');
        c.ring.style.cssText = `position:absolute;z-index:2;border-radius:${this._def.wide ? 24 : 32}px;opacity:0;pointer-events:none`;
        box.append(c.ring);
      }
      const k = this._frame.getBoundingClientRect().width / this._def.w || 1;       // one frame pixel on the screen
      Object.assign(c.ring.style, { left: `${card.offsetLeft}px`, top: `${card.offsetTop}px`, width: `${card.offsetWidth}px`,
        height: `${card.offsetHeight}px`, boxShadow: `inset 0 0 0 ${Math.max(2, 2 / k).toFixed(2)}px #006CF5` });
      if (c.pinged) c.pinged.cancel();
      c.pinged = c.ring.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 600, easing: 'ease-out' });
      return true;
    }

    /* put the demo clock at a time (seconds from the start) without animating: for stills and checks */
    seek(sec) {
      if (!this._def) return;
      this._sim = new Sim(this._def, this.seed, this.auto);
      this._dropNotes();
      this._sim.advance(Math.max(0, +sec || 0));
      this._render(true);
      this._last = performance.now();
    }

    _build() {
      const def = (this._def = VARIANTS[this.variant]);
      const media = this.getAttribute('media');
      const base = media ? new URL(media.replace(/\/?$/, '/'), document.baseURI).href : new URL('media/', HERE).href;
      this.shadowRoot.innerHTML = `<style>${CSS}</style>${def.wide ? wideHtml(def, base) : frameHtml(def, base)}`;
      const root = (this._frame = this.shadowRoot.querySelector('.frame'));
      const keys = (el) => Object.fromEntries([...el.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
      this._noteBox = root.querySelector('.wnotes'); this._noteEls = new Map();
      if (def.wide) {
        this._head = keys(root.querySelector('.wchips'));
        this._cards = [...root.querySelectorAll('.wcard')].map((el) => ({
          el, k: keys(el), state: '', at: 0, txt: {},
          pill: Object.fromEntries(STATES.map((s) => [s, el.querySelector(`.wpill.s-${s}`)])),
          face: Object.fromEntries(STATES.map((s) => [s, el.querySelector(`.wface.s-${s}`)])),
        }));
        this._sim = new Sim(def, this.seed, this.auto);
        this._render(true);
        this._fit();
        return;
      }
      this._head = keys(root.querySelector('.bar'));
      this._cards = [...root.querySelectorAll('.card')].map((el, i) => ({
        el, k: keys(el), state: '', press: false, p: -1, at: 0, txt: {},
        pill: Object.fromEntries(STATES.map((s) => [s, el.querySelector(`.pill.s-${s}`)])),
        face: Object.fromEntries(STATES.map((s) => [s, el.querySelector(`.face.s-${s}`)])),
        btn: Object.fromEntries(STATES.map((s) => [s, el.querySelector(`.btn.s-${s}`)])),
        fill: el.querySelector('.fill'), bi: el.querySelector('.bi'),
      }));
      this._sim = new Sim(def, this.seed);
      this._render(true);
      this._fit();
    }

    _fit() {
      const f = this._frame, w = this.clientWidth, h = this.clientHeight;
      if (!f || !w || !h) return;
      const k = w / this._def.w;
      f.style.transform = `scale(${k})`;
      f.style.height = `${h / k}px`;
      f.classList.add('is-fit');
    }

    _sync() {
      const run = this.isConnected && !this.hasAttribute('paused') && this._inView && !document.hidden;
      if (this._frame) this._frame.style.setProperty('--tk', String(Math.min(1, Math.max(0.02, 1 / this.speed))));
      clearTimeout(this._timer); cancelAnimationFrame(this._raf);
      this._on = run;
      if (run) { this._last = performance.now(); this._wait(); }
    }

    /* one frame loop while the demo runs (the bars follow the clock); with reduce motion a slow timer instead */
    _wait() {
      if (this._reduced) this._timer = setTimeout(() => this._tick(), REDUCED_TICK);
      else this._raf = requestAnimationFrame(() => this._tick());
    }

    _tick() {
      if (!this._on) return;
      const now = performance.now(), dt = Math.min(this._reduced ? 1 : MAX_FRAME, Math.max(0, (now - this._last) / 1000));
      this._last = now;
      const events = this._sim.advance(dt * this.speed * (this._reduced ? REDUCED_RATE : 1));
      this._render(false);
      for (const detail of events) this.dispatchEvent(new CustomEvent('olv-fleet', { bubbles: true, composed: true, detail }));
      this._wait();
    }

    _dropNotes() {
      if (this._noteEls) for (const el of this._noteEls.values()) el.remove();
      this._noteEls = new Map();
    }

    /* variant c: the cards (pill, battery, the state line) and the notifications */
    _renderWide(still) {
      const sim = this._sim, root = this._frame, now = performance.now();
      if (still) root.classList.add('still');
      const put = (c, key, s) => { if (c.txt[key] !== s) { c.txt[key] = s; c.k[key].textContent = s; } };
      this._cards.forEach((c, i) => {
        const r = sim.robots[i], changed = c.state !== r.state;
        if (this._reduced && !still && !changed && now - c.at < REDUCED_GAP) return;
        c.at = still ? now - ((i * 900) % REDUCED_GAP) : now;
        if (changed) {
          for (const s of STATES) { const on = s === r.state; c.pill[s].classList.toggle('is-on', on); c.face[s].classList.toggle('is-on', on); }
          c.state = r.state; c.el.dataset.state = r.state;
        }
        put(c, 'bv', `${sim.batt(r)}%`);
        if (r.state === 'working' || r.state === 'issue') {      // a paused task keeps its line up to date behind the issue
          put(c, 'tt', r.task.title); put(c, 'pct', `${r.phase === 'done' ? 100 : Math.min(99, Math.floor(sim.progress(r)))}%`);
        }
        if (r.state === 'issue') put(c, 'paused', mmss(sim.paused(r)));
        else if (r.state === 'charging') put(c, 'chv', `${r.batt}%`);
      });
      const h = this._head;
      if (h.cw.textContent !== String(sim.counts.working)) h.cw.textContent = sim.counts.working;
      if (h.ci.textContent !== String(sim.counts.issues)) h.ci.textContent = sim.counts.issues;

      /* notifications: one element per note; its place is a transform, so a move is a slide */
      const box = this._noteBox, live = this._noteEls, quiet = still || this._reduced, seen = new Set(), fresh = [];
      sim.shown().forEach((n, slot) => {
        seen.add(n.id);
        let el = live.get(n.id);
        if (!el) {
          el = document.createElement('div');
          el.className = `wnote k-${n.kind} t-${n.type}${quiet ? '' : ' is-new'}`;
          el.innerHTML = '<i></i><div class="wnt"><p class="wn1"></p><p class="wn2"></p></div><span class="wn3"></span>';
          el.children[1].children[0].textContent = n.title; el.children[1].children[1].textContent = n.details;
          box.append(el); live.set(n.id, el);
          if (!quiet) fresh.push(el);
        }
        const label = sim.label(n);
        if (el._label !== label) { el._label = label; el.children[2].textContent = label; }
        if (el._slot !== slot) {
          el._slot = slot; el.dataset.slot = slot + 1;
          el.style.transform = `translateY(${slot * NOTE_STEP - (fresh.includes(el) ? NOTE_DROP : 0)}px)`;   // a new one starts a little above its place
        }
      });
      for (const [id, el] of live) {
        if (seen.has(id)) continue;
        live.delete(id);
        if (quiet) el.remove();
        else { el.classList.add('is-out'); setTimeout(() => el.remove(), 450); }   // it keeps data-slot: a layer without that place does not draw it
      }
      if (fresh.length) {
        void box.offsetWidth;
        for (const el of fresh) { el.classList.remove('is-new'); el.style.transform = `translateY(${el._slot * NOTE_STEP}px)`; }
      }
      if (still) { void root.offsetWidth; root.classList.remove('still'); }
    }

    _render(still) {
      const sim = this._sim, root = this._frame;
      if (!sim || !root) return;
      if (this._def.wide) { this._renderWide(still); return; }
      if (still) root.classList.add('still');
      const now = performance.now();
      const put = (c, key, s) => { if (c.txt[key] !== s) { c.txt[key] = s; c.k[key].textContent = s; } };
      this._cards.forEach((c, i) => {
        const r = sim.robots[i], changed = c.state !== r.state;
        if (this._reduced && !still && !changed && now - c.at < REDUCED_GAP) return;
        c.at = still ? now - ((i * 900) % REDUCED_GAP) : now;   // reduce motion: the cards never refresh together
        if (changed) {
          for (const s of STATES) { const on = s === r.state; c.pill[s].classList.toggle('is-on', on); c.face[s].classList.toggle('is-on', on); c.btn[s].classList.toggle('is-on', on); }
          c.state = r.state; c.el.dataset.state = r.state;
        }
        const press = r.phase === 'press' && !this._reduced && !still;
        if (c.press !== press) { c.press = press; for (const s of STATES) c.btn[s].classList.toggle('is-press', press && s === r.state); }
        const batt = sim.batt(r);
        put(c, 'bv', `${batt}%`);
        c.bi.classList.toggle('is-full', batt >= 90);
        if (r.state === 'working' || r.state === 'issue') {      // a paused task keeps its block up to date behind the issue
          const k = r.task, p = sim.progress(r), done = r.phase === 'done';
          put(c, 'tt', k.title); put(c, 'pct', `${done ? 100 : Math.min(99, Math.floor(p))}%`);   // counts up with the bar; 100 only when done
          put(c, 'sub', done ? 'Completed' : 'In progress');
          put(c, 'eta', done ? '' : `${Math.max(1, Math.round(k.total * (1 - p / 100)))} min left`);
          const x = Math.round(p * 100) / 10000;                 // the bar: a transform only, straight from the clock
          if (c.p !== x) { c.p = x; c.fill.style.transform = `scaleX(${x})`; }
        }
        if (r.state === 'issue') put(c, 'paused', `Paused for ${mmss(sim.paused(r))}`);
        else if (r.state === 'charging') { put(c, 'chg', `${r.batt}% charged · ${r.m.dock}`); put(c, 'rdy', `Ready in ~${chargeMin(r.batt)} min`); }
        else if (r.state === 'ready') put(c, 'ago', `Last task · ${sim.ago(r)} min ago`);
      });
      const h = this._head;
      if (h.cw.textContent !== String(sim.counts.working)) h.cw.textContent = sim.counts.working;
      if (h.ci.textContent !== String(sim.counts.issues)) h.ci.textContent = sim.counts.issues;
      if (still) { void root.offsetWidth; root.classList.remove('still'); }
    }
  }

  if (!customElements.get('olv-fleet-ui-6')) customElements.define('olv-fleet-ui-6', OlvFleetUi);
})();
