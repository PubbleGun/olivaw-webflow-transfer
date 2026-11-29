/* <olv-fleet-ui> — the simplified Robot Fleet interface on the screen of the hero tablet, v2 (14 Nov 2026).
   v2 against v1: task progress runs evenly (the bar and the percentage follow the demo clock on every frame, no
   eased steps) and the whole demo runs three times faster. Layout, strings, API and the two variants are those of v1.
   Plain JS, shadow DOM, no libraries. Built from Figma "Olivaw Design Vibe 01": variant a = frame 894:3537
   (1490 × 996, three columns, location row), variant b = frame 896:10786 (1760 × 1143, four columns, seven cards).

   <olv-fleet-ui variant="a"></olv-fleet-ui>

   variant   "a" (default) or "b"
   paused    stops the demo; play() / pause() set and remove it
   speed     clock factor of the demo, default 1 (tests: 20). Transitions get shorter with it
   seed      whole number, default 1: the same seed always gives the same run
   media     folder of the robot pictures, default "media/" next to this file

   The element fills its box. Inside, the interface is laid out at the size of the Figma frame and scaled to the
   width of the box; what is taller than the box is cut, and the rail keeps its bottom margin. Only ordinary layout:
   no fixed positions, no viewport units, so it can sit inside a transformed slot (<olv-device>).

   The demo is a small state machine with a seeded clock: progress grows at a steady pace (a task takes 10-15 s), a
   blocked route is reviewed and the robot works on, a ready robot gets a new task, a charging robot fills up,
   becomes ready and gets a task. It never restarts, so there is no jump. It stops off-screen, in a hidden tab and
   with the paused attribute. With "reduce motion" nothing is animated and the cards step at the slow pace of v1.
   All values are simulated demo data.

   API     el.play() · el.pause() · el.playing · el.time (seconds of the demo clock) · el.seek(seconds) for stills
           el.robots → [{ robot, state, index, id, name }] as they are now
           el.ping(kind) → the first card of that kind ("cleaner" or "delivery") answers with a soft ring for 0.6 s;
           false when the screen has no card of that kind (added 15 Nov 2026; it does not touch the demo)
   Event   "olv-fleet" (bubbles, composed) on every change of a robot's state:
           detail { robot, state, from, index, id, name, time } — state and from are "working", "issue", "ready" or
           "charging"; robot is the fleet id in lower case, with "-2" on the second card of the same robot
   Three colours can be re-pointed from outside to try the brand tokens: --olv-fleet-blue (#149BFF in the frames),
   --olv-fleet-bg (#E5EAED), --olv-fleet-card (#EFF2F3).
   Never change this file after it is published: copy the folder to v3 and change the copy. */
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
    constructor(def, seed) {
      this.t = 0;
      this.rnd = mulberry(seed * 7919 + 17);
      this.counts = { working: COUNTS.working, issues: COUNTS.issues };
      this.pool = { cleaner: 1, delivery: 0 };
      this.issue = null; this.lastIssue = null; this.issueFree = 0;
      this.events = [];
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
    }

    /* move the clock on by dt seconds; returns the state changes that happened */
    advance(dt) {
      const end = this.t + dt;
      for (let guard = 0; guard < 1e6; guard++) {
        let r = null;
        for (const q of this.robots) if (q.next <= end && (!r || q.next < r.next)) r = q;
        if (!r) break;
        this.t = Math.max(this.t, r.next);
        this._step(r);
      }
      this.t = end;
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
      this.events.push({ robot: r.key, state, from, index: r.i, id: r.m.id, name: r.m.name, time: +t.toFixed(2) });
    }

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
:host(:not([variant="b" i])) { aspect-ratio: 1490 / 996; }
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

/* a change is a dissolve: the new one comes in on top, then the old one goes */
.pill, .face, .prim .btn { opacity: 0; visibility: hidden; transition: opacity ${FADE} ${EASE} ${LATE}, visibility 0s linear ${GONE}, transform calc(.2s * var(--tk)) ${EASE}; }
.pill.is-on, .face.is-on, .prim .btn.is-on { opacity: 1; visibility: visible; z-index: 1; transition: opacity ${FADE} ${EASE}, visibility 0s, transform calc(.2s * var(--tk)) ${EASE}; }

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

  /* ------------------------------------------------------------------ the element */
  class OlvFleetUi extends HTMLElement {
    static get observedAttributes() { return ['variant', 'paused', 'speed', 'seed', 'media']; }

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
      this._sync();
    }

    get variant() { return (this.getAttribute('variant') || '').toLowerCase() === 'b' ? 'b' : 'a'; }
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
        c.ring.style.cssText = 'position:absolute;z-index:2;border-radius:32px;opacity:0;pointer-events:none';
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
      this._sim = new Sim(this._def, this.seed);
      this._sim.advance(Math.max(0, +sec || 0));
      this._render(true);
      this._last = performance.now();
    }

    _build() {
      const def = (this._def = VARIANTS[this.variant]);
      const media = this.getAttribute('media');
      const base = media ? new URL(media.replace(/\/?$/, '/'), document.baseURI).href : new URL('media/', HERE).href;
      this.shadowRoot.innerHTML = `<style>${CSS}</style>${frameHtml(def, base)}`;
      const root = (this._frame = this.shadowRoot.querySelector('.frame'));
      const keys = (el) => Object.fromEntries([...el.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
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

    _render(still) {
      const sim = this._sim, root = this._frame;
      if (!sim || !root) return;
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

  if (!customElements.get('olv-fleet-ui')) customElements.define('olv-fleet-ui', OlvFleetUi);
})();
