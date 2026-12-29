import { Backdrop } from "./backdrop.js";
import { buildCards, describe, drawCard } from "./cards.js";
import { buildDuel } from "./duel.js";
import { Show } from "./show.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.hash.slice(1));
const token = params.get("token") || "";
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const HOME = { ground: "#f3c53c", ink: "#2b1a05", accent: "#c8321c" };
const options = { shape: "tall", units: "metric", personal: false, results: [] };
const backdrop = new Backdrop($("backdrop"), still);
const show = new Show(backdrop, still);
let deck = null, fileName = "", cards = [], current = 0, excluded = new Set();

function screen(name) {
  for (const id of ["setup", "show", "gallery"]) $(id).hidden = id !== name;
  $("stage").hidden = name === "gallery";
  show.idle = name === "setup";
}

// First page

const thisYear = new Date().getFullYear();
for (let year = thisYear; year >= thisYear - 15; year--) $("year").add(new Option(year, year));
if (new Date().getMonth() < 2) $("year").value = thisYear - 1; // In January people want last year.

async function api(path, body) {
  const headers = { "X-Token": token };
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(path, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error("The app has stopped. Start it again from the terminal.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.message);
  return result;
}

async function generate(key, year, name) {
  busy(true);
  try {
    await api("/api/generate", { key, year, name });
    for (;;) {
      const status = await api("/api/status");
      if (status.state === "error") throw new Error(status.message);
      if (status.state === "done") {
        busy(false);
        await perform([{ name, summary: status.summary }], status.missing.length ? `Garmin didn't provide: ${status.missing.join(", ")}.` : "");
        return;
      }
      $("message").textContent = `${status.message}…`;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  } catch (error) {
    $("message").textContent = error.message;
  }
  busy(false);
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const key = $("key").value.trim();
  $("key").value = "";
  generate(key, Number($("year").value), $("name").value.trim() || "Me");
});

function busy(on) {
  show.busy = on;
  backdrop.targetEnergy = on ? 0.8 : 0;
  for (const button of $("setup").querySelectorAll("button")) button.disabled = on;
}

// Cached stories, only with --cache

let ticked = [];

function listStories({ enabled, stories }) {
  $("cached").hidden = $("name-field").hidden = !enabled;
  $("cache-hint").hidden = enabled;
  $("name").required = enabled;
  ticked = ticked.filter((id) => stories.some((story) => story.id === id));
  $("no-stories").hidden = stories.length > 0;
  $("compare").hidden = stories.length < 2;
  $("stories").replaceChildren(...stories.map(({ id, name, year, fetched }) => {
    const row = document.createElement("li"), label = document.createElement("label"), tick = document.createElement("input");
    const title = document.createElement("span"), play = document.createElement("button"), remove = document.createElement("button");
    tick.type = "checkbox";
    tick.checked = ticked.includes(id);
    tick.hidden = stories.length < 2;
    tick.dataset.id = id;
    tick.addEventListener("change", () => {
      ticked = tick.checked ? [...ticked, id] : ticked.filter((x) => x !== id);
      updateCompare();
    });
    title.textContent = `${name}, ${year}`;
    title.title = `Fetched ${new Date(fetched).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
    label.append(tick, title);
    play.textContent = "Play";
    play.setAttribute("aria-label", `Play ${name}, ${year}`);
    play.addEventListener("click", () => open([id]));
    remove.textContent = "Delete";
    remove.className = "quiet";
    remove.setAttribute("aria-label", `Delete ${name}, ${year}`);
    remove.addEventListener("click", async () => {
      if (!confirm(`Delete ${name}'s ${year} from this computer? You'd need their key to fetch it again.`)) return;
      try { listStories(await api("/api/remove", { id })); } catch (error) { $("message").textContent = error.message; }
    });
    row.append(label, play, remove);
    return row;
  }));
  updateCompare();
}

function updateCompare() {
  $("compare").disabled = ticked.length !== 2;
  $("compare").textContent = ticked.length === 2 ? "Compare these two" : "Tick two to compare";
  for (const tick of $("stories").querySelectorAll("input")) tick.disabled = ticked.length === 2 && !tick.checked;
}

async function open(ids) {
  try { await perform((await api("/api/open", { ids })).stories, ""); } catch (error) { $("message").textContent = error.message; }
}
$("compare").addEventListener("click", () => open(ticked));

const refreshStories = () => api("/api/stories").then(listStories).catch((error) => { $("message").textContent = error.message; });
refreshStories();

async function demo(people) {
  const { stories } = await (await fetch("/demo.json")).json();
  await perform(stories.slice(0, people), "This is made-up example data.");
}
$("demo").addEventListener("click", () => demo(1));
$("demo-duel").addEventListener("click", () => demo(2));

// The show

async function perform(stories, notice) {
  const [first, second] = stories;
  for (const { name, summary } of stories) {
    if (!buildCards(summary, options).length) {
      $("message").textContent = `There are no steps, activities or sleep for ${name} in ${summary.year}. Try another year.`;
      return;
    }
  }
  const playing = deck = second
    ? (results) => buildDuel(first, second, { ...options, results })
    : (results) => buildCards(first.summary, { ...options, results });
  fileName = second ? `${first.name}-vs-${second.name}` : `my-${first.summary.year}`;
  fileName = fileName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-");
  $("personal-choice").hidden = !!second;
  $("replay").onclick = () => perform(stories, notice);
  excluded = new Set();
  options.results = [];
  $("message").textContent = $("points").textContent = "";
  $("notice").textContent = notice;
  $("notice").hidden = !notice;
  screen("show");
  options.results = await show.play(deck);
  if (deck !== playing) return;
  show.stop();
  current = 0;
  screen("gallery");
  gallery();
}
$("skip").addEventListener("click", () => show.stop());
$("sound").addEventListener("click", () => {
  const on = show.sound.toggle();
  $("sound").textContent = on ? "Sound on" : "Sound off";
  $("sound").setAttribute("aria-pressed", on);
});
// The show is drawn on a canvas, so say each finished scene for screen readers.
new MutationObserver(() => {
  $("spoken").textContent = $("bar").hidden || !show.scene ? "" : describe(show.scene.card);
}).observe($("bar"), { attributes: true, attributeFilter: ["hidden"] });

// The cards afterwards

function gallery() {
  cards = deck(options.results);
  $("thumbs").replaceChildren(...cards.map((card, i) => {
    const button = document.createElement("button"), canvas = document.createElement("canvas");
    button.setAttribute("aria-label", card.name);
    drawCard(canvas, card, options.shape, { scale: 0.25 });
    button.append(canvas);
    button.addEventListener("click", () => { current = i; pick(true); });
    return button;
  }));
  pick(true);
}

let animation = 0;
function pick(animate) {
  const card = cards[current], started = performance.now();
  cancelAnimationFrame(animation);
  const step = (now) => {
    const p = animate && !still ? Math.min(1, (now - started) / (card.late ? 2200 : 1300)) : 1;
    drawCard($("card"), card, options.shape, { p: Math.max(0, p), time: now / 1000 });
    if (p < 1) animation = requestAnimationFrame(step);
  };
  step(started);
  backdrop.flood(card);
  $("card").setAttribute("aria-label", describe(card));
  $("position").textContent = card.name;
  $("include").checked = !excluded.has(card.id);
  $("saved").textContent = "";
  [...$("thumbs").children].forEach((button, i) => {
    button.setAttribute("aria-current", i === current);
    button.className = excluded.has(cards[i].id) ? "left-out" : "";
  });
  $("thumbs").children[current].scrollIntoView({ block: "nearest" });
}

document.addEventListener("keydown", (event) => {
  if (!$("show").hidden && !event.target.matches?.("input")) show.key(event);
  if ($("gallery").hidden || event.target.matches?.("input")) return;
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (!by) return;
  event.preventDefault();
  current = (current + by + cards.length) % cards.length;
  pick(true);
});

const frame = document.querySelector(".frame");
frame.addEventListener("pointermove", (event) => {
  if (still) return;
  const r = frame.getBoundingClientRect(), x = (event.clientX - r.left) / r.width - 0.5, y = (event.clientY - r.top) / r.height - 0.5;
  $("card").style.transform = `rotateY(${x * 22}deg) rotateX(${-y * 14}deg)`;
});
frame.addEventListener("pointerleave", () => { $("card").style.transform = ""; });

// Units can be set on the first page or here, so both sets of buttons follow the same option.
const CHOICES = { shape: "shape", units: "units", "start-units": "units" };
const choices = Object.entries(CHOICES).flatMap(([name, option]) =>
  [...document.getElementsByName(name)].map((input) => ({ input, option })));
const showChoices = () => { for (const { input, option } of choices) input.checked = input.value === options[option]; };
for (const { input, option } of choices) {
  input.addEventListener("change", () => {
    options[option] = input.value;
    showChoices();
    if (!$("gallery").hidden) gallery();
  });
}
showChoices();
$("personal").checked = false;
$("personal").addEventListener("change", (event) => { options.personal = event.target.checked; gallery(); });
$("include").addEventListener("change", (event) => {
  excluded[event.target.checked ? "delete" : "add"](cards[current].id);
  pick(false);
});
$("back").addEventListener("click", () => {
  deck = null;
  backdrop.flood(HOME);
  screen("setup");
  refreshStories();
});

// Saving

function png(card) {
  const canvas = document.createElement("canvas");
  drawCard(canvas, card, options.shape, { scale: options.shape === "wide" ? 1.2 : 1 });
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser couldn't make the image.")), "image/png"));
}

async function save(card) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await png(card));
  link.download = `${fileName}-${card.id}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

const report = (work) => async () => {
  try { $("saved").textContent = await work(); } catch (error) { $("saved").textContent = error.message; }
};
$("save").addEventListener("click", report(async () => { await save(cards[current]); return "Saved to your downloads."; }));
$("save-all").addEventListener("click", report(async () => {
  const chosen = cards.filter((card) => !excluded.has(card.id));
  for (const card of chosen) {
    await save(card);
    await new Promise((resolve) => setTimeout(resolve, 300)); // Browsers drop downloads that start together.
  }
  return `Saved ${chosen.length} cards. If some are missing, allow multiple downloads for this page.`;
}));
$("copy").hidden = !(navigator.clipboard && window.ClipboardItem);
$("copy").addEventListener("click", report(async () => {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png(cards[current]) })]);
  return "Copied.";
}));

if (params.has("demo")) demo(1);
