// The cards for two cached stories side by side. The first person is always
// drawn in the ink colour and the second in the accent colour.

import {
  DAYS, MONTHS, choice, clamp, clock, daysIn, distance, ease, nightsByHours, number, plural, report, scoreCard, text,
} from "./cards.js";

export function buildDuel(first, second, { units, results = [] }) {
  const a = first.summary, b = second.summary;
  // Two years of the same person are told apart by year.
  const same = first.name === second.name;
  const A = same ? `${first.name} ${a.year}` : first.name, B = same ? `${second.name} ${b.year}` : second.name;
  const cards = [], rounds = [];
  const both = (pick) => pick(a) && pick(b);

  // One round: two numbers, a winner, and a question about who it was.
  const round = ({ id, name, colours, title, ask, values, show, gap, lower = false, art, extra }) => {
    const [x, y] = values, tie = show(x) === show(y), winner = tie ? "Dead heat" : (lower ? x < y : x > y) ? A : B;
    rounds.push([name, tie ? "Tie" : winner]);
    cards.push({
      id, name, ...colours, duel: true, title, hero: winner, reel: [A, B], sub: tie ? "Nobody wins, nobody sulks" : gap(Math.abs(x - y)),
      quiz: !tie && choice(name, ask, [A, B], winner), facts: [[A, show(x)], [B, show(y)], extra].filter(Boolean), art,
    });
  };

  cards.push({
    id: "versus", name: "Head to head", ground: "#f3c53c", ink: "#2b1a05", accent: "#c8321c", duel: true,
    title: "Head to head", hero: `${A} vs ${B}`, sub: "Two watches. No mercy.",
    facts: [[A, period(a)], [B, period(b)]],
    art: (c, box, k, m) => rivals(c, box, k, m, a, b),
  });

  if (both((s) => s.steps)) round({
    id: "steps", name: "Daily steps", colours: { ground: "#e8512f", ink: "#fff3e2", accent: "#ffd05a" },
    title: "More steps on an average day", ask: "Who takes more steps on an average day?",
    values: [a.steps.average, b.steps.average], show: (n) => number(n), gap: (n) => `by ${number(n)} steps a day`,
    extra: ["Together", `${number(a.steps.total + b.steps.total)} steps`],
    art: (c, box, k, m) => mirrored(c, box, k, m, a.steps.months, b.steps.months, MONTHS.map((x) => x[0])),
  });

  if (both((s) => s.activities)) {
    const x = a.activities, y = b.activities;
    round({
      id: "active", name: "Active hours", colours: { ground: "#11584f", ink: "#eaf6e4", accent: "#ffb14a" },
      title: "More hours of activity a week", ask: "Who gets more hours of activity in a week?",
      values: [x.weekly, y.weekly], show: clock, gap: (n) => `by ${clock(n)} a week`,
      extra: ["Activities", `${number(x.count)} and ${number(y.count)}`],
      art: (c, box, k, m) => mirrored(c, box, k, m, x.weekdays, y.weekdays, DAYS.map((d) => d.slice(0, 3))),
    });
    // The sports you share, starting with the ones you share most.
    const theirs = new Map(y.sports.map((sport) => [sport.sport, sport]));
    const shared = x.sports.filter((sport) => theirs.has(sport.sport) && sport.duration && theirs.get(sport.sport).duration)
      .map((sport) => [sport, theirs.get(sport.sport)])
      .sort((p, q) => Math.min(q[0].duration, q[1].duration) - Math.min(p[0].duration, p[1].duration)).slice(0, 3);
    const colours = [
      { ground: "#f4b8c4", ink: "#4a0d2b", accent: "#d0213f" }, { ground: "#cfe8f7", ink: "#0d3350", accent: "#e0561b" },
      { ground: "#d8edb4", ink: "#23420f", accent: "#8a2fc0" },
    ];
    shared.forEach(([p, q], i) => {
      const far = p.distance > 0 && q.distance > 0;
      round({
        id: `sport-${i + 1}`, name: p.sport, colours: colours[i],
        title: `More hours of ${p.sport.toLowerCase()}`, ask: `Who has more hours of ${p.sport.toLowerCase()}?`,
        values: [p.duration, q.duration], show: clock, gap: (n) => `by ${clock(n)}`,
        extra: far ? ["Distance", `${distance(p.distance, units)} and ${distance(q.distance, units)}`] : ["Sessions", `${p.count} and ${q.count}`],
        art: (c, box, k, m) => towers(c, box, k, m, [p.duration, q.duration], [A, B]),
      });
    });
    round({
      id: "longest", name: "Longest activity", colours: { ground: "#1f3f8f", ink: "#eef0ff", accent: "#ff8d6b" },
      title: "The longest single activity", ask: "Who had the longest single activity?",
      values: [x.longest.duration, y.longest.duration], show: clock, gap: (n) => `by ${clock(n)}`,
      extra: ["Doing", x.longest.sport === y.longest.sport ? `${x.longest.sport}, both` : `${x.longest.sport} and ${y.longest.sport.toLowerCase()}`],
      art: (c, box, k, m) => rings(c, box, k, m, [x.longest.duration / 86400, y.longest.duration / 86400]),
    });
    round({
      id: "streak", name: "Activity streak", colours: { ground: "#ff9a3d", ink: "#3a1500", accent: "#c01a3a" },
      title: "Most days in a row with an activity", ask: "Who kept an activity streak going longer?",
      values: [x.streak.days, y.streak.days], show: (n) => plural(n, "day"), gap: (n) => `by ${plural(n, "day")}`,
      art: (c, box, k, m) => towers(c, box, k, m, [x.streak.days, y.streak.days], [A, B]),
    });
    if (x.early || y.early) round({
      id: "early", name: "Early starts", colours: { ground: "#ded3f5", ink: "#2c1660", accent: "#e0457b" },
      title: "More activities before 7 am", ask: "Who is out the door before 7 am more often?",
      values: [x.early, y.early], show: (n) => plural(n, "time"), gap: (n) => `by ${plural(n, "early alarm")}`,
      extra: ["After 8 pm", `${number(x.late)} and ${number(y.late)}`],
      art: (c, box, k, m) => towers(c, box, k, m, [x.early, y.early], [A, B]),
    });
  }

  if (both((s) => s.sleep)) round({
    id: "sleep", name: "Sleep", colours: { ground: "#1c1b4b", ink: "#e6e3ff", accent: "#ffb86b" },
    title: "More sleep on an average night", ask: "Who sleeps longer?",
    values: [a.sleep.average, b.sleep.average], show: clock, gap: (n) => `by ${plural(Math.max(1, Math.round(n / 60)), "minute")} a night`,
    art: (c, box, k, m) => mirrored(c, box, k, m, nightsByHours(a.sleep.daily), nightsByHours(b.sleep.daily), ["<5h", "5h", "6h", "7h", "8h", "9h+"]),
  });
  if (both((s) => s.heart)) round({
    id: "heart", name: "Resting heart rate", colours: { ground: "#8f1236", ink: "#ffe9e4", accent: "#ffc14d" },
    title: "The lower resting heart rate", ask: "Whose resting heart rate is lower?", lower: true,
    values: [a.heart.average, b.heart.average], show: (n) => `${n} bpm`, gap: (n) => `by ${n} bpm`,
    art: (c, box, k, m) => pulses(c, box, k, m, a.heart.months, b.heart.months),
  });

  if (both((s) => s.type) && a.type.name !== b.type.name) {
    const flip = (a.type.name.length + b.type.name.length) % 2, target = flip ? a : b, who = flip ? A : B;
    cards.push({
      id: "types", name: "Garmin types", ground: "#101014", ink: "#f8f1e4", accent: "#ffd23f", duel: true,
      title: `The ${target.type.name} is`, hero: who, reel: [A, B], sub: target.type.line,
      quiz: choice("Garmin type", `One of you is the ${target.type.name}. Who?`, [A, B], who),
      facts: [[A, a.type.name], [B, b.type.name]],
      art: (c, box, k, m) => overlap(c, box, k, m, a.type.traits, b.type.traits),
    });
  }
  if (both((s) => s.activities)) {
    const match = compatibility(a.activities, b.activities);
    cards.push({
      id: "match", name: "Compatibility", ground: "#ff7eb6", ink: "#3d0428", accent: "#fff27a",
      title: "Training partner compatibility", hero: `${match}%`, count: [match, (n) => `${Math.round(n)}%`],
      sub: match >= 80 ? "Get a room. With a treadmill." : match >= 55 ? "Would survive a long weekend" : match >= 30 ? "Better as pen pals" : "Never carpool to a race",
      quiz: {
        label: "Compatibility", ask: "How well would you two train together?",
        slider: {
          min: 0, max: 100, step: 1, start: 20, value: match, format: (n) => `${n}%`, close: (g) => Math.abs(g - match) <= 10,
          gap: (g) => `${plural(Math.abs(g - match), "point")} ${g > match ? "too hopeful" : "too gloomy"}`,
        },
      },
      facts: [], art: (c, box, k, m) => orbit(c, box, k, m, match / 100),
    });
  }

  const wins = [A, B].map((who) => rounds.filter(([, winner]) => winner === who).length);
  if (rounds.length) cards.push({
    id: "winner", name: "Final result", ground: "#f2ead8", ink: "#14213d", accent: "#d62828", duel: true, late: true,
    title: "And the winner is", hero: wins[0] === wins[1] ? "Nobody" : wins[0] > wins[1] ? A : B, reel: [A, B],
    sub: wins[0] === wins[1] ? `${wins[0]} each. Rematch next year.` : `${Math.max(...wins)} rounds to ${Math.min(...wins)}`,
    quiz: wins[0] !== wins[1] && choice("Overall winner", "You've seen the rounds. Who won overall?", [A, B], wins[0] > wins[1] ? A : B),
    facts: [[A, plural(wins[0], "round")], [B, plural(wins[1], "round")]],
    art: (c, box, k, m) => report(c, box, k, m, rounds),
  });
  if (results.length) cards.push(scoreCard(results, true));
  return cards;
}

