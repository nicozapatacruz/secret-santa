import { VERSION, openDraw } from "./lib.js";

// Lo que se guarda en este teléfono: el resultado de quien ya puso su código,
// con el id del sorteo para saber si se repitió.
const SAVE_KEY = "secret-santa";

const $ = (id) => document.getElementById(id);
const views = ["loading", "not-ready", "offline", "form", "result"];

function show(view) {
  for (const v of views) $(v).hidden = v !== view;
  document.body.classList.toggle("showing-result", view === "result");
  if (view !== "result") document.body.classList.remove("gift-closed");
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    return s && s.id && s.n && s.g ? s : null;
  } catch {
    return null;
  }
}

function save(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Sin almacenamiento (p. ej. modo privado): se ve igual, solo no se recuerda.
  }
}

function clearSaved() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {}
}

// null = todavía no hay sorteo publicado; undefined = no se pudo cargar.
async function fetchDraw() {
  try {
    const res = await fetch(`sorteo.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const draw = await res.json();
    return draw && draw.v === VERSION && Array.isArray(draw.entries) ? draw : null;
  } catch {
    return undefined;
  }
}

// Recién puesto el código: caja cerrada («Toca para descubrir»).
// Al volver a entrar: la caja ya abierta, sin animación.
function showResult({ n, g }, { closed = false } = {}) {
  $("r-name").textContent = n;
  $("r-giftee").textContent = g;
  const result = $("result");
  result.classList.toggle("open", !closed);
  result.classList.toggle("instant", !closed);
  document.body.classList.toggle("gift-closed", closed);
  $("stage").setAttribute("aria-label", closed ? "Toca para descubrir" : `Te toca regalarle a ${g}`);
  show("result");
  fitGift();
  if (closed) $("stage").focus({ preventScroll: true });
}

// Si el resultado no cabe en la pantalla sin scroll, la caja se hace más
// pequeña (hasta el 55 %). Las reglas ya ocupan su sitio aunque estén ocultas.
const STAGE_H = 300;
function fitGift() {
  const root = document.documentElement;
  root.style.setProperty("--s", "1");
  if ($("result").hidden) return;
  const extra = root.scrollHeight - window.innerHeight;
  if (extra > 0) {
    const s = Math.max(0.55, (STAGE_H - extra) / STAGE_H);
    root.style.setProperty("--s", s.toFixed(3));
  }
}

window.addEventListener("resize", fitGift);

function openGift() {
  const result = $("result");
  if (result.classList.contains("open")) return;
  result.classList.remove("instant");
  result.classList.add("open");
  document.body.classList.remove("gift-closed");
  $("stage").setAttribute("aria-label", `Te toca regalarle a ${$("r-giftee").textContent}`);
}

$("stage").addEventListener("click", openGift);
$("stage").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" || ev.key === " ") {
    ev.preventDefault();
    openGift();
  }
});

let draw = null;

async function start() {
  show("loading");
  const saved = loadSaved();
  draw = await fetchDraw();

  if (draw === undefined) {
    // Sin conexión: si ya lo había visto, se le muestra lo guardado.
    if (saved) showResult(saved);
    else show("offline");
    return;
  }

  if (saved) {
    if (draw && draw.id === saved.id) return showResult(saved);
    clearSaved(); // El sorteo cambió (o se quitó): el resultado guardado ya no vale.
    $("new-draw").hidden = !draw;
  }

  if (!draw) return show("not-ready");
  show("form");
  $("code").focus();
}

$("retry").addEventListener("click", start);

$("code").addEventListener("input", () => {
  $("error").hidden = true;
  $("code").removeAttribute("aria-invalid");
});

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const input = $("code");
  const button = $("submit");
  if (button.disabled) return;

  button.disabled = true;
  button.textContent = "Comprobando…";
  let entry = null;
  try {
    entry = await openDraw(draw, input.value);
  } catch {
    entry = null;
  }
  button.disabled = false;
  button.textContent = "Ver a quién le regalo";

  if (!entry) {
    $("error").hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.focus();
    input.select();
    return;
  }

  save({ id: draw.id, n: entry.n, g: entry.g });
  input.value = "";
  input.blur();
  showResult(entry, { closed: true });
});

start();
