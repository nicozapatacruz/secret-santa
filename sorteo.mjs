// Sorteo del amigo secreto. Se ejecuta en el Mac:  node sorteo.mjs
//
// Lee participantes.txt (no se publica nunca), hace el sorteo respetando las
// restricciones y escribe sorteo.json (cifrado: es lo único que se publica).
// Muestra solo «nombre → código», nunca quién le toca a quién.
// Volver a ejecutarlo repite el sorteo: códigos nuevos, los anteriores dejan de servir.

import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { randomInt, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { VERSION, PAD, normalizeCode, toB64, deriveKey, encryptEntry, openDraw } from "./lib.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const IN = join(DIR, "participantes.txt");
const OUT = join(DIR, "sorteo.json");
const CODES = join(DIR, "participantes-codigos.txt");
const ITER = 600000;

const NAVIDAD = `ELFO RENO ESTRELLA CAMPANA CASCABEL TURRON MAZAPAN POLVORON VILLANCICO
  BELEN PESEBRE REGALO NIEVE COPO GUIRNALDA ACEBO MUERDAGO PINO ABETO VELA ANGEL
  PASTOR CAMELLO TRINEO CHIMENEA CALCETIN BASTON GALLETA ROSCON PANETON LAZO
  ESFERA CORONA ADVIENTO NOCHEBUENA ESCARCHA PONCHE CHOCOLATE BUNUELO NATILLA
  NOVENA AGUINALDO MAGO MIRRA INCIENSO GORRO BUFANDA FAROL POSADA BRINDIS SIDRA
  UVAS LUCES PASTORELA PAQUETE ARBOL TAMBOR ZAMPOÑA PANDERETA MANTEL CENA TARJETA
  CARTA DESEO BOTA PINGUINO OSO HADA DUENDE JENGIBRE CANELA NUEZ CASTAÑA
  MANDARINA FRUTAS VALS MILAGRO TRADICION FIESTA FUEGOS PIROTECNIA ESTRELLITA`;

const MEDICINA = `CARDIOLOGO GASTROENTEROLOGO PEDIATRA DERMATOLOGO NEUROLOGO NEUMOLOGO
  NEFROLOGO UROLOGO GINECOLOGO OBSTETRA OFTALMOLOGO OTORRINO ORTOPEDISTA
  TRAUMATOLOGO REUMATOLOGO ENDOCRINOLOGO HEMATOLOGO ONCOLOGO INFECTOLOGO
  INTERNISTA PSIQUIATRA PSICOLOGO ANESTESIOLOGO RADIOLOGO PATOLOGO CIRUJANO
  NEUROCIRUJANO GERIATRA NEONATOLOGO FISIATRA INTENSIVISTA URGENCIOLOGO
  TOXICOLOGO GENETISTA ALERGOLOGO INMUNOLOGO HEPATOLOGO COLOPROCTOLOGO
  MASTOLOGO ANGIOLOGO FLEBOLOGO NUTRIOLOGO NUTRICIONISTA EPIDEMIOLOGO
  SALUBRISTA FARMACOLOGO ODONTOLOGO ORTODONCISTA ENDODONCISTA PERIODONCISTA
  FISIOTERAPEUTA FONOAUDIOLOGO OPTOMETRA ENFERMERO PARAMEDICO BACTERIOLOGO
  MICROBIOLOGO VIROLOGO HISTOLOGO CITOLOGO ANATOMISTA FISIOLOGO
  ELECTROFISIOLOGO ECOGRAFISTA HEMODINAMISTA NEURORRADIOLOGO DERMATOPATOLOGO
  PODOLOGO SEXOLOGO ANDROLOGO PROCTOLOGO LINFOLOGO HOMEOPATA ACUPUNTURISTA
  INSTRUMENTADOR TERAPEUTA FARMACEUTICO FORENSE PERINATOLOGO MEDICO DOCTOR`;

const words = (s) => [...new Set(s.split(/\s+/).filter(Boolean).map(normalizeCode))];

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

// Cada línea: una persona sola, o varias separadas por comas que no pueden
// tocarse entre sí (una pareja). Las líneas que empiezan con # no cuentan.
export function parsePeople(text) {
  const fail = (msg) => {
    throw new Error(msg);
  };
  const people = [];
  const seen = new Map();
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .forEach((line, group) => {
      for (const raw of line.split(",")) {
        const name = raw.trim().replace(/\s+/g, " ");
        if (!name) fail(`Hay una coma de más en la línea «${line}»`);
        const key = normalizeCode(name);
        if (seen.has(key)) fail(`«${name}» está repetido (o se parece demasiado a «${seen.get(key)}»)`);
        seen.set(key, name);
        people.push({ name, group });
      }
    });
  if (people.length < 2) fail("Hacen falta al menos 2 personas.");
  for (const p of people) {
    for (const q of people) {
      const bytes = new TextEncoder().encode(JSON.stringify({ n: p.name, g: q.name })).length;
      if (bytes > PAD) fail(`Nombres demasiado largos: «${p.name}» / «${q.name}»`);
    }
  }
  return people;
}

export const ok = (giver, receiver) => giver.group !== receiver.group;

// Baraja al azar hasta encontrar un reparto que cumpla todo.
export function draw(people) {
  for (let attempt = 0; attempt < 200000; attempt++) {
    const r = people.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [r[i], r[j]] = [r[j], r[i]];
    }
    if (people.every((p, i) => ok(p, r[i]))) return people.map((p, i) => [p, r[i]]);
  }
  throw new Error("Con estas restricciones no hay ningún sorteo posible.");
}

