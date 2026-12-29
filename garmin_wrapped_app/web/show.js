// The live show: scenes, quizzes, suspense, confetti and sound.

import { drawCard, drawIdle } from "./cards.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Show {
  constructor(backdrop, still) {
    this.backdrop = backdrop;
    this.still = still;
    this.canvas = $("stage");
    this.pieces = [];
    this.scene = null;
    this.run = 0;
    this.sound = new Sound();
    this.idle = true;
    this.pointer = null;
    this.last = performance.now();
    addEventListener("pointermove", (e) => { this.pointer = [e.clientX, e.clientY]; });
    const frame = (now) => { this.frame(now); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  frame(now) {
    const seconds = Math.min(0.05, (now - this.last) / 1000), time = this.still ? 0 : now / 1000;
    this.last = now;
    this.backdrop.draw(now, seconds);
    if (this.canvas.hidden) return;
    const ratio = Math.min(devicePixelRatio || 1, 2), portrait = innerWidth / innerHeight < 1.1;
    if (this.idle) {
      const width = 900 * innerWidth / innerHeight, scale = innerHeight / 900 * ratio;
      const at = this.pointer && [this.pointer[0] / innerHeight * 900 - width * 0.74, this.pointer[1] / innerHeight * 900 - 450];
      drawIdle(this.canvas, { width, scale, time, ...this.backdrop.now, accent: "#c8321c", bend: at ? Math.atan2(at[1], at[0]) : null, busy: this.busy });
      return;
    }
    const s = this.scene;
    if (!s) return;
    const p = s.revealedAt === null ? 0 : this.still ? 1 : Math.min(1, (now - s.revealedAt) / s.length);
    const shape = portrait ? "tall" : "wide";
    const scale = (portrait ? Math.min(innerWidth / 1080, innerHeight / 1920) : innerHeight / 900) * ratio;
    const width = Math.min(2000, 900 * innerWidth / innerHeight);
    const reel = drawCard(this.canvas, s.card, shape, {
      p, time, scale, width, live: true, hidden: s.revealedAt === null, noisy: s.noisy, level: s.level, guess: s.guess,
    });
    if (reel !== s.reel && p < 1) { s.reel = reel; this.sound.tick(); }
    const hit = s.card.late ? 0.74 : 0.7;
    if (p >= hit && !s.landed) { s.landed = true; this.land(s); }
    if (p >= 1 && s.finished) { s.finished(); s.finished = null; }
    this.confetti(seconds, ratio);
  }

  land(s) {
    this.sound.boom();
    this.backdrop.targetEnergy = 0;
    this.backdrop.shock(0.27, 0.36);
    if (this.still) return;
    this.canvas.classList.remove("shake");
    void this.canvas.offsetWidth; // Restarts the animation.
    this.canvas.classList.add("shake");
    if (s.right || s.card.late || s.party) this.burst(s.card, s.card.late || s.party ? 170 : 90);
  }

  burst(card, count) {
    const w = this.canvas.width, h = this.canvas.height;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, speed = h * (0.5 + Math.random() * 1.1);
      this.pieces.push({
        x: w * 0.27, y: h * 0.4, vx: Math.cos(angle) * speed * 1.3, vy: Math.sin(angle) * speed, age: 0, spin: Math.random() * 6,
        size: h * (0.006 + Math.random() * 0.012), colour: [card.accent, card.ink, "#f3c53c", "#e8512f", "#9db7ff"][i % 5],
      });
    }
  }

  confetti(seconds) {
    if (!this.pieces.length) return;
    const c = this.canvas.getContext("2d"), h = this.canvas.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.pieces = this.pieces.filter((q) => q.age < 3.2 && q.y < h * 1.1);
    for (const q of this.pieces) {
      q.age += seconds; q.vy += h * 1.5 * seconds; q.vx *= 1 - seconds * 1.4; q.vy *= 1 - seconds * 0.6;
      q.x += q.vx * seconds; q.y += q.vy * seconds;
      c.save();
      c.globalAlpha = Math.min(1, 3.2 - q.age);
      c.translate(q.x, q.y); c.rotate(q.spin + q.age * 5); c.scale(1, Math.cos(q.age * 9 + q.spin));
      c.fillStyle = q.colour;
      c.fillRect(-q.size, -q.size * 0.4, q.size * 2, q.size * 0.8);
      c.restore();
    }
  }

  // Plays every scene, then resolves with the quiz results. Resolves early on stop().
  // deck(results) lists the cards; the score card is added once there are results.
  async play(deck) {
    const run = ++this.run, results = [], alive = () => run === this.run;
    const cards = deck([]);
    this.idle = false;
    $("show").hidden = false;
    $("track").replaceChildren(...cards.map(() => document.createElement("i")));
    for (const [i, card] of cards.entries()) {
      [...$("track").children].forEach((mark, j) => { mark.className = j < i ? "done" : j === i ? "now" : ""; });
      await this.play1(card, results, alive);
      if (!alive()) return results;
    }
    if (results.length) {
      const card = deck(results).find((x) => x.id === "score");
      await this.play1({ ...card, party: results.every((r) => r.right) }, results, alive, "See all my cards");
    }
    return results;
  }

  stop() {
    this.run++;
    this.release?.();
    this.backdrop.targetEnergy = 0;
    $("show").hidden = true;
    this.pieces = [];
  }

  async play1(card, results, alive, nextLabel = "Next") {
    const quiz = card.quiz, panel = $("panel");
    this.backdrop.flood(card, this.pointer ? this.pointer[0] / innerWidth : 0.5, this.pointer ? this.pointer[1] / innerHeight : 0.5);
    this.sound.whoosh();
    this.pieces = [];
    const s = this.scene = {
      card, noisy: !!quiz, level: 1, revealedAt: null, landed: false, reel: 0, party: card.party,
      length: card.box ? 6500 : card.stamp ? 5200 : quiz ? 3600 : 2300,
    };
    $("bar").hidden = true;
    $("verdict").textContent = "";
    let verdict = "";
    if (quiz) {
      const guess = await this.ask(quiz, s);
      if (!alive()) return;
      this.backdrop.targetEnergy = 1;
      panel.replaceChildren(node("p", "Locked in.", "locked"));
      this.sound.heartbeat();
      if (!this.still) await wait(1300);
      if (!alive()) return;
      s.right = quiz.slider ? quiz.slider.close(guess) : guess === quiz.answer;
      s.guess = undefined;
      const said = quiz.slider ? quiz.slider.format(guess) : quiz.options[guess];
      verdict = quiz.slider
        ? `You said ${said}. ${s.right ? "Close enough. Point to you." : `That's ${quiz.slider.gap(guess)}.`}`
        : s.right ? `You said ${said}. Spot on.` : `You said ${said}. The watch disagrees.`;
      results.push({ label: quiz.label, right: s.right });
    } else if (!this.still) await wait(500);
    if (!alive()) return;
    panel.replaceChildren();
    const finished = new Promise((resolve) => { s.finished = resolve; this.release = resolve; });
    s.revealedAt = performance.now();
    await finished;
    if (!alive()) return;
    this.sound.verdict(s.right);
    $("verdict").textContent = verdict;
    if (results.length) $("points").textContent = `${results.filter((r) => r.right).length} right of ${results.length}`;
    $("next").textContent = nextLabel;
    $("bar").hidden = false;
    $("next").focus({ preventScroll: true });
    await new Promise((resolve) => { this.release = resolve; $("next").onclick = resolve; });
  }

  ask(quiz, s) {
    return new Promise((resolve) => {
      this.release = resolve;
      const heading = node("h2", quiz.ask);
      heading.tabIndex = -1;
      if (quiz.slider) {
        const q = quiz.slider, slider = document.createElement("input"), lock = node("button", "Lock it in", "primary");
        Object.assign(slider, { type: "range", min: q.min, max: q.max, step: q.step, value: q.start });
        slider.setAttribute("aria-label", quiz.ask);
        const show = () => {
          const value = Number(slider.value), share = (value - q.min) / (q.max - q.min);
          s.guess = q.format(value);
          s.level = 0.25 + share * 1.1;
          slider.style.setProperty("--share", `${share * 100}%`);
          slider.setAttribute("aria-valuetext", s.guess);
          this.backdrop.targetEnergy = share * 0.4;
        };
        slider.addEventListener("input", () => { show(); this.sound.tick(); });
        lock.addEventListener("click", () => resolve(Number(slider.value)));
        show();
        $("panel").replaceChildren(heading, slider, lock);
      } else {
        this.backdrop.targetEnergy = 0.25;
        const choices = node("div", "", quiz.options.length > 4 ? "choices many" : "choices");
        quiz.options.forEach((option, i) => {
          const button = node("button", option);
          button.style.setProperty("--i", i);
          button.dataset.key = i + 1;
          button.addEventListener("click", () => resolve(i));
          choices.append(button);
        });
        $("panel").replaceChildren(heading, choices);
      }
      heading.focus({ preventScroll: true });
    });
  }

  key(event) {
    const button = $("panel").querySelector(`[data-key="${CSS.escape(event.key)}"]`);
    if (button) button.click();
    else if (event.key === "ArrowRight" && !$("bar").hidden) $("next").click();
  }
}

