// Prueba extremo a extremo con Edge/Chrome headless (CDP) y un Supabase simulado en memoria.`n// Uso: node tests/e2e.mjs   (opcional: BROWSER_PATH=ruta\al\navegador.exe)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = path.resolve(process.argv[2] || path.join(import.meta.dirname, ".."));
const EDGE = process.env.BROWSER_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"; // Edge o Chrome
const PORT = 8123, CDP = 9333;
const CODE = "club-secreto-123";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

// ---- Supabase simulado ----
const club = { id: "c1", name: "Club de Prueba", members: [{ name: "Arturo", emoji: "🦈" }, { name: "Rubén" }] };
const rows = new Map(); // "member|id" -> row
const PINS = { "Arturo": "1111", "Rubén": "2222" };
const comments = []; let nextCid = 1;
let ADMIN = "clave-admin-larga";
let failing = false, cloudMode = true, rpcLog = [];
const access = (b) => { const p = String(b.p_pin || ""); return PINS[b.p_member] === p ? "ok" : p === ADMIN ? "admin" : "invalid_pin"; };
function rpc(fn, b) {
  if (failing) return [500, "boom"];
  if (String(b.p_code || "").trim().toLowerCase() !== CODE) return [400, JSON.stringify({ code: "28000", message: "invalid_club_code" })];
  if (fn === "join_club") return [200, JSON.stringify(club)];
  if (fn === "pull_comments" || fn === "post_comment" || fn === "delete_comment") {
    const st = access(b); if (st === "invalid_pin") return [200, JSON.stringify({ status: st, rows: [] })];
    const now = () => new Date().toISOString();
    if (fn === "pull_comments") return [200, JSON.stringify({ status: st, rows: comments.filter((c) => !b.p_since ? !c.deleted : c.updated_at > b.p_since) })];
    if (fn === "post_comment") {
      const body = String(b.p_body).trim(); if (body.length > 400) return [400, "comment_too_long"];
      const row = { id: nextCid++, workout_id: b.p_workout_id, member: b.p_member, body, deleted: false, created_at: now(), updated_at: now() };
      comments.push(row); return [200, JSON.stringify({ status: st, row })];
    }
    const c = comments.find((x) => x.id === b.p_id && !x.deleted && (st === "admin" || x.member === b.p_member));
    if (c) { c.deleted = true; c.body = ""; c.updated_at = now(); }
    return [200, JSON.stringify({ status: st, deleted: !!c })];
  }
  if (fn === "login_member") return [200, JSON.stringify({ status: access(b) })];
  if (fn === "pull_member") {
    const st = access(b); if (st === "invalid_pin") return [200, JSON.stringify({ status: st, rows: [] })];
    return [200, JSON.stringify({ status: st, rows: [...rows.entries()].filter(([k]) => k.startsWith(b.p_member + "|")).map(([, v]) => v) })];
  }
  if (fn === "push_member") {
    if (!club.members.some((m) => m.name === b.p_member)) return [400, "invalid_member"];
    const st = access(b); if (st === "invalid_pin") return [200, JSON.stringify({ status: st })];
    const k = b.p_member + "|" + b.p_workout_id, cur = rows.get(k);
    if (!cur || Date.parse(cur.updated_at) < Date.parse(b.p_updated_at))
      rows.set(k, { workout_id: b.p_workout_id, data: b.p_deleted ? null : b.p_data, deleted: b.p_deleted, updated_at: b.p_updated_at });
    return [200, JSON.stringify({ status: st })];
  }
  return [404, "?"];
}
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/mock/rest/v1/rpc/")) {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      const fn = url.pathname.split("/").pop();
      const b = JSON.parse(body || "{}"); rpcLog.push(fn);
      const [code, text] = rpc(fn, b);
      res.writeHead(code, { "Content-Type": "application/json" }); res.end(text);
    });
    return;
  }
  if (url.pathname === "/config.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" });
    res.end(cloudMode
      ? `window.APP_CONFIG={appName:"Swim Team",supabaseUrl:"http://localhost:${PORT}/mock",supabaseAnonKey:"test"};`
      : `window.APP_CONFIG={appName:"Swim Team",supabaseUrl:"",supabaseAnonKey:""};`);
    return;
  }
  let p = path.join(ROOT, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); res.end("nf"); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); res.end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(PORT, r));

