// Añade (o reemplaza) un entreno del club en data/workouts.json a partir de un plan en texto,
// y valida todo el fichero.
//
//   node tools/add-workout.mjs --date 2026-12-18 --title "Series de umbral" --plan plan.txt
//   node tools/add-workout.mjs --date 2026-12-20 --title "Series largas" --plan plan.txt --pool 25
//   node tools/add-workout.mjs --id wk-2026-12-18 --plan plan-corregido.txt --replace   (sube el rev)
//   node tools/add-workout.mjs --check                                                 (solo valida)
//
// Formato del plan (el mismo de siempre):
//   ## Calentamiento (400m)
//   - 200m suave, estilo libre
//   → 50m nado muy suave, soltar músculos
//   Total: 2400m
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(import.meta.dirname, "..", "data", "workouts.json");

// ---- misma lógica que js/app.js (parsePlan y detectMaterial): mantenlas iguales ----
function parsePlan(text) {
  const lines = text.split("\n");
  const blocks = [];
  let current = null, total = null;
  const ensureBlock = () => { if (!current) current = { header: "Entreno", items: [] }; };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const cleanLine = line.replace(/^\*+|\*+$/g, "").trim();
    if (line.indexOf("## ") === 0) {
      if (current) blocks.push(current);
      current = { header: line.replace(/^##\s*/, ""), items: [] };
    } else if (/^total\s*:?/i.test(cleanLine)) {
      const m = line.match(/(\d+)\s*m/);
      if (m) total = parseInt(m[1], 10);
    } else if (line.indexOf("→") === 0) {
      ensureBlock();
      current.items.push({ text: line.replace(/^→\s*/, ""), type: "recovery" });
    } else {
      ensureBlock();
      current.items.push({ text: line.replace(/^[-•]\s*/, "").replace(/\*\*/g, ""), type: "normal" });
    }
  }
  if (current) blocks.push(current);
  if (total === null) {
    total = 0;
    blocks.forEach((b) => { const hm = b.header.match(/(\d+)\s*m/); if (hm) total += parseInt(hm[1], 10); });
  }
  return { blocks, total };
}
const MATERIALS = ["aletas", "palas", "pullbuoy"];
function detectMaterial(blocks) {
  let text = "";
  blocks.forEach((b) => b.items.forEach((it) => { text += " " + it.text; }));
  text = text.replace(/\(?\s*sin\s+(?:aletas|palas|pullbuoy)\s*\)?/gi, " ");
  return MATERIALS.filter((m) => new RegExp(m, "i").test(text));
}

// metros que realmente suman las series (incluidas las recuperaciones "→")
function sumMeters(blocks) {
  let sum = 0;
  blocks.forEach((b) => b.items.forEach((it) => {
    const m = it.text.match(/^(?:(\d+)\s*x\s*)?(\d+)\s*m\b/i);
    if (m) sum += (m[1] ? parseInt(m[1], 10) : 1) * parseInt(m[2], 10);
  }));
  return sum;
}

function validate(list) {
  const errors = [], warnings = [], seen = new Set();
  if (!Array.isArray(list)) return { errors: ["data/workouts.json debe ser una lista"], warnings };
  list.forEach((w, i) => {
    const at = `#${i + 1} (${w && w.id})`;
    if (!w || typeof w !== "object") { errors.push(`${at}: no es un objeto`); return; }
    if (!w.id || typeof w.id !== "string") errors.push(`${at}: falta id`);
    else if (seen.has(w.id)) errors.push(`${at}: id repetido`);
    else seen.add(w.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date || "") || isNaN(Date.parse(w.date))) errors.push(`${at}: fecha no válida (${w.date}), usa AAAA-MM-DD`);
    if (!w.title) errors.push(`${at}: falta title`);
    if (!Array.isArray(w.blocks) || !w.blocks.length) { errors.push(`${at}: sin bloques`); return; }
    w.blocks.forEach((b, bi) => {
      if (!b.header) errors.push(`${at}: el bloque ${bi + 1} no tiene header`);
      if (!Array.isArray(b.items) || !b.items.length) errors.push(`${at}: el bloque ${bi + 1} no tiene series`);
      (b.items || []).forEach((it) => { if (!it.text || !["normal", "recovery"].includes(it.type)) errors.push(`${at}: serie no válida en el bloque ${bi + 1}`); });
    });
    if (!Number.isFinite(w.total) || w.total <= 0) errors.push(`${at}: total no válido`);
    else {
      const real = sumMeters(w.blocks);
      if (real !== w.total) warnings.push(`${at}: el total declarado es ${w.total}m pero las series suman ${real}m`);
    }
    if (w.rev !== undefined && !Number.isInteger(w.rev)) errors.push(`${at}: rev debe ser un entero`);
  });
  return { errors, warnings };
}