const period = (s) => s.partial ? `${s.year}, to ${Number(s.end.slice(8))} ${MONTHS[Number(s.end.slice(5, 7)) - 1].slice(0, 3)}` : String(s.year);

// Entirely unscientific: overlap in sports, in weekdays, and in how early you start.
function compatibility(x, y) {
  const shares = (act) => Object.fromEntries(act.sports.map((s) => [s.sport, s.duration / (act.duration || 1)]));
  const p = shares(x), q = shares(y);
  const sports = Object.keys(p).reduce((sum, sport) => sum + Math.min(p[sport], q[sport] || 0), 0);
  const days = x.weekdays.reduce((sum, value, i) => sum + Math.min(value / (x.duration || 1), y.weekdays[i] / (y.duration || 1)), 0);
  const clocks = 1 - (Math.abs(x.early / x.count - y.early / y.count) + Math.abs(x.late / x.count - y.late / y.count)) / 2;
  return Math.round(100 * clamp(sports * 0.5 + days * 0.25 + clocks * 0.25));
}

// The drawings

// The first person's year points outwards and the second's inwards.
function rivals(c, box, k, m, a, b) {
  const daily = (s) => s.steps?.daily || s.activities?.daily || s.sleep.daily;
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2, middle = r * 0.6;
  c.lineCap = "round";
  c.lineWidth = r / 480 * 3.4;
  for (const [s, reach, colour] of [[a, r * 0.38, k.ink], [b, -r * 0.42, k.accent]]) {
    const values = daily(s), max = Math.max(...values, 1), days = daysIn(s.year);
    c.strokeStyle = colour;
    values.forEach((value, i) => {
      const angle = i / days * 2 * Math.PI - Math.PI / 2, from = middle + Math.sign(reach) * 5, to = from + reach * m.mix(i, value / max, i / days);
      c.beginPath();
      c.moveTo(cx + from * Math.cos(angle), cy + from * Math.sin(angle));
      c.lineTo(cx + to * Math.cos(angle), cy + to * Math.sin(angle));
      c.stroke();
    });
  }
}