function node(tag, content, className = "") {
  const element = document.createElement(tag);
  element.textContent = content;
  element.className = className;
  return element;
}

// Synthesised in the browser, so there are no audio files. Off until switched on.
class Sound {
  on = false;
  toggle() {
    this.on = !this.on;
    if (this.on) { this.context ||= new AudioContext(); this.context.resume(); this.verdict(true); }
    return this.on;
  }
  note(frequency, start, length, { type = "sine", volume = 0.15, to } = {}) {
    if (!this.on) return;
    const at = this.context.currentTime + start, tone = this.context.createOscillator(), gain = this.context.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(frequency, at);
    if (to) tone.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(gain).connect(this.context.destination);
    tone.start(at);
    tone.stop(at + length);
  }
  tick() { this.note(1400, 0, 0.03, { type: "square", volume: 0.03 }); }
  heartbeat() { for (const t of [0, 0.18, 0.7, 0.88]) this.note(70, t, 0.16, { volume: 0.5, to: 40 }); }
  boom() { this.note(140, 0, 0.7, { volume: 0.6, to: 30 }); }
  whoosh() { this.note(180, 0, 0.45, { type: "triangle", volume: 0.07, to: 700 }); }
  verdict(right) {
    if (right === undefined) return;
    (right ? [523, 659, 784, 1047] : [330, 262]).forEach((f, i) => this.note(f, i * 0.09, 0.4, { type: "triangle", volume: 0.14 }));
  }
}