// ---- Edge + CDP ----
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "edge-e2e-"));
const edge = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://localhost:${CDP}/json/list`)).json(); if (targets.find((t) => t.type === "page")) break; } catch {} await sleep(200); }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
const consoleErrors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") consoleErrors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable"); await send("Page.enable");
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr + " -> " + JSON.stringify(r.result.exceptionDetails.exception?.description)); return r.result.result.value; };
const nav = async () => { await send("Page.navigate", { url: `http://localhost:${PORT}/` }); await sleep(900); };
const until = async (expr, what, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return; } catch {} await sleep(150); } throw new Error("timeout: " + what); };

let pass = 0, fail = 0;
const check = (ok, name, extra = "") => { (ok ? pass++ : fail++); console.log((ok ? "  ✔ " : "  ✘ ") + name + (ok ? "" : "  " + extra)); };
const WK = "wk-2026-12-13-b";
const stored = () => ev(`(function(){var k=Object.keys(localStorage).filter(function(k){return k.indexOf("cst_workouts_v2_")===0})[0];return k?JSON.parse(localStorage.getItem(k)):null})()`);
const status = () => ev(`document.getElementById("syncStatus").textContent`);
const pickMember = async (i, pin) => {
  await ev(`document.querySelectorAll("#loginGrid .login-btn")[${i}].click()`);
  await until(`document.getElementById("stepPin").style.display===""`, "paso PIN");
  await ev(`document.getElementById("pinInput").value=${JSON.stringify(pin)};document.getElementById("pinBtn").click()`);
};

