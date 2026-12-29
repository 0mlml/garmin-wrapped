// What each card says, and how it is drawn. The same drawing code runs the live
// show (at any moment p between 0 and 1) and the saved images (at p = 1).

export const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const REPOSITORY = "0mlml/garmin-wrapped";
const GITHUB_MARK = "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";
const COMMON = ["Running", "Cycling", "Walking", "Strength training", "Lap swimming", "Hiking", "Yoga"];

export const number = (n, digits = 0) => n.toLocaleString("en", { maximumFractionDigits: digits });
export const plural = (n, word) => `${number(n)} ${n === 1 ? word : word.endsWith("y") && word !== "day" ? word.slice(0, -1) + "ies" : word + "s"}`;
const day = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[monthOf(iso)].slice(0, 3)}`;
const monthOf = (iso) => Number(iso.slice(5, 7)) - 1;
const span = (streak) => streak.days === 1 ? day(streak.start) : `${day(streak.start)} to ${day(streak.end)}`;
export const top = (values) => values.indexOf(Math.max(...values));
export const clamp = (x) => Math.max(0, Math.min(1, x));
export const ease = (x) => 1 - (1 - x) ** 3;
export const daysIn = (year) => year % 4 === 0 ? 366 : 365;

export function clock(seconds) {
  const minutes = Math.round(seconds / 60), h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}
export function distance(metres, units) {
  const value = metres / (units === "imperial" ? 1609.344 : 1000);
  return `${number(value, value < 100 ? 1 : 0)} ${units === "imperial" ? "mi" : "km"}`;
}
export const climb = (metres, units) => units === "imperial" ? `${number(metres * 3.28084)} ft` : `${number(metres)} m`;

export function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export const choice = (label, ask, options, answer) => ({ label, ask, options, answer: options.indexOf(answer) });
// The right answer plus up to three others.
export const lineup = (answer, others) => [answer, ...shuffled(others.filter((x) => x !== answer)).slice(0, 3)];

export function buildCards(s, { units, personal, results = [] }) {
  const { steps, activities: act, sleep, heart, grade, type } = s;
  const cards = [];
  const add = (card) => cards.push({ ...card, facts: (card.facts || []).filter(Boolean) });

  const daily = steps?.daily || act?.daily || sleep?.daily;
  if (!daily) return cards;
  add({
    id: "year", name: "The year", ground: "#f3c53c", ink: "#2b1a05", accent: "#c8321c", cover: true,
    title: s.partial ? `My year so far, to ${day(s.end)}` : "My year", hero: String(s.year),
    sub: `One line per day, longer for more ${steps ? "steps" : act ? "activity" : "sleep"}`,
    art: (c, box, k, m) => dial(c, box, k, m, daily, daysIn(s.year)),
  });

  if (steps) add({
    id: "steps", name: "Steps", ground: "#e8512f", ink: "#fff3e2", accent: "#ffd05a",
    title: "I took", hero: number(steps.total), sub: "steps", count: [steps.total, (n) => number(Math.round(n))],
    quiz: {
      label: "Total steps", ask: `How many steps did you take${s.partial ? " so far" : ""} this year?`,
      slider: {
        min: 0, max: Math.max(6e6, Math.ceil(steps.total * 1.4 / 1e6) * 1e6), step: 50000, start: 1e6, value: steps.total,
        format: (n) => number(n), close: (g) => Math.abs(g - steps.total) <= steps.total * 0.1,
        gap: (g) => `${Math.max(1, Math.round(Math.abs(g - steps.total) / steps.total * 100))}% ${g > steps.total ? "too high" : "too low"}`,
      },
    },
    facts: [
      steps.distance > 0 && ["That's about", distance(steps.distance, units)],
      ["Daily average", number(steps.average)],
      [`Best day, ${day(steps.best.date)}`, number(steps.best.steps)],
    ],
    art: (c, box, k, m) => bars(c, box, k, m, steps.months, MONTHS.map((x) => x[0])),
  });

  if (act) {
    add({
      id: "activities", name: "Activities", ground: "#11584f", ink: "#eaf6e4", accent: "#ffb14a",
      title: "I recorded", hero: number(act.count), sub: act.count === 1 ? "activity" : "activities",
      count: [act.count, (n) => number(Math.round(n))],
      facts: [
        ["Activity time", `${number(act.duration / 3600)} hours`],
        act.distance > 0 && ["Distance", distance(act.distance, units)],
        act.elevation > 0 && ["Climbed", climb(act.elevation, units)],
      ],
      art: (c, box, k, m) => dayGrid(c, box, k, m, act.daily, daysIn(s.year)),
    });
    const sports = act.sports.slice(0, 5), names = act.sports.map((x) => x.sport), first = names[0];
    const pool = names.length >= 4 ? names.slice(0, 6) : [...names, ...shuffled(COMMON.filter((x) => !names.includes(x))).slice(0, 4 - names.length)];
    add({
      id: "sports", name: "Sports", ground: "#f4b8c4", ink: "#4a0d2b", accent: "#d0213f",
      title: "I spent the most time on", hero: first, reel: shuffled(pool),
      sub: `${clock(sports[0].duration)} over ${plural(sports[0].count, "activity")}`,
      quiz: choice("Top sport", "Which one got the most hours out of you?", shuffled(lineup(first, pool)), first),
      facts: [["Different sports", number(act.sports.length)], ["Days with an activity", number(act.active_days)]],
      art: (c, box, k, m) => ranking(c, box, k, m, sports),
    });
    const l = act.longest, months = MONTHS.slice(0, monthOf(s.end) + 1), month = MONTHS[monthOf(l.date)];
    add({
      id: "longest", name: "Longest activity", ground: "#1f3f8f", ink: "#eef0ff", accent: "#ff8d6b",
      title: `My longest activity, ${day(l.date)}`, asking: "My longest activity", hero: clock(l.duration),
      count: [l.duration, clock], sub: (personal && [l.name, l.location].filter(Boolean).join(", ")) || l.sport,
      quiz: months.length > 1 && choice("Biggest effort", "When was your longest activity?",
        lineup(month, months).sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b)), month),
      facts: [
        ["Sport", l.sport],
        l.distance > 0 && ["Distance", distance(l.distance, units)],
        l.elevation > 0 && ["Climbed", climb(l.elevation, units)],
      ],
      art: (c, box, k, m) => dayRing(c, box, k, m, l.duration),
    });
    const weekday = DAYS[top(act.weekdays)];
    add({
      id: "rhythm", name: "Rhythm", ground: "#ded3f5", ink: "#2c1660", accent: "#6a35d4",
      title: "My most active day of the week", hero: weekday, reel: DAYS, sub: `${number(Math.max(...act.weekdays) / 3600)} hours in total`,
      quiz: choice("Busiest weekday", "Which day do you move the most?", DAYS, weekday),
      facts: [["Busiest month", MONTHS[top(act.months)]], ["Active that month", `${number(Math.max(...act.months) / 3600)} hours`]],
      art: (c, box, k, m) => bars(c, box, k, m, act.weekdays, DAYS.map((d) => d.slice(0, 3))),
    });
  }

  const streak = act?.streak, goal = steps?.goal_streak;
  if ((goal?.days || 0) > 1 || (streak?.days || 0) > 1) {
    const useGoal = (goal?.days || 0) >= (streak?.days || 0), main = useGoal ? goal : streak;
    add({
      id: "streak", name: "Streak", ground: "#ff9a3d", ink: "#3a1500", accent: "#a81d10",
      title: useGoal ? "I hit my step goal" : "I recorded an activity", hero: plural(main.days, "day"), sub: "in a row",
      count: [main.days, (n) => plural(Math.round(n), "day")],
      facts: [
        ["When", span(main)],
        steps?.goal_days > 0 && ["Days I hit my step goal", number(steps.goal_days)],
        useGoal && streak && ["Longest activity streak", plural(streak.days, "day")],
      ],
      art: (c, box, k, m) => dots(c, box, k, m, main.days),
    });
  }
  if (sleep) add({
    id: "sleep", name: "Sleep", ground: "#1c1b4b", ink: "#e6e3ff", accent: "#9db7ff",
    title: "On an average night I slept", hero: clock(sleep.average), sub: `across ${plural(sleep.nights, "night")}`,
    count: [sleep.average, clock],
    quiz: {
      label: "Average sleep", ask: "How long do you sleep on an average night?",
      slider: {
        min: 4 * 3600, max: 11 * 3600, step: 300, start: 5 * 3600, value: sleep.average, format: clock,
        close: (g) => Math.abs(g - sleep.average) <= 20 * 60,
        gap: (g) => `${Math.max(1, Math.round(Math.abs(g - sleep.average) / 60))} minutes ${g > sleep.average ? "too long" : "too short"}`,
      },
    },
    facts: [
      ["Total", `${number(sleep.total / 86400)} days asleep`],
      [`Best night, ${day(sleep.best.date)}`, clock(sleep.best.duration)],
      sleep.best.score && ["Sleep score that night", number(sleep.best.score)],
    ],
    art: (c, box, k, m) => bars(c, box, k, m, nightsByHours(sleep.daily), ["<5h", "5h", "6h", "7h", "8h", "9h+"]),
  });
  if (heart) {
    const known = heart.months.filter((v) => v !== null), change = known.at(-1) - known[0];
    const went = change < 0 ? "Down" : "Up";
    add({
      id: "heart", name: "Resting heart rate", ground: "#8f1236", ink: "#ffe9e4", accent: "#ff9c8a",
      title: "My resting heart rate averaged", hero: `${heart.average} bpm`, sub: "Monthly average",
      count: [heart.average, (n) => `${Math.round(n)} bpm`],
      quiz: Math.abs(change) >= 1 && choice("Heart rate trend", "From the first month to the last, where did it go?", ["Up", "Down"], went),
      facts: [["Lowest day", `${heart.lowest} bpm`], known.length > 1 && ["First month to last", `${Math.round(known[0])} to ${Math.round(known.at(-1))} bpm`]],
      art: (c, box, k, m) => line(c, box, k, m, heart.months),
    });
  }
  if (grade) add({
    id: "grade", name: "Activity grade", ground: "#f2ead8", ink: "#14213d", accent: "#d62828", stamp: true,
    title: "My activity grade", hero: grade.letter, sub: grade.remark, late: true,
    quiz: choice("Activity grade", "The watch has marked your year. What did you get?", ["A", "B", "C", "D"], grade.letter[0]),
    art: (c, box, k, m) => report(c, box, k, m, grade.subjects.map((x) => [x.name, x.letter])),
  });
  if (type) add({
    id: "type", name: "Garmin type", ground: "#101014", ink: "#f8f1e4", accent: "#ffd23f", box: true,
    title: "What kind of Garmin user am I?", hero: type.name, lines: true, sub: type.line, late: true, reel: shuffled(type.all),
    quiz: choice("Garmin type", "The black box has decided. Which one are you?", shuffled(lineup(type.name, [type.second, ...type.all]).slice(0, 4)), type.name),
    facts: [...type.evidence.map((x) => [x]), [`With a hint of ${type.second}`]].slice(0, 4),
    art: (c, box, k, m) => fingerprint(c, box, k, m, type.traits),
  });
  if (results.length) cards.push(scoreCard(results));
  return cards;
}

// How the quizzes went. "we" when two people are playing.
export function scoreCard(results, together = false) {
  const right = results.filter((x) => x.right).length, share = right / results.length;
  return {
    id: "score", name: "Quiz score", ground: "#b9e25a", ink: "#16290c", accent: "#d3341f", facts: [],
    title: together ? "How well we know each other" : "How well I know myself",
    hero: `${right} of ${results.length}`, count: [right, (n) => `${Math.round(n)} of ${results.length}`],
    sub: together
      ? share === 1 ? "Have you been reading our watches?" : share >= 0.5 ? "Friends, apparently" : "Have we even met?"
      : share === 1 ? "The watch is a little afraid of me" : share >= 0.6 ? "Suspiciously self-aware" : share >= 0.3 ? "We've met, briefly" : "A stranger to myself",
    art: (c, box, k, m) => report(c, box, k, m, results.map((x) => [x.label, x.right ? "✓" : "✗"])),
  };
}

export const describe = (card) => [card.title, card.hero, card.sub, ...card.facts.map((f) => f.join(": "))].join(". ");

// Layouts, in card units. The live show uses "wide" stretched to the window.
function layout(shape, width) {
  if (shape === "wide") {
    const W = width || 1600, column = W * 0.47;
    return {
      W, H: 900, x: 90, column, title: 170, hero: 345, heroSize: 190, sub: 420, art: { x: 90 + column + 70, y: 120, w: W - column - 250, h: 640 },
      facts: 530, step: 74, rows: true, label: 32, value: 42, foot: 850, small: 24, text: 40,
    };
  }
  if (shape === "square") return {
    W: 1080, H: 1080, x: 84, column: 912, title: 105, hero: 252, heroSize: 160, sub: 340, art: { x: 84, y: 396, w: 912, h: 374 },
    facts: 872, rows: false, foot: 1026, small: 26, text: 46,
  };
  return {
    W: 1080, H: 1920, x: 84, column: 912, title: 235, hero: 440, heroSize: 210, sub: 535, art: { x: 84, y: 620, w: 912, h: 670 },
    facts: 1400, step: 106, rows: true, label: 38, value: 54, foot: 1790, small: 26, text: 46,
  };
}

// p: how far the reveal has got. hidden: the answer isn't in yet, so show only noise.
// guess: text to show in place of the hidden headline. Returns the reel position, for ticking sounds.
export function drawCard(canvas, card, shape, { p = 1, time = 0, scale = 1, width, live = false, hidden = false, noisy = false, level = 1, guess } = {}) {
  const L = layout(shape, width), c = canvas.getContext("2d");
  const w = Math.round(L.W * scale), h = Math.round(L.H * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.globalAlpha = 1;
  c.clearRect(0, 0, L.W, L.H);
  if (!live) { c.fillStyle = card.ground; c.fillRect(0, 0, L.W, L.H); }
  c.fillStyle = card.ink;

  const done = p >= 1 && !hidden;
  const at = (a, b) => hidden ? 0 : clamp((p - a) / (b - a));
  const heroAt = card.late ? at(0.62, 0.86) : at(0.04, 0.7), artAt = card.late ? at(0, 0.6) : at(0.08, 0.78), restAt = at(card.late ? 0.86 : 0.7, 1);
  const wave = (i) => (0.46 + 0.34 * Math.sin(time * (1.6 + (i * 7 % 5) * 0.55) + i * 1.7)) * level;
  const motion = {
    p: artAt, done, hidden, time,
    // From noise (or nothing) to the real value; order staggers the arrivals.
    mix: (i, real, order = 0) => {
      const start = noisy && !done ? wave(i) : 0;
      return start + (real - start) * (done ? 1 : ease(clamp(artAt * 1.6 - order * 0.6)));
    },
  };

  const entrance = hidden || done ? 1 : noisy ? 1 : ease(at(0, 0.12));
  c.globalAlpha = entrance;
  if (card.cover && shape !== "wide") {
    drawCover(c, card, L, motion);
    return 0;
  }
  text(c, hidden || !done && restAt === 0 ? card.asking || card.title : card.title, L.x, L.title, { size: L.text, weight: 600, max: L.column });
  c.globalAlpha = 1;

  // Headline
  let reel = 0, shown = card.hero;
  if (hidden) shown = guess ?? "?";
  else if (heroAt < 1) {
    if (heroAt === 0 && (noisy || card.late)) shown = card.stamp || !noisy ? "" : "?";
    else if (card.reel) {
      reel = Math.floor(ease(heroAt) * 30);
      shown = card.reel[reel % card.reel.length];
    } else if (card.count) shown = card.count[1](card.count[0] * (1 - (1 - heroAt) ** 4));
  }
  const two = card.lines && shown.includes(" "), size = L.heroSize * (two ? 0.78 : 1), gap = two ? size * 0.92 : 0;
  c.save();
  if (card.stamp && !hidden) {
    const slam = ease(clamp(heroAt * 2.2)), cx = L.x + 110;
    c.globalAlpha = clamp(heroAt * 6);
    c.fillStyle = card.accent;
    c.translate(cx, L.hero - 60);
    c.rotate(-0.09);
    c.scale(1 + (1 - slam) * 4, 1 + (1 - slam) * 4);
    c.translate(-cx, -(L.hero - 60));
  } else if (!card.count && !card.reel && heroAt < 1 && !hidden) {
    c.globalAlpha = heroAt;
    c.translate(0, (1 - ease(heroAt)) * 90);
  }
  if (guess && hidden) c.fillStyle = card.accent;
  const style = { size, weight: 800, tight: true, max: L.column };
  if (two) {
    const [one, ...rest] = shown.split(" "), y = L.hero - (shape === "wide" ? 30 : 40);
    text(c, one, L.x - 5, y, style);
    text(c, rest.join(" "), L.x - 5, y + gap, style);
  } else text(c, shown, L.x - 5, L.hero, style);
  c.restore();

  // Everything below the headline moves down to make room for a second line.
  let y = L.sub + (card.lines ? gap || size * 0.92 : 0) - (card.lines ? 30 : 0);
  c.globalAlpha = restAt;
  if (card.lines) y += (paragraph(c, card.sub, L.x, y, L.column, { size: L.text, weight: 600 }) - 1) * L.text * 1.25;
  else text(c, card.sub, L.x, L.sub, { size: L.text, weight: 600, max: L.column });
  c.globalAlpha = 1;

  const box = { ...L.art };
  if (card.lines && shape !== "wide") { box.h -= y + 40 - box.y; box.y = y + 40; }
  c.save();
  if (card.box && !done && (hidden || artAt < 0.55)) blackBox(c, box, card, time, artAt / 0.55);
  else card.art(c, box, card, card.box && !done ? { ...motion, p: clamp((artAt - 0.55) / 0.45), mix: (i, real) => real * ease(clamp((artAt - 0.55) / 0.45)) } : motion);
  c.restore();
  c.globalAlpha = 1;

  drawFacts(c, card, L, shape, y, restAt);
  if (!live) footer(c, card, L);
  c.globalAlpha = 1;
  return reel;
}

function drawFacts(c, card, L, shape, below, shown) {
  if (!card.facts.length || !shown) return;
  c.fillStyle = card.ink;
  const each = (i) => clamp(shown * 2 - i * 0.35);
  if (card.lines) { // Evidence: full sentences, one per row.
    const start = shape === "wide" ? below + 68 : shape === "square" ? 836 : L.facts, step = { wide: 48, square: 46, tall: 84 }[shape];
    card.facts.forEach(([value], i) => {
      c.globalAlpha = each(i);
      c.fillStyle = card.accent;
      c.fillRect(L.x, start + i * step - 16, 20, 5);
      c.fillStyle = card.ink;
      text(c, value, L.x + 38, start + i * step, { size: shape === "tall" ? 38 : 30, weight: 500, max: L.column - 38 });
    });
  } else if (L.rows) {
    card.facts.forEach(([label, value], i) => {
      const y = L.facts + i * L.step;
      c.globalAlpha = each(i);
      const used = text(c, value, L.x + L.column, y, { size: L.value, weight: 700, align: "right", max: L.column * 0.55 });
      const inset = swatch(c, card, i, L.x, y, L.label);
      text(c, label, L.x + inset, y, { size: L.label, weight: inset ? 700 : 500, max: L.column - used - 30 - inset });
    });
  } else {
    const width = L.column / card.facts.length;
    card.facts.forEach(([label, value], i) => {
      c.globalAlpha = each(i);
      text(c, value, L.x + i * width, L.facts, { size: 50, weight: 700, max: width - 28 });
      const inset = swatch(c, card, i, L.x + i * width, L.facts + 46, 29);
      text(c, label, L.x + i * width + inset, L.facts + 46, { size: 29, weight: inset ? 700 : 500, max: width - 28 - inset });
    });
  }
}

// In a comparison the first two facts are the two people, so they double as the key.
function swatch(c, card, i, x, y, size) {
  if (!card.duel || i > 1) return 0;
  c.fillStyle = i ? card.accent : card.ink;
  c.fillRect(x, y - size * 0.72, size * 0.8, size * 0.8);
  c.fillStyle = card.ink;
  return size * 1.2;
}

function drawCover(c, card, L, motion) {
  const tall = L.H > L.W, cx = L.W / 2, r = tall ? 480 : 390, cy = tall ? 960 : 545;
  text(c, card.title, cx, tall ? 300 : 105, { size: tall ? 64 : 50, weight: 700, align: "center" });
  card.art(c, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, card, motion);
  c.fillStyle = card.ink;
  text(c, card.hero, cx, cy + (tall ? 62 : 52), { size: tall ? 180 : 148, weight: 800, align: "center", tight: true, max: r * 0.93 });
  text(c, card.sub, cx, tall ? 1600 : 975, { size: tall ? 38 : 30, weight: 500, align: "center" });
  footer(c, card, L);
}

function footer(c, card, L) {
  const size = L.small * 1.35;
  c.fillStyle = card.ink;
  c.globalAlpha = 0.85;
  c.save();
  c.translate(L.x, L.foot - size * 0.8);
  c.scale(size / 16, size / 16);
  c.fill(new Path2D(GITHUB_MARK));
  c.restore();
  text(c, REPOSITORY, L.x + size * 1.35, L.foot, { size: L.small, weight: 600 });
  c.globalAlpha = 1;
}

// The spinning dial on the first page. bend is the pointer's angle, or null.
export function drawIdle(canvas, { width, scale, time, ink, accent, bend, busy }) {
  const c = canvas.getContext("2d"), w = Math.round(width * scale), h = Math.round(900 * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, width, 900);
  if (width < 1000) return;
  const cx = width * 0.74, cy = 450, inner = 190, count = 365, spin = time * (busy ? 0.7 : 0.04);
  c.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const angle = i / count * 2 * Math.PI + spin;
    let size = 34 + 46 * (0.5 + 0.5 * Math.sin(i * 0.13 + time * 1.3)) + 38 * (0.5 + 0.5 * Math.sin(i * 0.51 - time * 2.1)) + (i * 37 % 29);
    if (busy) size *= 0.75 + 0.6 * Math.abs(Math.sin(time * 5 + i * 0.05));
    if (bend !== null) {
      const off = Math.atan2(Math.sin(angle - bend), Math.cos(angle - bend));
      size += 95 * Math.exp(-off * off * 18);
    }
    c.strokeStyle = i % 73 === 0 ? accent : ink;
    c.lineWidth = i % 73 === 0 ? 7 : 2.8;
    c.beginPath();
    c.moveTo(cx + inner * Math.cos(angle), cy + inner * Math.sin(angle));
    c.lineTo(cx + (inner + size) * Math.cos(angle), cy + (inner + size) * Math.sin(angle));
    c.stroke();
  }
}

// Shrinks to fit the width, then shortens as a last resort. Returns the width used.
export function text(c, value, x, y, { size, weight, align = "left", max = 912, tight = false }) {
  const set = (px) => {
    c.font = `${weight} ${px}px ${FONT}`;
    if ("letterSpacing" in c) c.letterSpacing = tight ? `${-px * 0.035}px` : "0px";
  };
  const smallest = size * (tight ? 0.3 : 0.5);
  set(size);
  while (c.measureText(value).width > max && size > smallest) {
    set(size = Math.max(smallest, Math.min(size * max / c.measureText(value).width, size * 0.98)));
  }
  if (c.measureText(value).width > max) {
    while (value.length > 1 && c.measureText(value + "…").width > max) value = value.slice(0, -1);
    value = value.trimEnd() + "…";
  }
  c.textAlign = align;
  c.fillText(value, x, y);
  return c.measureText(value).width;
}

function paragraph(c, value, x, y, max, style) {
  c.font = `${style.weight} ${style.size}px ${FONT}`;
  if ("letterSpacing" in c) c.letterSpacing = "0px";
  const lines = [""];
  for (const word of value.split(" ")) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (c.measureText(next).width > max) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  lines.forEach((row, i) => text(c, row, x, y + i * style.size * 1.25, { ...style, max }));
  return lines.length;
}

// The drawings

export function dial(c, box, k, m, values, days) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2, inner = r * 0.54;
  const max = Math.max(...values, 1), best = top(values);
  c.lineCap = "round";
  for (let i = 0; i < days; i++) {
    const value = values[i] || 0, star = i === best && m.p >= 0.9 || i === best && m.done;
    const angle = i / days * 2 * Math.PI - Math.PI / 2, end = inner + 6 + r * 0.44 * m.mix(i, value / max, i / days);
    c.globalAlpha = value ? 1 : 0.35; // Days without data still get a short tick.
    c.strokeStyle = star ? k.accent : k.ink;
    c.lineWidth = r / 480 * (star ? 9 : 3.2);
    c.beginPath();
    c.moveTo(cx + inner * Math.cos(angle), cy + inner * Math.sin(angle));
    c.lineTo(cx + end * Math.cos(angle), cy + end * Math.sin(angle));
    c.stroke();
  }
  c.globalAlpha = 1;
}

export function bars(c, box, k, m, values, labels) {
  const max = Math.max(...values, 1), best = top(values), slot = box.w / values.length, floor = box.y + box.h - 52;
  values.forEach((value, i) => {
    const h = Math.max(4, m.mix(i, value / max, i / values.length) * (floor - box.y)), x = box.x + i * slot;
    c.fillStyle = i === best && (m.done || m.p >= 1) ? k.accent : k.ink;
    c.fillRect(x + slot * 0.08, floor - h, slot * 0.84, h);
    c.fillStyle = k.ink;
    text(c, labels[i], x + slot / 2, box.y + box.h, { size: 32, weight: 600, align: "center", max: slot * 1.05 });
  });
}

// One dot per day, reading left to right, with as few columns as will fit.
function dayGrid(c, box, k, m, values, total) {
  const max = Math.max(...values, 1);
  let columns = 14;
  while (Math.ceil(total / columns) * (box.w / columns) > box.h) columns++;
  const cell = box.w / columns, r = cell * 0.44;
  for (let i = 0; i < total; i++) {
    const value = values[i] || 0, x = box.x + (i % columns + 0.5) * cell, y = box.y + (Math.floor(i / columns) + 0.5) * cell;
    const size = value ? m.mix(i, 0.5 + 0.5 * Math.sqrt(value / max), i / total) : 0;
    c.globalAlpha = size ? 1 : 0.28;
    c.fillStyle = size ? k.accent : k.ink;
    c.beginPath();
    c.arc(x, y, size ? r * size : r * 0.25, 0, 2 * Math.PI);
    c.fill();
  }
  c.globalAlpha = 1;
}

// Fills in from the bottom, so first place comes last.
function ranking(c, box, k, m, sports) {
  const row = Math.min(box.h / sports.length, 200), max = sports[0].duration || 1;
  sports.forEach((sport, i) => {
    const y = box.y + i * row, size = Math.min(40, row * 0.42), order = (sports.length - 1 - i) / sports.length;
    const named = m.done || m.p * 1.6 - order * 0.6 >= 0.95;
    c.fillStyle = k.ink;
    const used = text(c, named ? clock(sport.duration) : "?", box.x + box.w, y + size, { size, weight: 700, align: "right", max: box.w * 0.4 });
    text(c, named ? sport.sport : "?", box.x, y + size, { size, weight: 600, max: box.w - used - 30 });
    c.fillStyle = i || !named ? k.ink : k.accent;
    c.fillRect(box.x, y + size * 1.35, Math.max(6, box.w * clamp(m.mix(i, sport.duration / max, order))), row * 0.26);
  });
}

// The activity as a share of a 24 hour clock face.
function dayRing(c, box, k, m, seconds) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2 - 30, share = seconds / 86400;
  c.lineCap = "butt";
  c.lineWidth = r * 0.17;
  c.strokeStyle = k.ink;
  c.globalAlpha = 0.2;
  c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI); c.stroke();
  c.globalAlpha = 1;
  c.strokeStyle = k.accent;
  const now = m.mix(0, share), start = -Math.PI / 2 + (m.hidden ? m.time * 1.5 : 0);
  c.beginPath(); c.arc(cx, cy, r, start, start + 2 * Math.PI * Math.min(now, 1)); c.stroke();
  c.fillStyle = k.ink;
  const percent = now * 100;
  text(c, m.hidden ? "?" : now >= 1 ? `${number(now, 1)}×` : `${number(percent, percent < 10 ? 1 : 0)}%`, cx, cy + r * 0.07, { size: r * 0.5, weight: 800, align: "center" });
  text(c, now >= 1 ? "the length of a day" : "of a whole day", cx, cy + r * 0.34, { size: r * 0.15, weight: 600, align: "center" });
}

function dots(c, box, k, m, count) {
  let columns = 1;
  while (Math.ceil(count / columns) * (box.w / columns) > box.h) columns++;
  const cell = Math.min(box.w / columns, 230);
  c.fillStyle = k.accent;
  for (let i = 0; i < count; i++) {
    c.beginPath();
    c.arc(box.x + (i % columns + 0.5) * cell, box.y + (Math.floor(i / columns) + 0.5) * cell, cell * 0.42 * m.mix(i, 1, i / count), 0, 2 * Math.PI);
    c.fill();
  }
}

export function nightsByHours(daily) {
  const counts = [0, 0, 0, 0, 0, 0];
  for (const seconds of daily) if (seconds) counts[Math.min(5, Math.max(0, Math.floor(seconds / 3600) - 4))]++;
  return counts;
}

export function line(c, box, k, m, values) {
  const known = values.filter((v) => v !== null), low = Math.min(...known) - 1, high = Math.max(...known) + 1;
  const slot = box.w / 12, floor = box.y + box.h - 90, roof = box.y + 60;
  const points = values.map((v, i) => v === null ? null : [box.x + (i + 0.5) * slot, floor - m.mix(i, (v - low) / (high - low), i / 12) * (floor - roof), v]);
  c.strokeStyle = k.accent;
  c.lineWidth = 12;
  c.lineJoin = c.lineCap = "round";
  c.beginPath();
  points.forEach((q, i) => q && (points[i - 1] ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
  c.stroke();
  points.forEach((q, i) => {
    c.fillStyle = k.ink;
    text(c, MONTHS[i][0], box.x + (i + 0.5) * slot, box.y + box.h, { size: 32, weight: 600, align: "center" });
    if (!q) return;
    c.beginPath(); c.arc(q[0], q[1], 13, 0, 2 * Math.PI); c.fill();
    if (m.done || m.p >= 1) text(c, String(Math.round(q[2])), q[0], q[1] - 30, { size: 34, weight: 700, align: "center" });
  });
}

export function report(c, box, k, m, rows) {
  const row = Math.min(box.h / rows.length, 150), size = Math.min(56, row * 0.5);
  rows.forEach(([name, mark], i) => {
    const y = box.y + i * row, shown = m.done ? 1 : clamp(m.p * rows.length * 1.05 - i);
    c.fillStyle = k.ink;
    c.globalAlpha = 0.3;
    c.fillRect(box.x, y + row - 3, box.w, 3);
    c.globalAlpha = 1;
    text(c, name, box.x, y + row * 0.66, { size: size * 0.85, weight: 600, max: box.w * 0.72 });
    c.save();
    c.translate(box.x + box.w - size * 0.6, y + row * 0.68);
    if (shown > 0) {
      const pop = 1 + (1 - ease(clamp(shown * 2))) * 1.8;
      c.scale(pop, pop);
      c.globalAlpha = clamp(shown * 4);
      c.fillStyle = mark === "✗" || mark[0] === "A" && !k.duel ? k.accent : k.ink;
      const word = mark.length > 2;
      text(c, mark, word ? size * 0.6 : 0, 0, { size: word ? size * 0.85 : size, weight: 800, align: word ? "right" : "center", max: box.w * 0.4 });
    } else {
      c.globalAlpha = 0.4;
      text(c, "?", 0, 0, { size, weight: 800, align: "center" });
    }
    c.restore();
  });
}

// Shakes harder and harder, then bursts.
function blackBox(c, box, k, time, p) {
  const r = Math.min(box.w, box.h) * 0.3, shake = 2 + p * p * 26, burst = clamp((p - 0.86) / 0.14);
  const cx = box.x + box.w / 2 + Math.sin(time * 61) * shake, cy = box.y + box.h / 2 + Math.cos(time * 47) * shake * 0.6;
  const at = (a, z) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5 + z];
  c.translate(cx, cy); c.scale(1 + burst * 2, 1 + burst * 2); c.translate(-cx, -cy);
  c.globalAlpha = 1 - burst;
  const turn = Math.sin(time * 0.8) * 0.25 + Math.PI / 4, corner = [0, 1, 2, 3].map((i) => turn + i * Math.PI / 2);
  const face = (points, fill) => {
    c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = k.ink; c.lineWidth = 4; c.lineJoin = "round"; c.stroke();
  };
  const high = -r * 0.62, low = r * 0.62, lift = p * r * 0.12 * Math.abs(Math.sin(time * 23));
  for (let i = 0; i < 4; i++) {
    const a = corner[i], b = corner[(i + 1) % 4];
    if (Math.sin((a + turn + (i + 1) * Math.PI / 2) / 2) > 0) face([at(a, high), at(b, high), at(b, low), at(a, low)], i % 2 ? "#1c1c24" : "#08080b");
  }
  // Light leaks out of the lid as the pressure builds.
  if (p > 0.05) { c.save(); c.shadowColor = k.accent; c.shadowBlur = 90 * p; face(corner.map((a) => at(a, high)), k.accent); c.restore(); }
  face(corner.map((a) => at(a, high - lift - 2)), "#26262f");
  c.fillStyle = k.accent;
  text(c, "?", cx, cy + high - lift + r * 0.13, { size: r * 0.42, weight: 800, align: "center" });
}

// Contour lines pushed outwards by each trait. No two people get the same map.
function fingerprint(c, box, k, m, traits) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r = Math.min(box.w, box.h) / 2, rings = 17, n = traits.length;
  const sway = m.done ? 0 : m.time;
  c.lineJoin = "round";
  for (let j = 1; j <= rings; j++) {
    c.beginPath();
    for (let i = 0; i <= 220; i++) {
      const a = i / 220 * 2 * Math.PI, slot = i / 220 * n, low = Math.floor(slot) % n, f = slot - Math.floor(slot), s = f * f * (3 - 2 * f);
      const trait = traits[low] * (1 - s) + traits[(low + 1) % n] * s, depth = j / rings;
      const size = r * depth * m.mix(j, 0.44 + 0.5 * trait * depth + 0.05 * Math.sin(a * 5 + j * 0.45 + sway));
      c[i ? "lineTo" : "moveTo"](cx + size * Math.cos(a - Math.PI / 2), cy + size * Math.sin(a - Math.PI / 2));
    }
    c.strokeStyle = j % 5 === 2 ? k.accent : k.ink;
    c.lineWidth = j % 5 === 2 ? 6 : 2.5;
    c.stroke();
  }
}