// First person up, second person down, on one scale.
function mirrored(c, box, k, m, up, down, labels) {
  const max = Math.max(...up, ...down, 1), slot = box.w / up.length, middle = box.y + box.h / 2, reach = box.h / 2 - 28;
  labels.forEach((label, i) => {
    const x = box.x + i * slot + slot * 0.08, order = i / labels.length;
    const high = Math.max(3, reach * clamp(m.mix(i, up[i] / max, order))), low = Math.max(3, reach * clamp(m.mix(i + 20, down[i] / max, order)));
    c.fillStyle = k.ink;
    c.fillRect(x, middle - 26 - high, slot * 0.84, high);
    text(c, label, x + slot * 0.42, middle + 11, { size: 30, weight: 700, align: "center", max: slot * 1.05 });
    c.fillStyle = k.accent;
    c.fillRect(x, middle + 26, slot * 0.84, low);
  });
}

// A race to the top. Both climb together, so the winner is only clear at the end.
function towers(c, box, k, m, values, names) {
  const max = Math.max(...values, 1), wide = Math.min(box.w * 0.4, 330), floor = box.y + box.h - 58, gap = box.w - 2 * wide, climbed = m.done ? 1 : ease(m.p);
  values.forEach((value, i) => {
    const goal = value / max * (floor - box.y), x = box.x + i * (wide + gap);
    const height = Math.max(6, m.hidden || m.p === 0 ? m.mix(i, 0) * (floor - box.y) : Math.min(goal, climbed * (floor - box.y)));
    c.fillStyle = i ? k.accent : k.ink;
    const slab = Math.max(10, (floor - box.y) / 24);
    for (let y = 0; y < height; y += slab) c.fillRect(x, floor - Math.min(height, y + slab - 5), wide, Math.min(slab - 5, height - y));
    c.fillStyle = k.ink;
    text(c, names[i], x + wide / 2, box.y + box.h - 6, { size: 38, weight: 700, align: "center", max: wide });
  });
}