export function makeCodes(n) {
  const nav = words(NAVIDAD);
  const med = words(MEDICINA);
  const codes = new Set();
  while (codes.size < n) {
    codes.add(`${nav[randomInt(nav.length)]}-${med[randomInt(med.length)]}-${randomInt(10, 100)}`);
  }
  return [...codes];
}

async function confirmRedo() {
  if (!existsSync(OUT)) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(
    "Ya hay un sorteo hecho. Si lo repites, los códigos anteriores dejan de servir.\n¿Repetirlo? (s/n) ",
  );
  rl.close();
  if (!/^s/i.test(a.trim())) {
    console.log("No se ha cambiado nada.");
    process.exit(0);
  }
}

// Solo hace el sorteo si se ejecuta este archivo (no cuando lo importa test.mjs).
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  await confirmRedo();
  if (!existsSync(IN)) fail(`No encuentro ${IN}`);
  let people, pairs;
  try {
    people = parsePeople(readFileSync(IN, "utf8"));
    pairs = draw(people);
  } catch (e) {
    fail(e.message);
  }
  const codes = makeCodes(people.length);

  const id = toB64(randomBytes(9));
  const salt = toB64(randomBytes(16));
  const entries = [];
  for (const [i, [giver, receiver]] of pairs.entries()) {
    const key = await deriveKey(codes[i], salt, ITER);
    entries.push(await encryptEntry(key, id, { n: giver.name, g: receiver.name }));
  }
  // Orden aleatorio, para que la posición no delate a nadie.
  for (let i = entries.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  const result = { v: VERSION, id, iter: ITER, salt, entries };

  // Comprobación antes de guardar: cada código abre su propio resultado, y el
  // reparto cumple las restricciones (sin enseñarlo).
  process.stdout.write("Comprobando el sorteo…");
  const givers = new Set();
  const receivers = new Set();
  for (const [i, p] of people.entries()) {
    const got = await openDraw(result, codes[i]);
    const receiver = got && people.find((q) => q.name === got.g);
    if (!got || got.n !== p.name || !receiver || !ok(p, receiver)) fail("La comprobación falló. No se ha guardado nada.");
    givers.add(got.n);
    receivers.add(got.g);
  }
  if (givers.size !== people.length || receivers.size !== people.length) fail("La comprobación falló. No se ha guardado nada.");
  console.log(" bien.");

  writeFileSync(OUT, JSON.stringify(result, null, 1) + "\n");
  const list = people.map((p, i) => `${p.name}: ${codes[i]}`).join("\n");
  writeFileSync(CODES, `# Sorteo ${id} — ${new Date().toLocaleString("es")}\n${list}\n`);

  console.log(
    [
      "",
      `✔ Sorteo hecho con ${people.length} personas: nadie se toca a sí mismo ni a quien está en su misma línea.`,
      "",
      "Códigos (mándale a cada uno el suyo por privado):",
      "",
      list,
      "",
      "Guardados también en participantes-codigos.txt (no se publica).",
      "Ahora sube sorteo.json a GitHub (Add file → Upload files).",
      "",
    ].join("\n"),
  );
}