function report(list, onlyId) {
  const { errors, warnings } = validate(list);
  warnings.filter((w) => !onlyId || w.includes(`(${onlyId})`)).forEach((w) => console.log("  ⚠ " + w));
  errors.forEach((e) => console.log("  ✘ " + e));
  return errors.length === 0;
}

// ---- argumentos ----
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const k = argv[i].slice(2);
    args[k] = (argv[i + 1] && !argv[i + 1].startsWith("--")) ? argv[++i] : true;
  }
}

const list = JSON.parse(fs.readFileSync(FILE, "utf8"));

if (args.check) {
  const ok = report(list);
  console.log(ok ? `✔ ${list.length} entrenos válidos` : "✘ hay errores");
  process.exit(ok ? 0 : 1);
}

if (!args.plan) { console.error("Falta --plan <fichero con el plan>. Mira la cabecera de este script."); process.exit(1); }
const plan = parsePlan(fs.readFileSync(args.plan, "utf8").replace(/\r/g, ""));
if (!plan.blocks.length) { console.error("El plan está vacío o no tiene bloques (## ...)."); process.exit(1); }
const material = detectMaterial(plan.blocks);

let entry, replaced = false;
if (args.replace) {
  if (!args.id) { console.error("--replace necesita --id del entreno a corregir."); process.exit(1); }
  const idx = list.findIndex((w) => w.id === args.id);
  if (idx < 0) { console.error(`No existe el entreno ${args.id}.`); process.exit(1); }
  const old = list[idx];
  entry = { ...old, title: args.title || old.title, date: args.date || old.date, pool: args.pool || old.pool,
            blocks: plan.blocks, total: plan.total, material, rev: (old.rev || 0) + 1 };
  list[idx] = entry; replaced = true;
} else {
  if (!args.date || !args.title) { console.error("Faltan --date AAAA-MM-DD y --title \"...\"."); process.exit(1); }
  let id = args.id || `wk-${args.date}`;
  for (const suffix of ["b", "c", "d", "e"]) { if (!list.some((w) => w.id === id)) break; id = `wk-${args.date}-${suffix}`; }
  if (list.some((w) => w.id === id)) { console.error(`El id ${id} ya existe; usa --id.`); process.exit(1); }
  entry = { id, title: args.title, date: args.date, pool: args.pool || "25", blocks: plan.blocks, total: plan.total, progress: {}, material };
  list.push(entry);
}

list.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
console.log(`${replaced ? "Reemplazado" : "Añadido"}: ${entry.id} · ${entry.title} · ${entry.date} · ${entry.total}m · material: ${material.join(", ") || "ninguno"}${replaced ? " · rev " + entry.rev : ""}`);
const ok = report(list, entry.id);
if (!ok) { console.error("No se ha guardado nada: corrige los errores."); process.exit(1); }
fs.writeFileSync(FILE, JSON.stringify(list, null, 1) + "\n");
console.log(`✔ data/workouts.json guardado (${list.length} entrenos)`);