function rings(c, box, k, m, shares) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2 - 30, scale = Math.max(...shares) > 0.5 ? 1 : 0.5 / Math.max(...shares, 0.01);
  c.lineWidth = r * 0.24;
  shares.forEach((share, i) => {
    const radius = r * (i ? 0.62 : 0.95), start = -Math.PI / 2 + (m.hidden ? m.time * (i ? -1.4 : 1.4) : 0);
    c.strokeStyle = i ? k.accent : k.ink;
    c.globalAlpha = 0.18;
    c.beginPath(); c.arc(cx, cy, radius, 0, 2 * Math.PI); c.stroke();
    c.globalAlpha = 1;
    c.beginPath(); c.arc(cx, cy, radius, start, start + 2 * Math.PI * clamp(m.mix(i, Math.min(1, share * scale) * 0.96))); c.stroke();
  });
}

function pulses(c, box, k, m, one, two) {
  const known = [...one, ...two].filter((v) => v !== null), low = Math.min(...known) - 1, high = Math.max(...known) + 1;
  const slot = box.w / 12, floor = box.y + box.h - 90, roof = box.y + 60;
  [one, two].forEach((values, who) => {
    const points = values.map((v, i) => v === null ? null
      : [box.x + (i + 0.5) * slot, floor - m.mix(i + who * 20, (v - low) / (high - low), i / 12) * (floor - roof)]);
    c.strokeStyle = c.fillStyle = who ? k.accent : k.ink;
    c.lineWidth = 11;
    c.lineJoin = c.lineCap = "round";
    c.beginPath();
    points.forEach((q, i) => q && (points[i - 1] ? c.lineTo(...q) : c.moveTo(...q)));
    c.stroke();
    points.forEach((q) => { if (q) { c.beginPath(); c.arc(...q, 13, 0, 2 * Math.PI); c.fill(); } });
    [low + 1, high - 1].forEach((v, i) => {
      c.fillStyle = k.ink;
      if (!who && (m.done || m.p >= 1)) text(c, `${Math.round(v)} bpm`, box.x + box.w, i ? roof - 28 : floor + 44, { size: 28, weight: 600, align: "right" });
    });
  });
  c.fillStyle = k.ink;
  MONTHS.forEach((month, i) => text(c, month[0], box.x + (i + 0.5) * slot, box.y + box.h, { size: 32, weight: 600, align: "center" }));
}

// Both trait maps on top of each other.
function overlap(c, box, k, m, one, two) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2;
  [one, two].forEach((traits, who) => {
    c.strokeStyle = who ? k.accent : k.ink;
    for (let j = 1; j <= 9; j++) {
      c.lineWidth = j === 9 ? 7 : 2.5;
      c.beginPath();
      for (let i = 0; i <= 220; i++) {
        const angle = i / 220 * 2 * Math.PI, slot = i / 220 * traits.length, n = Math.floor(slot) % traits.length, f = slot - Math.floor(slot), s = f * f * (3 - 2 * f);
        const trait = traits[n] * (1 - s) + traits[(n + 1) % traits.length] * s, depth = j / 9;
        const size = r * depth * m.mix(j + who * 20, 0.4 + 0.55 * trait * depth + 0.04 * Math.sin(angle * 4 + j * 0.5 + (m.done ? 0 : m.time)));
        c[i ? "lineTo" : "moveTo"](cx + size * Math.cos(angle - Math.PI / 2), cy + size * Math.sin(angle - Math.PI / 2));
      }
      c.stroke();
    }
  });
}

// Two circles that overlap by exactly the score.
function orbit(c, box, k, m, match) {
  const r = Math.min(box.w / 4, box.h / 2) * 0.94, now = clamp(m.mix(0, match)), apart = 2 * r * (1 - now);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, turn = m.done ? 0 : Math.sin(m.time * 1.5) * 0.12 * (1 - m.p);
  const spots = [-1, 1].map((side) => [cx + side * apart / 2 * Math.cos(turn), cy + side * apart / 2 * Math.sin(turn)]);
  c.fillStyle = k.ink;
  for (const [x, y] of spots) { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); }
  c.save();
  c.beginPath(); c.arc(...spots[0], r, 0, 2 * Math.PI); c.clip();
  c.fillStyle = k.accent;
  c.beginPath(); c.arc(...spots[1], r, 0, 2 * Math.PI); c.fill();
  c.restore();
}
