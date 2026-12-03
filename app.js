import { VERSION, openDraw } from "./lib.js";

// Lo que se guarda en este teléfono: el resultado de quien ya puso su código,
// con el id del sorteo para saber si se repitió.
const SAVE_KEY = "secret-santa";

const $ = (id) => document.getElementById(id);
const views = ["loading", "not-ready", "offline", "form", "result"];

function show(view) {
  for (const v of views) $(v).hidden = v !== view;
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

function showResult({ n, g }) {
  $("r-name").textContent = n;
  $("r-giftee").textContent = g;
  show("result");
}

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
  showResult(entry);
});

start();