try {
  console.log("\n== Modo nube ==");
  await nav();
  await until(`document.getElementById("stepCode").style.display===""`, "paso código");
  check(true, "arranca mostrando el paso del código");

  await ev(`document.getElementById("clubCodeInput").value="mal";document.getElementById("clubCodeBtn").click()`);
  await until(`document.getElementById("loginError").textContent.indexOf("incorrecto")>=0`, "error de código");
  check(true, "código incorrecto muestra error");

  await ev(`document.getElementById("clubCodeInput").value=" ${CODE.toUpperCase()} ";document.getElementById("clubCodeBtn").click()`);
  await until(`document.querySelectorAll("#loginGrid .login-btn").length===2`, "lista de miembros");
  check(true, "código correcto (sin distinguir mayúsculas) muestra los miembros del servidor");
  check((await ev(`document.getElementById("loginTitle").textContent`)) === "Club de Prueba", "el título pasa a ser el nombre del club");

  // PIN: un PIN incorrecto (o el de otro nadador) no deja entrar
  await pickMember(1, "1111");
  await until(`document.getElementById("loginError").textContent.indexOf("PIN incorrecto")>=0`, "error de PIN");
  check((await ev(`document.getElementById("appRoot").style.display`)) === "none", "el PIN de otro nadador no deja entrar");
  await pickMember(1, "2222");
  await until(`document.getElementById("appRoot").style.display==="block" && document.getElementById("workoutList").innerHTML.length>100`, "app cargada");
  check(true, "con el PIN correcto entra");
  check((await ev(`document.getElementById("fatalError").style.display`)) === "none", "sin error fatal al arrancar");
  const n = (await stored())?.length;
  const expected = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "data", "workouts.json"), "utf8")).length;
  check(n === expected, `los ${expected} entrenos del club están cargados`, "n=" + n);
  await until(`document.getElementById("syncStatus").textContent.indexOf("Sincronizado")>=0`, "estado sincronizado");
  check(true, "estado: Sincronizado");

  await ev(`window.csApp.selectWorkout("${WK}"); window.csApp.toggleCheckbox("${WK}","0-0",true); window.csApp.setHeartRate("${WK}","0-0","150")`);
  await until(`1`, "x"); await sleep(1800);
  const row = rows.get("Rubén|" + WK);
  check(row && row.data.progress["0-0"] === true, "el progreso se sube a la nube", JSON.stringify(row)?.slice(0, 120));
  check(row && !("_u" in row.data) && !("id" in row.data), "no se suben campos internos (id, _u)");
  check(![...rows.keys()].some((k) => k.startsWith("Arturo|")), "no se mezclan datos entre nadadores");

  // el caso real: limpiar el navegador
  await ev(`localStorage.clear()`);
  await nav();
  await until(`document.getElementById("stepCode").style.display===""`, "tras limpiar pide código");
  check(true, "tras limpiar el navegador vuelve a pedir el código");
  await ev(`document.getElementById("clubCodeInput").value="${CODE}";document.getElementById("clubCodeBtn").click()`);
  await until(`document.querySelectorAll("#loginGrid .login-btn").length===2`, "miembros 2");
  await pickMember(1, "2222");
  await until(`document.getElementById("syncStatus").textContent.indexOf("Sincronizado")>=0`, "sincronizado tras restaurar");
  await sleep(300);
  const restored = (await stored()).find((w) => w.id === WK);
  check(restored?.progress?.["0-0"] === true && restored?.heartRate?.["0-0"] === 150, "el progreso y la FC se recuperan tras limpiar el navegador", JSON.stringify(restored?.progress));

  // sin conexión: se guarda local y se sube al volver
  failing = true;
  await ev(`window.csApp.toggleCheckbox("${WK}","0-1",true)`);
  await sleep(1800);
  check((await status()).indexOf("pendientes") >= 0, "con el servidor caído muestra «cambios pendientes»", await status());
  check((await stored()).find((w) => w.id === WK).progress["0-1"] === true, "el cambio queda guardado en local");
  failing = false;
  await ev(`window.dispatchEvent(new Event("online"))`);
  await until(`document.getElementById("syncStatus").textContent.indexOf("Sincronizado")>=0`, "recupera");
  check(rows.get("Rubén|" + WK).data.progress["0-1"] === true, "al volver la conexión se sube lo pendiente");

  // último cambio gana: otro dispositivo cambia más tarde
  const r = rows.get("Rubén|" + WK);
  rows.set("Rubén|" + WK, { ...r, data: { ...r.data, progress: { "0-0": true, "0-1": true, "0-2": true } }, updated_at: new Date(Date.now() + 5000).toISOString() });
  await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
  await until(`(function(){var k=Object.keys(localStorage).filter(function(k){return k.indexOf("cst_workouts_v2_")===0})[0];return JSON.parse(localStorage.getItem(k)).filter(function(w){return w.id==="${WK}"})[0].progress["0-2"]===true})()`, "cambio remoto más nuevo");
  check(true, "un cambio más reciente hecho en otro dispositivo se aplica");

  // crear entreno propio y borrarlo
  check((await ev(`!document.getElementById("btnGen")`)) === true, "ya no hay un botón suelto de «Generar entreno automático»");
  await ev(`document.getElementById("btnAdd").click()`);
  await until(`document.getElementById("newChoiceOverlay").classList.contains("show")`, "pregunta manual o automático");
  check(true, "«Nuevo entreno» pregunta si se crea manual o automático");
  await ev(`document.getElementById("chooseManual").click()`);
  check((await ev(`document.getElementById("overlay").classList.contains("show") && !document.getElementById("newChoiceOverlay").classList.contains("show")`)) === true, "«Manual» abre el formulario del entreno");
  await ev(`document.getElementById("fTitle").value="Mío";document.getElementById("fPlan").value="## Bloque (200m)\\n- 200m suave\\n\\nTotal: 200m";window.csApp.saveWorkout()`);
  await sleep(1800);
  const mine = [...rows.values()].find((v) => v.data && v.data.title === "Mío");
  check(!!mine, "un entreno propio nuevo se sincroniza");

  // validación de miembro en el servidor y recarga con sesión guardada
  await nav();
  await until(`document.getElementById("appRoot").style.display==="block"`, "auto-login");
  check(true, "recarga con la sesión guardada entra directo");

  // ---- comentarios del entreno ----
  await until(`document.getElementById("workoutList").innerHTML.length>100`, "lista");
  await ev(`window.confirm=function(){return true}; window.csApp.selectWorkout("${WK}")`);
  await until(`!!document.getElementById("commentsSection") && document.getElementById("commentList").textContent.indexOf("Aún no hay comentarios")>=0`, "hilo vacío");
  check(true, "el entreno muestra su hilo de comentarios (vacío al principio)");
  await ev(`document.getElementById("commentInput").value="  Muy buen entreno, el umbral costó  ";document.getElementById("commentInput").dispatchEvent(new Event("input"));document.getElementById("commentSend").click()`);
  await until(`document.querySelectorAll("#commentList .comment").length===1`, "comentario publicado");
  check((await ev(`document.querySelector("#commentList .comment .comment-body").textContent`)) === "Muy buen entreno, el umbral costó", "el comentario se publica (sin espacios sobrantes)");
  check((await ev(`document.querySelector("#commentList .comment").classList.contains("mine")`)) === true, "mi comentario se marca como mío");
  check(comments.length === 1 && comments[0].member === "Rubén" && comments[0].workout_id === WK, "se guarda en el servidor con mi nombre y el entreno");
  check((await ev(`document.getElementById("commentInput").value`)) === "", "tras enviar se vacía la caja");
  await ev(`if(!document.querySelector('.workout-card[data-id="${WK}"]')) window.csApp.togglePastWorkouts()`);
  check((await ev(`document.querySelector('.workout-card[data-id="${WK}"] .wc-comments').textContent`)).indexOf("1") >= 0, "la tarjeta del entreno muestra el contador 💬 1");
  // el borrador no se pierde cuando la vista se vuelve a pintar
  await ev(`document.getElementById("commentInput").value="escribiendo…";document.getElementById("commentInput").dispatchEvent(new Event("input"));window.csApp.toggleCheckbox("${WK}","0-5",true)`);
  await sleep(400);
  check((await ev(`document.getElementById("commentInput").value`)) === "escribiendo…", "el borrador se conserva al repintar el entreno");
  await ev(`document.getElementById("commentInput").value="";document.getElementById("commentInput").dispatchEvent(new Event("input"))`);
  check((await ev(`document.getElementById("commentInput").getAttribute("maxlength")`)) === "400", "la caja limita a 400 caracteres");
  // comentario de otro nadador: se ve, pero no se puede borrar
  // otro nadador comenta desde su móvil: llega en el siguiente ciclo de sincronización (sin consulta propia)
  const nPull = (fn) => rpcLog.filter((f) => f === fn).length;
  const before = { c: nPull("pull_comments"), m: nPull("pull_member") };
  comments.push({ id: nextCid++, workout_id: WK, member: "Arturo", body: "Yo fui con aletas <b>todo</b>", deleted: false, created_at: new Date().toISOString(), updated_at: new Date(Date.now() + 1000).toISOString() });
  await sleep(300);
  check((await ev(`document.querySelectorAll("#commentList .comment").length`)) === 1, "el comentario de otro no aparece hasta el siguiente ciclo (sin polling propio)");
  await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
  await until(`document.querySelectorAll("#commentList .comment").length===2`, "comentario de otro");
  await sleep(300);
  const dC = nPull("pull_comments") - before.c, dM = nPull("pull_member") - before.m;
  check(dC >= 1 && dC === dM, "los comentarios se bajan dentro del ciclo de sincronización: una consulta de comentarios por cada ciclo", `comentarios=${dC} ciclos=${dM}`);
  check(true, "se ve el comentario de otro nadador");
  check((await ev(`document.querySelector("#commentList .comment:not(.mine) .comment-body").innerHTML`)).indexOf("&lt;b&gt;") >= 0, "el texto del comentario se escapa (no ejecuta HTML)");
  check((await ev(`document.querySelectorAll("#commentList .comment-del").length`)) === 1, "solo puedo borrar el mío");
  await ev(`document.querySelector("#commentList .comment-del").click()`);
  await until(`document.querySelectorAll("#commentList .comment").length===1`, "borrado");
  check(comments.filter((c) => !c.deleted).length === 1 && comments.find((c) => !c.deleted).member === "Arturo", "mi comentario se borra y el de Arturo se queda");

  // el administrador entra como cualquier nadador con su contraseña
  await ev(`window.csApp.switchUser()`); await sleep(900);
  await until(`document.querySelectorAll("#loginGrid .login-btn").length===2`, "lista tras cambiar de nadador");
  check((await ev(`Object.keys(localStorage).filter(function(k){return k.indexOf("cst_pin_v1_")===0}).length`)) === 0, "cambiar de nadador olvida los PIN guardados");
  await pickMember(0, ADMIN);
  await until(`document.getElementById("appRoot").style.display==="block"`, "admin entra");
  await until(`document.getElementById("syncStatus").textContent.indexOf("Sincronizado")>=0`, "admin sincroniza");
  check(true, "la contraseña de administración abre a cualquier nadador");
  await ev(`window.confirm=function(){return true}; window.csApp.selectWorkout("${WK}")`);
  await until(`document.querySelectorAll("#commentList .comment").length===1`, "admin ve el hilo");
  check((await ev(`document.querySelectorAll("#commentList .comment-del").length`)) === 1, "el administrador puede borrar cualquier comentario");
  await ev(`document.querySelector("#commentList .comment-del").click()`);
  await until(`document.querySelectorAll("#commentList .comment").length===0`, "admin borra");
  check(comments.every((c) => c.deleted), "…y se borra en el servidor");

  // si se cambia la contraseña/PIN guardado, el servidor lo rechaza y la app lo vuelve a pedir
  ADMIN = "clave-admin-nueva";
  await ev(`document.dispatchEvent(new Event("visibilitychange"))`);
  await until(`document.getElementById("loginError").textContent.indexOf("PIN incorrecto")>=0`, "PIN rechazado");
  check((await ev(`document.getElementById("appRoot").style.display`)) === "none", "un PIN rechazado por el servidor vuelve a la pantalla de acceso");
  check((await ev(`Object.keys(localStorage).filter(function(k){return k.indexOf("cst_pin_v1_")===0}).length`)) === 0, "y se olvida el PIN guardado");

  console.log("\n== Modo local (sin Supabase) ==");
  cloudMode = false;
  await ev(`localStorage.clear()`); await nav();
  await until(`document.getElementById("stepLocal").style.display===""`, "paso local");
  await ev(`document.getElementById("localNameInput").value="Marta";document.getElementById("localNameBtn").click()`);
  await until(`document.getElementById("appRoot").style.display==="block" && document.getElementById("workoutList").innerHTML.length>100`, "app local");
  check((await status()).indexOf("solo en este navegador") >= 0, "estado: guardado solo en este navegador", await status());
  check((await ev(`document.getElementById("fatalError").style.display`)) === "none", "sin error fatal");
  await ev(`window.csApp.toggleCheckbox("${WK}","0-0",true)`);
  await nav();
  await until(`document.getElementById("appRoot").style.display==="block"`, "auto-login local");
  check((await stored()).find((w) => w.id === WK).progress["0-0"] === true, "el progreso local persiste tras recargar");

  // ---- aviso de entrenos nuevos ----
  const seedList = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "data", "workouts.json"), "utf8")).sort((x, y) => x.date.localeCompare(y.date));
  const seenKey = `Object.keys(localStorage).filter(function(k){return k.indexOf("cst_seen_v1_")===0})[0]`;
  const seenIds = () => ev(`JSON.parse(localStorage.getItem(${seenKey}))`);
  const bannerOn = () => ev(`document.getElementById("newBanner").style.display!=="none"`);
  check((await bannerOn()) === false, "primer uso: no avisa de todo el historial");
  check((await seenIds()).length === seedList.length, "primer uso: los entrenos que ya existían se toman como vistos");
  const [n1, n2] = seedList.slice(-2);          // los dos últimos "se publican" después
  await ev(`localStorage.setItem(${seenKey}, JSON.stringify(${JSON.stringify(seedList.slice(0, -2).map((w) => w.id))}))`);
  await nav();
  await until(`document.getElementById("newBanner").style.display!=="none"`, "banner");
  const bt = await ev(`document.getElementById("newBanner").textContent`);
  check(bt.indexOf("2 entrenos nuevos") >= 0 && bt.indexOf(n1.title) >= 0 && bt.indexOf(n2.title) >= 0, "avisa de los 2 entrenos nuevos con sus títulos", bt);
  await ev(`document.querySelector("#newBanner .nb-primary").click()`);
  await sleep(300);
  check((await ev(`document.getElementById("heroSub").textContent`)).indexOf(n1.title) >= 0, "«Ver» abre el primero de los nuevos (el más antiguo)");
  const bt2 = await ev(`document.getElementById("newBanner").textContent`);
  check(bt2.indexOf("1 entreno nuevo") >= 0 && bt2.indexOf(n2.title) >= 0 && bt2.indexOf(n1.title) < 0, "al abrir uno, deja de contar como nuevo", bt2);
  await ev(`document.querySelector("#newBanner .nb-btn:not(.nb-primary)").click()`);
  await sleep(200);
  check((await bannerOn()) === false && (await seenIds()).length === seedList.length, "«Descartar» marca todos como vistos y oculta el aviso");
  await nav(); await sleep(300);
  check((await bannerOn()) === false, "tras recargar no vuelve a avisar");
  await ev(`window.csApp.selectWorkout("${WK}")`); await sleep(200);
  check((await ev(`!!document.getElementById("commentsSection")`)) === false, "en modo local no se muestra el hilo de comentarios");

  // PDF + técnica + generador no deben romper
  await ev(`document.getElementById("btnAdd").click(); document.getElementById("chooseAuto").click()`);
  check((await ev(`document.getElementById("genOverlay").classList.contains("show") && !document.getElementById("newChoiceOverlay").classList.contains("show")`)) === true, "«Automático» abre el generador");
  await ev(`window.csApp.closeGenerator(); window.csApp.openNewWorkout("2026-12-25"); document.getElementById("chooseAuto").click()`);
  check((await ev(`document.getElementById("gDate").value`)) === "2026-12-25", "el generador conserva la fecha del día pulsado en el calendario");
  await ev(`window.csApp.runGenerator()`);
  check((await ev(`document.getElementById("fDate").value`)) === "2026-12-25", "y el entreno generado queda en esa fecha");
  await ev(`window.csApp.closeModal()`);
  // piscina de 25m o 50m: en 50m no hay tramos de 25m y los metros siempre cuadran
  const gen = (dist, obj, mats, pool) => ev(`(function(){
    document.getElementById("gDistance").value=${dist}; document.getElementById("gObjective").value="${obj}";
    document.getElementById("gMatAletas").checked=${mats}; document.getElementById("gMatPalas").checked=${mats}; document.getElementById("gMatPullbuoy").checked=${mats};
    document.getElementById("gPool").value="${pool}"; window.csApp.openGenerator(); window.csApp.runGenerator();
    var r={plan:document.getElementById("fPlan").value,pool:document.getElementById("fPool").value}; window.csApp.closeModal(); return r })()`);
  let bad50 = [], badTotal = [], badPool = [], nGen = 0, saw25in25 = false;
  for (const pool of [25, 50]) for (const obj of ["velocidad", "resistencia", "regeneracion"]) for (const dist of [800, 1500, 2000, 2250, 3000, 4500]) for (const mats of [true, false]) for (let rep = 0; rep < 6; rep++) {
    const r = await gen(dist, obj, mats, pool); nGen++;
    const total = parseInt(/Total: (\d+)m/.exec(r.plan)[1], 10);
    if (r.pool !== String(pool)) badPool.push(`${pool}/${obj}/${dist}`);
    if (total !== dist) badTotal.push(`${pool}m ${obj} ${dist}: ${total}`);
    if (pool === 50 && /(^|[^\d])25m/.test(r.plan)) bad50.push(`${obj} ${dist}\n${r.plan}`);
    if (pool === 25 && /(^|[^\d])25m/.test(r.plan)) saw25in25 = true;
  }
  check(badPool.length === 0, "el entreno generado guarda la piscina elegida (25 o 50)", badPool.slice(0, 3).join(" | "));
  check(badTotal.length === 0, `los metros siempre cuadran con lo pedido (${nGen} entrenos probados en 25m y 50m)`, badTotal.slice(0, 3).join(" | "));
  check(bad50.length === 0, "en piscina de 50m no aparece ningún tramo de 25m", bad50[0]);
  check(saw25in25, "en piscina de 25m siguen saliendo tramos de 25m (no se ha roto)");
  await sleep(300);
  check((await ev(`document.getElementById("fTitle").value.length`)) > 0, "el generador de entrenos funciona");
  await ev(`window.csApp.closeModal()`);
  await ev(`window.csApp.switchTab("tecnica")`); await sleep(300);
  check((await ev(`document.querySelectorAll(".tech-card").length`)) >= 15, "la pestaña Técnica muestra los términos");
  await ev(`document.querySelector(".tech-details").open = true`); await sleep(400);
  check((await ev(`document.querySelectorAll(".tech-body svg").length`)) === 1, "al abrir un término se dibuja su animación SVG");
  await ev(`window.csApp.switchTab("videos")`); await sleep(300);
  check((await ev(`document.getElementById("tabVideos").className.indexOf("active")>=0 && document.getElementById("mainPanel").textContent.indexOf("Próximamente")>=0`)) === true, "la pestaña Vídeos muestra «Próximamente»");
  await ev(`window.csApp.switchTab("metrics")`); await sleep(300);
  check((await ev(`document.getElementById("mainPanel").innerHTML.length`)) > 200, "la pestaña Métricas renderiza");
  // el PDF numera los bloques por orden (1., 2., ...) aunque se repartan en dos columnas
  await ev(`window.__pdfHeads=[];(function(){var O=window.jspdf.jsPDF;window.jspdf.jsPDF=function(){var d=new (Function.prototype.bind.apply(O,[null].concat([].slice.call(arguments))))();var t=d.text.bind(d);d.text=function(x){var s=Array.isArray(x)?x.join(" "):String(x);if(/^\\d+\\. /.test(s))window.__pdfHeads.push(s);return t.apply(null,arguments)};return d}})()`);
  await ev(`window.csApp.switchTab("workouts"); window.csApp.exportPdf("${WK}")`); await sleep(1500);
  const heads = await ev(`window.__pdfHeads`);
  const nBlocks = await ev(`JSON.parse(localStorage.getItem(Object.keys(localStorage).filter(function(k){return k.indexOf("cst_workouts_v2_")===0})[0])).filter(function(w){return w.id==="${WK}"})[0].blocks.length`);
  check(heads.length === nBlocks && heads.map((h) => parseInt(h)).sort((a, b) => a - b).every((n, i) => n === i + 1), "el PDF numera cada bloque del 1 al " + nBlocks, JSON.stringify(heads));
  check((await ev(`document.getElementById("pdfOverlay").classList.contains("show")`)) === true, "exportar PDF abre la ventana de guardado");
} catch (e) {
  fail++; console.log("  ✘ EXCEPCIÓN:", e.message);
  try { console.log("  estado:", await ev(`JSON.stringify({app:document.getElementById("appRoot").style.display, list:document.getElementById("workoutList").innerHTML.length, listKids:document.querySelectorAll("#workoutList *").length, fatal:document.getElementById("fatalError").textContent, sync:document.getElementById("syncStatus").textContent, keys:Object.keys(localStorage)})`)); } catch {}
}
console.log("\nErrores JS no capturados:", consoleErrors.length ? consoleErrors : "ninguno");
console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
edge.kill(); server.close();
setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(fail ? 1 : 0); }, 800);


