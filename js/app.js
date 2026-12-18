(function(){
  "use strict";
  var THEME_KEY = "cst_theme_v1";
  var USER_KEY = "cst_current_user_v1";
  var sanitizeUser = function(name){ return String(name||"").trim().toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-"); };
  var currentUser = null;
  var currentPin = null;       // PIN del nadador (o contraseña de administración) para la nube
  var workouts = [];
  var activeId = null;
  var sidebarView = "workouts"; // "workouts" | "metrics" | "tecnica" | "videos"

  // ---------- glosario técnico ----------
  var GLOSSARY = [
    { match: /foco en agarre/i, term: "Foco en agarre", def: "Concentrarse en fijar bien la mano y el antebrazo en el agua nada más entrar, antes de empezar a tirar." },
    { match: /rotaci[oó]n de cadera/i, term: "Técnica de rotación de cadera", def: "Girar el tronco desde la cadera con cada brazada, en vez de nadar plano, para ganar alcance y potencia." },
    { match: /tracci[oó]n potente/i, term: "Tracción potente", def: "Aplicar la máxima fuerza posible durante toda la fase de tirón del brazo bajo el agua." },
    { match: /ritmo umbral/i, term: "Ritmo umbral", def: "Nadar al ritmo más rápido que puedas sostener sin acumular fatiga excesiva (el límite entre aeróbico y anaeróbico)." },
    { match: /velocidad pura/i, term: "Velocidad pura", def: "Nadar al máximo esfuerzo posible, priorizando la velocidad sobre la técnica o la resistencia." },
    { match: /deslizamiento/i, term: "Deslizamiento", def: "Aprovechar al máximo el impulso tras cada brazada antes de iniciar la siguiente, minimizando el número de brazadas." },
    { match: /entrada de mano/i, term: "Técnica de entrada de mano", def: "Cuidar el ángulo y el punto exacto donde la mano entra en el agua, evitando que entre plana o cruzada." },
    { match: /t[eé]cnica de respiraci[oó]n/i, term: "Técnica de respiración", def: "Trabajar el momento y la fluidez de la inspiración/espiración sin romper el ritmo de nado." },
    { match: /t[eé]cnica limpia/i, term: "Técnica limpia", def: "Priorizar la ejecución correcta del gesto (agarre, rotación, patada) sobre la velocidad." },
    { match: /ritmo (suave-constante|moderado-constante|suave-moderado)/i, term: "Ritmo suave / moderado-constante", def: "Ritmo cómodo y sostenible, muy por debajo del umbral, sin fatiga acumulada." },
    { match: /cambio de ritmo/i, term: "Cambio de ritmo", def: "Alternar tramos de técnica limpia y velocidad dentro de una misma serie, sin parar en la pared." },
    { match: /catch-?up/i, term: "Catch-up", def: "Un brazo espera extendido delante hasta que el otro lo toca; trabaja el alcance y evita acortar la brazada." },
    { match: /pu[ñn]o cerrado/i, term: "Puño cerrado", def: "Nadar con las manos cerradas para sentir el antebrazo; al abrir la mano de nuevo se nota más agarre." },
    { match: /6 patadas/i, term: "6 patadas + 1 brazada", def: "De lado con un brazo extendido: 6 patadas y una brazada para girar al otro lado; mejora el equilibrio y la rotación." },
    { match: /a un brazo/i, term: "Brazada a un brazo", def: "Nadar con un solo brazo mientras el otro queda extendido delante, alternando; ayuda a corregir los fallos de cada brazada." },
    { match: /sculling/i, term: "Sculling", def: "Pequeños movimientos de las manos hacia fuera y hacia dentro, con los codos altos, para sentir el apoyo del agua." },
    { match: /arrastre de dedos/i, term: "Arrastre de dedos", def: "En el recobro, los dedos rozan la superficie del agua; mantiene el codo alto y relaja el hombro." },
    { match: /patada lateral/i, term: "Patada lateral", def: "Patear de lado con un brazo extendido y el otro pegado al cuerpo; trabaja la posición del cuerpo y la rotación de cadera." },
    { match: /cremallera/i, term: "Cremallera", def: "En el recobro, la mano sube pegada al costado, de la cadera a la axila, como cerrando una cremallera; mantiene el codo alto y el recobro relajado." },
    { match: /apnea/i, term: "Apnea", def: "Nadar sin respirar durante un tramo corto, a ritmo suave. Hazlo siempre con un compañero vigilando, sin hiperventilar antes y sin forzar: si notas mareo o necesidad fuerte de aire, para y respira." }
  ];
  // Series de alta intensidad: donde tiene sentido apuntar la frecuencia cardíaca
  function isHighIntensity(text){
    return /ritmo umbral|velocidad pura|tracci[oó]n potente|ritmo fuerte/i.test(text);
  }
  function explanationsForBlock(b){
    var found = [];
    var seen = {};
    b.items.forEach(function(it){
      GLOSSARY.forEach(function(g){
        if(g.match.test(it.text) && !seen[g.term]){
          seen[g.term] = true;
          found.push(g);
        }
      });
    });
    return found;
  }

  // ---------- theme ----------
  function applyTheme(t){
    if(t){ document.documentElement.setAttribute("data-theme", t); }
    else{ document.documentElement.removeAttribute("data-theme"); }
    var btn = document.getElementById("themeToggle");
    var isDark = t === "dark" || (!t && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    // botón pequeño solo con icono: muestra el modo al que se cambia
    btn.textContent = isDark ? "☀️" : "🌙";
    var label = isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
    btn.title = label; btn.setAttribute("aria-label", label);
  }
  function loadTheme(){
    try{
      var t = localStorage.getItem(THEME_KEY);
      applyTheme(t || null);
    }catch(e){ applyTheme(null); }
  }
  function toggleTheme(){
    var current = document.documentElement.getAttribute("data-theme");
    var isDarkNow = current === "dark" || (!current && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var next = isDarkNow ? "light" : "dark";
    applyTheme(next);
    try{ localStorage.setItem(THEME_KEY, next); }catch(e){}
  }
  loadTheme();

  // ---------- parsing ----------
  function parsePlan(text){
    var lines = text.split("\n");
    var blocks = [];
    var current = null;
    var total = null;
    function ensureBlock(){
      if(!current){ current = { header: "Entreno", items: [] }; }
    }
    for(var i=0;i<lines.length;i++){
      var raw = lines[i];
      var line = raw.trim();
      if(!line) continue;
      var cleanLine = line.replace(/^\*+|\*+$/g, "").trim();
      if(line.indexOf("## ") === 0){
        if(current) blocks.push(current);
        current = { header: line.replace(/^##\s*/,""), items: [] };
      } else if(/^total\s*:?/i.test(cleanLine)){
        var m = line.match(/(\d+)\s*m/);
        if(m) total = parseInt(m[1],10);
      } else if(line.indexOf("→") === 0){
        ensureBlock();
        current.items.push({ text: line.replace(/^→\s*/,""), type:"recovery" });
      } else {
        // cualquier otra línea con contenido se guarda como serie,
        // aunque no lleve "-" delante ni el texto siga el formato exacto del chat
        ensureBlock();
        current.items.push({ text: line.replace(/^[-•]\s*/,"").replace(/\*\*/g,""), type:"normal" });
      }
    }
    if(current) blocks.push(current);
    if(total === null){
      total = 0;
      blocks.forEach(function(b){
        var hm = b.header.match(/(\d+)\s*m/);
        if(hm) total += parseInt(hm[1],10);
      });
    }
    return { blocks: blocks, total: total };
  }

  // ---------- almacenamiento: copia local + sincronización mínima ----------
  // Cada nadador guarda en su navegador (localStorage) y, si hay Supabase configurado,
  // sube además una copia por entreno. Al abrir en otro dispositivo, o tras limpiar el
  // navegador, se vuelve a bajar entrando con el código del club y el nombre.
  // Gana siempre el cambio más reciente de cada entreno. Los entrenos del club vienen
  // de data/workouts.json; en la nube solo se guarda lo que cada nadador toca o crea.
  var CFG = window.APP_CONFIG || {};
  var club = null;            // { id, name, members } cuando hay nube
  var clubCode = null;
  var mode = "local";         // "cloud" | "local"
  var loading = true;
  var pendingDeleteId = null;
  var outbox = {};            // id -> { ts, data | null (borrado) }: cambios aún sin subir
  var flushTimer = null, busy = false, resync = false;
  var SEEDS = [];

  function appName(){ return (club && club.name) || CFG.appName || "Lane Up"; }
  function scopeKey(){ return (club ? club.id : "local") + "_" + sanitizeUser(currentUser); }
  function storageKey(){ return "cst_workouts_v2_" + scopeKey(); }
  function outboxKey(){ return "cst_outbox_v2_" + scopeKey(); }
  function readJson(key, fallback){
    try{ var raw = localStorage.getItem(key); if(raw) return JSON.parse(raw); }catch(e){}
    return fallback;
  }
  function writeJson(key, value){ try{ localStorage.setItem(key, JSON.stringify(value)); }catch(e){} }

  var seedsReady = fetch("data/workouts.json", { cache: "no-cache" })
    .then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function(list){ SEEDS = Array.isArray(list) ? list : []; })
    .catch(function(e){
      console.error("No se pudieron cargar los entrenos del club", e);
      setTimeout(function(){ showToast("No se pudieron cargar los entrenos del club."); }, 0);
    });

  function seedWorkouts(){ return JSON.parse(JSON.stringify(SEEDS)); }
  function isValidWorkout(w){ return !!(w && typeof w === "object" && w.id && Array.isArray(w.blocks)); }

  function loadLocal(){
    var list = readJson(storageKey(), []);
    workouts = (Array.isArray(list) ? list : []).filter(isValidWorkout);
    migrateSeeds();
    saveLocal();
  }
  function saveLocal(){ writeJson(storageKey(), workouts); }
  function saveOutbox(){ writeJson(outboxKey(), outbox); }

  // Si se modifica un entreno del club después de publicarlo, se sube su número "rev".
  // Quien tenga una versión anterior la recibe actualizada una sola vez; se conserva
  // lo marcado en los bloques que no han cambiado.
  function reviseSeed(existing, c){
    if((c.rev || 0) <= (existing.rev || 0)) return null;
    function sameBlock(i){
      return !!(existing.blocks && existing.blocks[i] && c.blocks[i] && JSON.stringify(existing.blocks[i]) === JSON.stringify(c.blocks[i]));
    }
    function keep(map){
      var out = {};
      Object.keys(map || {}).forEach(function(k){ if(sameBlock(parseInt(k.split("-")[0], 10))) out[k] = map[k]; });
      return out;
    }
    return Object.assign({}, c, { progress: keep(existing.progress), heartRate: keep(existing.heartRate), _u: existing._u });
  }
  // Añade los entrenos del club que falten y aplica las revisiones. Devuelve si cambió algo.
  function migrateSeeds(){
    var changed = false;
    seedWorkouts().forEach(function(c){
      var idx = workouts.findIndex(function(w){ return w.id === c.id; });
      if(idx === -1){ workouts.push(c); changed = true; }
      else {
        var revised = reviseSeed(workouts[idx], c);
        if(revised){ workouts[idx] = revised; changed = true; }
      }
    });
    return changed;
  }

  function pickMostRecentId(list){
    var sorted = list.slice().sort(function(a,b){ return (b.date||"").localeCompare(a.date||""); });
    return sorted.length ? sorted[0].id : null;
  }

  function showToast(message){
    var el = document.getElementById("toast");
    if(!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function(){ el.classList.remove("show"); }, 2600);
  }

  var SYNC_TEXT = {
    cloud:   ["☁️ Sincronizado", "Tus entrenos se guardan en la nube y se ven igual en cualquier dispositivo"],
    syncing: ["☁️ Sincronizando…", ""],
    pending: ["⏳ Cambios pendientes de subir", "Se subirán solos cuando haya conexión"],
    offline: ["📴 Sin conexión", "Tus datos están en este dispositivo; se sincronizarán al volver la conexión"],
    auth:    ["⚠️ Código de club no válido", "Pulsa «Cambiar de club» e introduce el código de nuevo"],
    local:   ["💾 Guardado solo en este navegador", "Este despliegue no tiene sincronización en la nube configurada"]
  };
  function setSyncStatus(kind){
    var el = document.getElementById("syncStatus");
    if(!el) return;
    var t = SYNC_TEXT[kind] || SYNC_TEXT.local;
    el.textContent = t[0];
    el.title = t[1];
  }

  // ---------- aviso de entrenos nuevos ----------
  // Compara los id de data/workouts.json con los que este nadador ya ha visto en este
  // dispositivo. La primera vez (sin lista) se toman como vistos los que ya existen, para
  // no avisar de todo el historial; el aviso salta con los que se publiquen después.
  function seenKey(){ return "cst_seen_v1_" + scopeKey(); }
  function readSeen(){ var a = readJson(seenKey(), null); return Array.isArray(a) ? a : null; }
  function markSeen(ids){
    var seen = readSeen();
    if(seen === null) return;                       // aún sin línea base: se creará en updateNewBanner
    var set = {}; seen.forEach(function(i){ set[i] = true; });
    var added = false;
    ids.forEach(function(i){ if(!set[i]){ set[i] = true; added = true; } });
    if(!added) return;
    writeJson(seenKey(), Object.keys(set));
    updateNewBanner();
  }
  function unseenWorkouts(){
    var seen = readSeen() || [];
    var set = {}; seen.forEach(function(i){ set[i] = true; });
    return SEEDS.filter(function(w){ return !set[w.id]; })
      .sort(function(a, b){ return (a.date || "").localeCompare(b.date || ""); });
  }
  function updateNewBanner(){
    var el = $("newBanner");
    if(!el) return;
    el.style.display = "none";
    if(!SEEDS.length || !currentUser) return;       // sin entrenos del club cargados: no se toca nada
    if(readSeen() === null){ writeJson(seenKey(), SEEDS.map(function(w){ return w.id; })); return; }
    var list = unseenWorkouts();
    if(!list.length) return;
    var names = list.slice(0, 3).map(function(w){ return escapeHtml(w.title) + ' <span class="nb-date">(' + formatDate(w.date) + ')</span>'; }).join(", ");
    if(list.length > 3) names += " y " + (list.length - 3) + " más";
    el.innerHTML =
      '<div class="nb-text"><strong>🆕 ' + (list.length === 1 ? "1 entreno nuevo" : list.length + " entrenos nuevos") + '</strong>' +
      '<span class="nb-list">' + names + '</span></div>' +
      '<div class="nb-actions">' +
        '<button type="button" class="nb-btn nb-primary" onclick="window.csApp.viewNewWorkout()">Ver</button>' +
        '<button type="button" class="nb-btn" onclick="window.csApp.dismissNewBanner()">Descartar</button>' +
      '</div>';
    el.style.display = "";
  }
  function viewNewWorkout(){
    var list = unseenWorkouts();
    if(!list.length) return;
    sidebarView = "workouts";
    selectWorkout(list[0].id);
  }
  function dismissNewBanner(){
    markSeen(unseenWorkouts().map(function(w){ return w.id; }));
  }

  async function initStore(){
    renderAll();
    await seedsReady;
    outbox = readJson(outboxKey(), {});
    mode = (window.Sync && Sync.enabled() && clubCode) ? "cloud" : "local";
    loadLocal();
    loading = false;
    renderAll();
    updateNewBanner();
    if(mode === "cloud"){
      setSyncStatus(Object.keys(outbox).length ? "pending" : "syncing");
      startSyncLoops();
      sync();
    } else {
      setSyncStatus("local");
    }
  }

  // Sube lo pendiente y baja lo que haya cambiado en otros dispositivos.
  async function sync(){
    if(mode !== "cloud") return;
    if(busy){ resync = true; return; }
    busy = true;
    setSyncStatus("syncing");
    try{
      var ids = Object.keys(outbox);
      for(var i = 0; i < ids.length; i++){
        var item = outbox[ids[i]];
        await Sync.push(clubCode, currentUser, currentPin, ids[i], item.data, item.data === null, item.ts);
        if(outbox[ids[i]] === item){ delete outbox[ids[i]]; saveOutbox(); }
      }
      applyRemote(await Sync.pull(clubCode, currentUser, currentPin));
      setSyncStatus(Object.keys(outbox).length ? "pending" : "cloud");
      await pullComments();
    }catch(e){
      console.error("sync failed", e);
      resync = false;
      if(e && e.code === "auth") setSyncStatus("auth");
      else if(e && (e.code === "pin" || e.code === "locked")) pinRejected(e);
      else setSyncStatus(Object.keys(outbox).length ? "pending" : "offline");
    }finally{
      busy = false;
    }
    if(resync){ resync = false; sync(); }
  }

  function applyRemote(rows){
    var changed = false;
    (rows || []).forEach(function(r){
      var id = r.workout_id;
      var remoteTs = Date.parse(r.updated_at) || 0;
      var pend = outbox[id];
      if(pend && pend.ts >= remoteTs) return;                       // lo mío es más nuevo y aún no ha subido
      var idx = workouts.findIndex(function(w){ return w.id === id; });
      var localTs = idx >= 0 ? (workouts[idx]._u || 0) : 0;
      if(remoteTs <= localTs) return;
      if(r.deleted){
        if(SEEDS.some(function(s){ return s.id === id; })) return;   // los entrenos del club no se pierden
        if(idx >= 0){ workouts.splice(idx, 1); changed = true; }
      } else if(r.data && Array.isArray(r.data.blocks)){
        var w = Object.assign({}, r.data, { id: id, _u: remoteTs });
        if(idx >= 0) workouts[idx] = w; else workouts.push(w);
        changed = true;
      }
    });
    if(migrateSeeds()) changed = true;
    if(changed){
      if(activeId && !workouts.some(function(x){ return x.id === activeId; })) activeId = null;
      saveLocal();
      renderAll();
    }
  }

  var loopsStarted = false;
  function startSyncLoops(){
    if(loopsStarted) return;
    loopsStarted = true;
    window.addEventListener("online", function(){ sync(); });
    document.addEventListener("visibilitychange", function(){ if(!document.hidden) sync(); });
    setInterval(function(){ if(!document.hidden) sync(); }, 60000);
  }

  function queuePush(id, data, ts){
    outbox[id] = { ts: ts, data: data };
    saveOutbox();
    if(mode !== "cloud") return;
    setSyncStatus("pending");
    clearTimeout(flushTimer);
    flushTimer = setTimeout(sync, 800);
  }

  // Guarda un entreno: copia local inmediata y cola de subida a la nube.
  function persist(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    var ts = Date.now();
    w._u = ts;
    saveLocal();
    var data = JSON.parse(JSON.stringify(w));
    delete data.id; delete data._u;
    queuePush(workoutId, data, ts);
  }

  var Store = {
    addWorkout(data){
      var w = Object.assign({ id: "w-"+Date.now()+"-"+Math.random().toString(36).slice(2,7) }, data);
      workouts.push(w);
      activeId = w.id;
      renderAll();
      persist(w.id);
      return w;
    },
    updateWorkout(id, data){
      var idx = workouts.findIndex(function(x){ return x.id === id; });
      if(idx === -1) return;
      var existing = workouts[idx];
      workouts[idx] = Object.assign({}, existing, data, { id: id, progress: existing.progress || {} });
      renderAll();
      persist(id);
    },
    toggleItem(w, key, checked){
      w.progress = w.progress || {};
      w.progress[key] = checked;
      renderAll();
      persist(w.id);
    },
    setHeartRate(w, key, value){
      w.heartRate = w.heartRate || {};
      var n = parseInt(value, 10);
      if(value === "" || isNaN(n)){ delete w.heartRate[key]; }
      else { w.heartRate[key] = Math.max(0, Math.min(240, n)); }
      renderAll();
      persist(w.id);
    },
    resetProgress(w){
      w.progress = {};
      w.heartRate = {};
      renderAll();
      persist(w.id);
    },
    completeAll(w){
      var progress = {};
      w.blocks.forEach(function(b, bi){
        b.items.forEach(function(it, ii){
          if(it.type === "recovery") return;
          progress[bi+"-"+ii] = true;
        });
      });
      w.progress = progress;
      renderAll();
      persist(w.id);
    },
    deleteWorkout(w){
      workouts = workouts.filter(function(x){ return x.id !== w.id; });
      activeId = workouts.length ? workouts[0].id : null;
      renderAll();
      saveLocal();
      queuePush(w.id, null, Date.now());
    }
  };

  // ---------- rendering ----------
  function flatItemKeys(w){
    var keys = [];
    w.blocks.forEach(function(b, bi){
      b.items.forEach(function(it, ii){
        if(it.type !== "recovery") keys.push(bi+"-"+ii);
      });
    });
    return keys;
  }
  function progressPct(w){
    var keys = flatItemKeys(w);
    if(keys.length === 0) return 0;
    var done = 0;
    keys.forEach(function(k){ if(w.progress && w.progress[k]) done++; });
    return Math.round((done/keys.length)*100);
  }

  var showPastWorkouts = false;

  function buildWorkoutCard(w){
    var card = document.createElement("button");
    card.type = "button";
    card.className = "workout-card" + (w.id === activeId ? " active" : "");
    card.setAttribute("onclick", "window.csApp.selectWorkout(this.dataset.id)");
    card.setAttribute("data-id", w.id);
    var pct = progressPct(w);
    var isTravesia = w.type === "travesia";
    var poolLine = isTravesia ? ('🏆 '+escapeHtml(w.pool)) : ('Piscina '+w.pool+'m');
    card.innerHTML =
      '<p class="wc-title">'+escapeHtml(w.title)+'</p>'+
      '<div class="wc-meta"><span>'+w.total+'m</span><span>·</span><span>'+poolLine+'</span><span>·</span><span>'+formatDate(w.date)+'</span>'+
        (commentCounts[w.id] ? '<span class="wc-comments" title="Comentarios">💬 '+commentCounts[w.id]+'</span>' : '')+'</div>'+
      '<div class="wc-bar"><span style="width:'+pct+'%"></span></div>';
    return card;
  }

  function togglePastWorkouts(){
    showPastWorkouts = !showPastWorkouts;
    renderList();
  }

  function renderList(){
    var tabWorkouts = document.getElementById("tabWorkouts");
    var tabMetrics = document.getElementById("tabMetrics");
    if(tabWorkouts) tabWorkouts.className = "tab-btn" + (sidebarView === "workouts" ? " active" : "");
    if(tabMetrics) tabMetrics.className = "tab-btn" + (sidebarView === "metrics" ? " active" : "");
    var tabTecnica = document.getElementById("tabTecnica");
    if(tabTecnica) tabTecnica.className = "tab-btn" + (sidebarView === "tecnica" ? " active" : "");
    var tabVideos = document.getElementById("tabVideos");
    if(tabVideos) tabVideos.className = "tab-btn" + (sidebarView === "videos" ? " active" : "");

    var btnAdd = document.getElementById("btnAdd");
    if(btnAdd) btnAdd.style.display = (sidebarView === "workouts") ? "" : "none";

    var list = document.getElementById("workoutList");
    if(sidebarView !== "workouts"){
      list.innerHTML = "";
      return;
    }

    list.innerHTML = "";
    if(workouts.length === 0){
      var p = document.createElement("p");
      p.style.fontSize = "13px"; p.style.color = "var(--ink-soft)";
      p.textContent = loading ? "Cargando tus entrenos…" : "Aún no tienes entrenos guardados.";
      list.appendChild(p);
      return;
    }

    var weekStart = toISO(startOfWeek(new Date()));
    var weekEndDate = startOfWeek(new Date()); weekEndDate.setDate(weekEndDate.getDate()+6);
    var weekEnd = toISO(weekEndDate);

    var sorted = workouts.slice().sort(function(a,b){ return (a.date||"").localeCompare(b.date||""); });
    var thisWeek = sorted.filter(function(w){ return w.date >= weekStart && w.date <= weekEnd; });
    var future = sorted.filter(function(w){ return w.date > weekEnd; });
    var past = sorted.filter(function(w){ return w.date < weekStart; });

    if(thisWeek.length === 0 && future.length === 0){
      var p2 = document.createElement("p");
      p2.style.fontSize = "13px"; p2.style.color = "var(--ink-soft)";
      p2.textContent = "No tienes entrenos esta semana.";
      list.appendChild(p2);
    } else {
      thisWeek.forEach(function(w){ list.appendChild(buildWorkoutCard(w)); });
    }

    if(future.length){
      var futLabel = document.createElement("p");
      futLabel.className = "list-subhead";
      futLabel.textContent = "Próximos";
      list.appendChild(futLabel);
      future.forEach(function(w){ list.appendChild(buildWorkoutCard(w)); });
    }

    if(past.length){
      var toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "past-toggle";
      toggle.textContent = (showPastWorkouts ? "▾ " : "▸ ") + "Entrenos pasados (" + past.length + ")";
      toggle.setAttribute("onclick", "window.csApp.togglePastWorkouts()");
      list.appendChild(toggle);
      if(showPastWorkouts){
        past.slice().reverse().forEach(function(w){ list.appendChild(buildWorkoutCard(w)); });
      }
    }
  }

  function switchTab(view){
    sidebarView = view;
    renderList();
    renderMain();
  }

  function formatDate(d){
    if(!d) return "";
    var parts = d.split("-");
    if(parts.length !== 3) return d;
    return parts[2]+"/"+parts[1]+"/"+parts[0];
  }
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c];
    });
  }

  // Estimación aproximada: ~0,2 kcal por metro nadado a ritmo moderado en crol
  // (referencia habitual: ~500-600 kcal/hora a un ritmo de ~2500-3000m/hora).
  var KCAL_PER_METER = 0.2;
  var metricsPeriod = "week"; // "week" | "month" | "year"
  var MONTHS_SHORT_ES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

  function completedDistanceForWorkout(w){
    var d = 0;
    w.blocks.forEach(function(b, bi){
      b.items.forEach(function(it, ii){
        if(it.type === "recovery") return;
        var key = bi+"-"+ii;
        if(w.progress && w.progress[key]) d += itemDistance(it.text);
      });
    });
    return d;
  }

  // Límites y etiqueta de un periodo (semana/mes/año), desplazado `offset`
  // periodos respecto al actual (0 = el actual, -1 = el anterior...).
  function periodBounds(period, offset){
    var now = new Date();
    if(period === "week"){
      var start = startOfWeek(now);
      start.setDate(start.getDate() + offset*7);
      var end = new Date(start); end.setDate(end.getDate()+6);
      return { start: toISO(start), end: toISO(end), label: start.getDate()+" "+MONTHS_SHORT_ES[start.getMonth()] };
    } else if(period === "month"){
      var s = new Date(now.getFullYear(), now.getMonth()+offset, 1);
      var e = new Date(now.getFullYear(), now.getMonth()+offset+1, 0);
      return { start: toISO(s), end: toISO(e), label: MONTHS_SHORT_ES[s.getMonth()]+" "+s.getFullYear() };
    } else {
      var y = now.getFullYear()+offset;
      return { start: y+"-01-01", end: y+"-12-31", label: String(y) };
    }
  }

  function statsForRange(start, end){
    var inRange = workouts.filter(function(w){ return w.date >= start && w.date <= end; });
    var completed = inRange.filter(function(w){ return progressPct(w) === 100; }).length;
    var distance = 0;
    var hrValues = [];
    inRange.forEach(function(w){
      distance += completedDistanceForWorkout(w);
      if(w.heartRate){
        Object.keys(w.heartRate).forEach(function(k){ hrValues.push(w.heartRate[k]); });
      }
    });
    var avgHr = hrValues.length ? Math.round(hrValues.reduce(function(a,b){return a+b;},0) / hrValues.length) : null;
    return { total: inRange.length, completed: completed, distance: distance, avgHr: avgHr, hrCount: hrValues.length };
  }

  function setMetricsPeriod(period){
    metricsPeriod = period;
    renderMain();
  }

  function buildBarChart(points, opts){
    opts = opts || {};
    var showValues = opts.showValues !== false;
    var labelEvery = opts.labelEvery || 1;
    var maxVal = Math.max.apply(null, points.map(function(p){ return p.distance; }).concat([1]));
    var w = 320, h = 180, padBottom = 32, padTop = 14;
    var barGap = points.length > 15 ? 2 : 10;
    var barW = (w - barGap*(points.length-1)) / points.length;
    var svg = '<svg viewBox="0 0 '+w+' '+h+'" width="100%" style="max-width:340px" xmlns="http://www.w3.org/2000/svg">';
    points.forEach(function(p, i){
      var barH = Math.round(((h-padTop-padBottom) * p.distance) / maxVal);
      var x = i * (barW + barGap);
      var y = h - padBottom - barH;
      var isCurrent = p.isCurrent !== undefined ? p.isCurrent : (i === points.length-1);
      svg += '<rect x="'+x+'" y="'+y+'" width="'+barW+'" height="'+Math.max(barH,1)+'" rx="'+(barW>6?3:1)+'" fill="'+(isCurrent ? 'var(--teal)' : 'var(--line)')+'"><title>'+escapeHtml(p.label)+': '+p.distance+'m</title></rect>';
      if(isCurrent || (i % labelEvery === 0)){
        svg += '<text x="'+(x+barW/2)+'" y="'+(h-10)+'" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-soft)" font-family="Inter, sans-serif">'+escapeHtml(p.label)+'</text>';
      }
      if(showValues && p.distance > 0){
        svg += '<text x="'+(x+barW/2)+'" y="'+(y-5)+'" text-anchor="middle" font-size="11" fill="var(--ink)" font-family="Inter, sans-serif">'+p.distance+'</text>';
      }
    });
    svg += '</svg>';
    return svg;
  }

  function renderEvolutionChart(period){
    var now = new Date();
    var todayIso = toISO(now);
    var points = [];

    if(period === "week"){
      // esta semana, de lunes a viernes, día a día
      var monday = startOfWeek(now);
      for(var d = 0; d < 5; d++){
        var day = new Date(monday); day.setDate(day.getDate()+d);
        var iso = toISO(day);
        var dayWorkouts = workouts.filter(function(w){ return w.date === iso; });
        var dist = 0;
        dayWorkouts.forEach(function(w){ dist += completedDistanceForWorkout(w); });
        points.push({ label: DAY_LABELS[d], distance: dist, isCurrent: iso === todayIso });
      }
      return buildBarChart(points, { showValues: true, labelEvery: 1 });

    } else if(period === "month"){
      // el mes en curso, día a día (1 al último día del mes)
      var year = now.getFullYear(), month = now.getMonth();
      var daysInMonth = new Date(year, month+1, 0).getDate();
      for(var d = 1; d <= daysInMonth; d++){
        var iso = toISO(new Date(year, month, d));
        var dayWorkouts = workouts.filter(function(w){ return w.date === iso; });
        var dist = 0;
        dayWorkouts.forEach(function(w){ dist += completedDistanceForWorkout(w); });
        points.push({ label: String(d), distance: dist, isCurrent: iso === todayIso });
      }
      return buildBarChart(points, { showValues: false, labelEvery: 5 });

    } else {
      // el año en curso, mes a mes (enero a diciembre)
      var y = now.getFullYear();
      for(var m = 0; m < 12; m++){
        var s2 = toISO(new Date(y, m, 1));
        var e2 = toISO(new Date(y, m+1, 0));
        var stats = statsForRange(s2, e2);
        points.push({ label: MONTHS_SHORT_ES[m], distance: stats.distance, isCurrent: m === now.getMonth() });
      }
      return buildBarChart(points, { showValues: false, labelEvery: 1 });
    }
  }

  function renderMetrics(main){
    document.getElementById("heroLabel").textContent = "Mis métricas";

    var b = periodBounds(metricsPeriod, 0);
    var s = statsForRange(b.start, b.end);
    var kcal = Math.round(s.distance * KCAL_PER_METER);
    var periodWord = metricsPeriod === "week" ? "esta semana" : (metricsPeriod === "month" ? "este mes" : "este año");

    document.getElementById("heroDistance").innerHTML = s.distance + " <sup>m</sup>";
    document.getElementById("heroSub").textContent = s.completed + " de " + s.total + " entrenos completados " + periodWord;

    var html = '';
    html += '<div class="workout-header"><div><h2>Mis métricas</h2><p class="meta">Resumen de lo nadado '+periodWord+'</p></div></div>';

    html += '<div class="metrics-period-tabs">';
    [["week","Semana"],["month","Mes"],["year","Año"]].forEach(function(p){
      html += '<button class="period-btn'+(metricsPeriod===p[0]?' active':'')+'" onclick="window.csApp.setMetricsPeriod(\''+p[0]+'\')">'+p[1]+'</button>';
    });
    html += '</div>';

    html += '<div class="metrics-layout">';
    html += '  <div class="metrics-chart-card">';
    html += '    <p class="metric-label">Evolución · distancia nadada</p>';
    html += renderEvolutionChart(metricsPeriod);
    html += '  </div>';
    html += '  <div class="metrics-grid">';
    html += '    <div class="metric-card"><p class="metric-label">Entrenos completados</p><p class="metric-value">'+s.completed+'<sup>/ '+s.total+'</sup></p></div>';
    html += '    <div class="metric-card"><p class="metric-label">Distancia nadada</p><p class="metric-value">'+s.distance.toLocaleString('es-ES')+'<sup>m</sup></p></div>';
    html += '    <div class="metric-card"><p class="metric-label">Kilocalorías aproximadas</p><p class="metric-value">'+kcal.toLocaleString('es-ES')+'<sup>kcal</sup></p></div>';
    if(s.avgHr !== null){
      html += '    <div class="metric-card"><p class="metric-label">FC media en series de alta intensidad</p><p class="metric-value">'+s.avgHr+'<sup>ppm</sup></p></div>';
    }
    html += '  </div>';
    html += '</div>';
    html += '<p class="metric-note">La distancia y las kilocalorías solo cuentan las series que has marcado como completadas (no la vuelta a la calma ni las recuperaciones). Las kilocalorías son una estimación aproximada (~0,2 kcal/m a ritmo moderado), no una medición real.</p>';
    main.innerHTML = html;
  }

  function renderMain(){
    var main = document.getElementById("mainPanel");

    if(sidebarView === "metrics"){
      renderMetrics(main);
      return;
    }
    if(sidebarView === "tecnica"){
      renderTechnique(main);
      return;
    }
    if(sidebarView === "videos"){
      renderVideos(main);
      return;
    }

    var w = workouts.find(function(x){ return x.id === activeId; });
    document.getElementById("heroLabel").textContent = "Entreno seleccionado";
    if(!w){
      main.innerHTML =
        '<div class="empty"><h3>Ningún entreno seleccionado</h3>'+
        '<p>Elige uno de la lista o crea uno nuevo pegando el plan que te doy en el chat.</p></div>';
      document.getElementById("heroDistance").innerHTML = "— <sup>m</sup>";
      document.getElementById("heroSub").textContent = "Elige o crea un entreno para empezar";
      return;
    }

    var pct = progressPct(w);
    document.getElementById("heroDistance").innerHTML = w.total + " <sup>m</sup>";
    document.getElementById("heroSub").textContent = w.title + " · " + pct + "% completado";

    var html = '';
    var isTravesiaW = w.type === "travesia";
    var poolMetaLine = isTravesiaW ? ('🏆 Travesía · '+escapeHtml(w.pool)) : ('Piscina '+w.pool+'m');
    html += '<div class="print-header"><strong>' + escapeHtml(appName()) + '</strong>' + (CFG.venue ? ' · ' + escapeHtml(CFG.venue) : '') + '</div>';
    html += '<div class="workout-header">';
    html += '  <div><h2>'+escapeHtml(w.title)+'</h2><p class="meta">'+poolMetaLine+' · '+formatDate(w.date)+' · '+w.total+'m totales</p><p class="meta material-line">🧰 Material: '+escapeHtml(materialText(w))+'</p></div>';
    html += '</div>';

    // acciones: lo principal destacado, lo secundario agrupado y lo destructivo apartado
    html += '<div class="workout-actions no-print">';
    html += '  <button class="act act-primary" onclick="window.csApp.completeWorkout(\''+w.id+'\')">✓ Completar entreno</button>';
    html += '  <div class="act-group">';
    html += '    <button class="act" onclick="window.csApp.exportPdf(\''+w.id+'\')">⬇ Descargar PDF</button>';
    html += '    <button class="act" onclick="window.csApp.openEditModal(\''+w.id+'\')">✎ Editar</button>';
    html += '  </div>';
    html += '  <div class="act-group act-end">';
    if(pendingDeleteId === w.id){
      html += '    <button class="act danger-confirm" onclick="window.csApp.deleteWorkout(\''+w.id+'\')">¿Seguro? Sí, eliminar</button>';
      html += '    <button class="act act-quiet" onclick="window.csApp.cancelDelete()">Cancelar</button>';
    } else {
      html += '    <button class="act act-quiet" onclick="window.csApp.resetProgress(\''+w.id+'\')">↺ Reiniciar progreso</button>';
      html += '    <button class="act act-quiet act-danger" onclick="window.csApp.deleteWorkout(\''+w.id+'\')">🗑 Eliminar</button>';
    }
    html += '  </div>';
    html += '</div>';

    html += '<div class="progress-wrap no-print"><div class="progress-track"><span style="width:'+pct+'%"></span></div>';
    html += '<p class="progress-label">'+pct+'% de las series completadas</p></div>';

    w.blocks.forEach(function(b, bi){
      html += '<div class="block"><div class="block-head"><span class="lane-dot"></span>'+escapeHtml(b.header)+'</div><div class="block-items">';
      b.items.forEach(function(it, ii){
        var key = bi+"-"+ii;
        if(it.type === "recovery"){
          html += '<div class="item-row recovery">'+escapeHtml(it.text)+'</div>';
        } else {
          var checked = w.progress && w.progress[key] ? "checked" : "";
          var doneClass = w.progress && w.progress[key] ? " done" : "";
          html += '<div class="item-row'+doneClass+'">';
          html += '<label class="item-row-label">';
          html += '<input type="checkbox" onchange="window.csApp.toggleCheckbox(\''+w.id+'\',\''+key+'\',this.checked)" '+checked+'>';
          html += '<span>'+escapeHtml(it.text)+'</span>';
          html += '</label>';
          if(isHighIntensity(it.text)){
            var hr = (w.heartRate && w.heartRate[key]) || "";
            html += '<span class="hr-field no-print">❤️';
            html += '<input type="number" class="hr-input" min="0" max="240" placeholder="FC" value="'+hr+'" ';
            html += 'onchange="window.csApp.setHeartRate(\''+w.id+'\',\''+key+'\',this.value)">';
            html += '<span class="hr-unit">ppm</span></span>';
          }
          html += '</div>';
        }
      });
      var expl = explanationsForBlock(b);
      if(expl.length){
        html += '<div class="block-explain"><p class="explain-title">Explicación de los términos</p>';
        expl.forEach(function(g){
          html += '<p class="explain-item"><strong>'+escapeHtml(g.term)+':</strong> '+escapeHtml(g.def)+(TECH_ANIM[g.term] ? ' <button class="explain-play no-print" type="button" onclick="window.csApp.openTechnique(\''+g.term+'\')">▶ Ver animación</button>' : '')+'</p>';
        });
        html += '</div>';
      }
      html += '</div></div>';
    });

    if(mode === "cloud") html += '<section class="comments no-print" id="commentsSection"></section>';

    var hadFocus = !!(document.activeElement && document.activeElement.id === "commentInput");
    main.innerHTML = html;
    mountComments(w, hadFocus);
  }

  // ---------- comentarios del entreno (hilo compartido por todo el club) ----------
  // Se bajan con el mismo ciclo de sincronización de 60 s (pull_comments desde la última
  // fecha), sin consultas propias. El contador de cada tarjeta sale de lo ya bajado.
  var commentsAll = {};          // id -> comentario
  var commentsSince = null;      // fecha del último cambio recibido
  var commentsReady = false;     // ya se ha bajado el hilo al menos una vez
  var commentsUnavailable = false; // el servidor aún no tiene la función (base de datos sin actualizar)
  var commentsAdmin = false;
  var commentDraft = {};         // workoutId -> texto a medio escribir
  var commentCounts = {};        // workoutId -> nº de comentarios
  var COMMENT_MAX = 400;

  function commentDate(iso){
    var d = new Date(iso);
    if(isNaN(d)) return "";
    var hm = d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    if(d.toDateString() === new Date().toDateString()) return "hoy " + hm;
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" }) + " " + hm;
  }
  function commentsOf(id){
    return Object.keys(commentsAll).map(function(k){ return commentsAll[k]; })
      .filter(function(c){ return c.workout_id === id; })
      .sort(function(a, b){ return (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id); });
  }
  function recountComments(){
    var counts = {};
    Object.keys(commentsAll).forEach(function(k){ var w = commentsAll[k].workout_id; counts[w] = (counts[w] || 0) + 1; });
    var changed = JSON.stringify(counts) !== JSON.stringify(commentCounts);
    commentCounts = counts;
    return changed;
  }
  var COMMENT_ERRORS = {
    rate_limited: "Has enviado muchos comentarios seguidos. Espera unos minutos.",
    workout_comment_limit: "Has llegado al máximo de comentarios en este entreno.",
    comment_too_long: "El comentario es demasiado largo (máximo " + COMMENT_MAX + " caracteres).",
    comment_empty: "Escribe algo antes de enviar."
  };
  function commentFail(e){
    if(e && (e.code === "pin" || e.code === "locked")){ pinRejected(e); return null; }
    if(e && e.code === "auth"){ setSyncStatus("auth"); return "Código de club no válido."; }
    var m = e && /(rate_limited|workout_comment_limit|comment_too_long|comment_empty)/.exec(e.message || "");
    if(m) return COMMENT_ERRORS[m[1]];
    if(e && e.code === "http") return "Los comentarios no están disponibles ahora mismo.";
    return "No se pudo conectar. Inténtalo de nuevo.";
  }

  // Baja los comentarios nuevos o cambiados. Lo llama sync() en cada ciclo.
  async function pullComments(){
    try{
      var r = await Sync.pullComments(clubCode, currentUser, currentPin, commentsSince);
      commentsUnavailable = false; commentsReady = true; commentsAdmin = r.admin;
      var maxTs = null;
      r.rows.forEach(function(c){
        if(c.deleted) delete commentsAll[c.id]; else commentsAll[c.id] = c;
        if(!maxTs || c.updated_at > maxTs) maxTs = c.updated_at;
      });
      // 5 s de margen por si una escritura tardó en confirmarse (repetir un cambio no hace daño)
      if(maxTs) commentsSince = new Date(Date.parse(maxTs) - 5000).toISOString();
      if(recountComments()) renderList();
      renderCommentList(activeId);
    }catch(e){
      if(e && (e.code === "pin" || e.code === "locked")){ pinRejected(e); return; }
      if(e && e.code === "http"){ commentsUnavailable = true; renderCommentList(activeId); }
    }
  }

  function mountComments(w, refocus){
    var el = $("commentsSection");
    if(!el) return;
    var id = w.id;
    el.innerHTML =
      '<h3 class="comments-title">💬 Comentarios</h3>'+
      '<div class="comment-list" id="commentList" aria-live="polite"></div>'+
      '<p class="comment-msg" id="commentMsg" role="alert"></p>'+
      '<div class="comment-form">'+
        '<textarea id="commentInput" class="comment-input" rows="2" maxlength="'+COMMENT_MAX+'" placeholder="Cuenta cómo te fue en este entreno…"></textarea>'+
        '<button class="btn btn-primary" id="commentSend" type="button">Enviar</button>'+
      '</div>';
    var input = $("commentInput");
    input.value = commentDraft[id] || "";
    input.addEventListener("input", function(){ commentDraft[id] = input.value; });
    input.addEventListener("keydown", function(e){
      if(e.key === "Enter" && (e.metaKey || e.ctrlKey)){ e.preventDefault(); postComment(id); }
    });
    $("commentSend").addEventListener("click", function(){ postComment(id); });
    if(refocus){ input.focus(); try{ input.setSelectionRange(input.value.length, input.value.length); }catch(_){} }
    renderCommentList(id, true);
  }

  function renderCommentList(id, scrollEnd){
    var list = $("commentList");
    if(!list || !id || activeId !== id) return;
    var nearEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    var rows = commentsOf(id);
    if(!rows.length){
      list.innerHTML = '<p class="comment-empty">' + escapeHtml(
        commentsUnavailable ? "Los comentarios no están disponibles ahora mismo." :
        !commentsReady ? "Cargando comentarios…" : "Aún no hay comentarios. ¡Sé el primero!") + '</p>';
      return;
    }
    list.innerHTML = rows.map(function(r){
      var mine = r.member === currentUser;
      return '<div class="comment' + (mine ? ' mine' : '') + '">'+
        '<div class="comment-meta"><strong>' + escapeHtml(r.member) + '</strong> · ' + escapeHtml(commentDate(r.created_at)) +
        ((mine || commentsAdmin) ? ' <button class="comment-del" type="button" title="Borrar comentario" onclick="window.csApp.deleteComment(' + Number(r.id) + ')">Borrar</button>' : '') +
        '</div><div class="comment-body">' + escapeHtml(r.body) + '</div></div>';
    }).join("");
    if(scrollEnd || nearEnd) list.scrollTop = list.scrollHeight;
  }

  async function postComment(id){
    var input = $("commentInput"), btn = $("commentSend"), msg = $("commentMsg");
    if(!input || !btn) return;
    var body = input.value.trim();
    if(!body){ msg.textContent = COMMENT_ERRORS.comment_empty; return; }
    btn.disabled = true; msg.textContent = "";
    try{
      var row = await Sync.postComment(clubCode, currentUser, currentPin, id, body);
      commentsAll[row.id] = row;
      commentDraft[id] = "";
      if($("commentInput")) $("commentInput").value = "";
      if(recountComments()) renderList();
      renderCommentList(id, true);
    }catch(e){
      var m = commentFail(e);
      if(m !== null && $("commentMsg")) $("commentMsg").textContent = m;
    }finally{
      if($("commentSend")) $("commentSend").disabled = false;
    }
  }

  async function deleteComment(cid){
    var id = activeId;
    if(!id || !window.confirm("¿Borrar este comentario?")) return;
    try{
      await Sync.deleteComment(clubCode, currentUser, currentPin, cid);
      delete commentsAll[cid];
      if(recountComments()) renderList();
      renderCommentList(id);
    }catch(e){
      var m = commentFail(e);
      if(m !== null && $("commentMsg")) $("commentMsg").textContent = m;
    }
  }

  function renderAll(){
    renderCalendar();
    renderWeekStats();
    renderList();
    renderMain();
    updateDebug();
  }

  var appStartTime = Date.now();
  function updateDebug(extra){
    var el = document.getElementById("debugPanel");
    if(!el) return;
    var elapsed = ((Date.now() - appStartTime)/1000).toFixed(1);
    el.textContent =
      "modo: "+mode+(loading ? " (cargando, "+elapsed+"s)" : "")+"\n"+
      "entrenos cargados: "+workouts.length+"\n"+
      "seleccionado: "+(activeId || "ninguno")+
      (extra ? ("\n"+extra) : "");
  }

  document.addEventListener("click", function(e){
    var t = e.target;
    while(t && t !== document && t.tagName !== "BUTTON") t = t.parentElement;
    if(t && t.tagName === "BUTTON"){
      updateDebug("último clic: ."+ (t.className||"(sin clase)") +
        " id="+(t.dataset ? (t.dataset.id||"") : "") +
        " example="+(t.dataset ? (t.dataset.example||"") : ""));
    }
  }, true);

  function selectWorkout(id){
    activeId = id;
    markSeen([id]);
    renderList();
    renderMain();
    var main = document.getElementById("mainPanel");
    if(main && main.scrollIntoView){
      main.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // ---------- calendario semanal ----------
  var MONTHS_ES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  var DAY_LABELS = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];

  function startOfWeek(d){
    var date = new Date(d);
    var day = date.getDay();
    var diff = (day === 0 ? -6 : 1) - day;
    date.setDate(date.getDate() + diff);
    date.setHours(0,0,0,0);
    return date;
  }
  function toISO(d){
    var y = d.getFullYear(), m = ("0"+(d.getMonth()+1)).slice(-2), day = ("0"+d.getDate()).slice(-2);
    return y+"-"+m+"-"+day;
  }
  var currentWeekStart = startOfWeek(new Date());

  function weekRangeLabel(days){
    var first = days[0], last = days[6];
    if(first.getMonth() === last.getMonth()){
      return first.getDate()+" – "+last.getDate()+" "+MONTHS_ES[first.getMonth()]+" "+first.getFullYear();
    }
    return first.getDate()+" "+MONTHS_ES[first.getMonth()]+" – "+last.getDate()+" "+MONTHS_ES[last.getMonth()]+" "+last.getFullYear();
  }

  // Calcula los metros de una serie a partir de su texto: "8x25m..." -> 200,
  // "200m suave..." -> 200. Si no se puede interpretar, no suma (0).
  function itemDistance(text){
    var m = text.match(/^(\d+)\s*[x×]\s*(\d+)\s*m/i);
    if(m) return parseInt(m[1],10) * parseInt(m[2],10);
    var m2 = text.match(/^(\d+)\s*m\b/i);
    if(m2) return parseInt(m2[1],10);
    var m3 = text.match(/^(\d+(?:[.,]\d+)?)\s*km\b/i);
    if(m3) return Math.round(parseFloat(m3[1].replace(",", ".")) * 1000);
    return 0;
  }

  function renderWeekStats(){
    var wrap = document.getElementById("weekStats");
    if(!wrap) return;
    var days = [];
    for(var i=0;i<7;i++){ var d = new Date(currentWeekStart); d.setDate(d.getDate()+i); days.push(toISO(d)); }
    var weekWorkouts = workouts.filter(function(w){ return days.indexOf(w.date) !== -1; });

    if(weekWorkouts.length === 0){
      wrap.innerHTML = '';
      return;
    }

    var completedCount = 0;
    var totalDistance = 0;
    var completedDistance = 0;

    weekWorkouts.forEach(function(w){
      totalDistance += w.total;
      if(progressPct(w) === 100) completedCount++;
      w.blocks.forEach(function(b, bi){
        b.items.forEach(function(it, ii){
          if(it.type === "recovery") return;
          var key = bi+"-"+ii;
          if(w.progress && w.progress[key]){
            completedDistance += itemDistance(it.text);
          }
        });
      });
    });

    var pct = totalDistance > 0 ? Math.min(100, Math.round((completedDistance/totalDistance)*100)) : 0;

    var html = '<div class="week-stats-row">';
    html += '<span class="week-stats-workouts">'+completedCount+'/'+weekWorkouts.length+' entrenos completados</span>';
    html += '<span class="week-stats-distance">'+completedDistance+' / '+totalDistance+' m</span>';
    html += '</div>';
    html += '<div class="week-progress-track"><span style="width:'+pct+'%"></span></div>';
    wrap.innerHTML = html;
  }

  function renderCalendar(){
    var wrap = document.getElementById("weekCalendar");
    if(!wrap) return;
    var days = [];
    for(var i=0;i<7;i++){ var d = new Date(currentWeekStart); d.setDate(d.getDate()+i); days.push(d); }
    var todayIso = toISO(new Date());

    var html = '<div class="cal-header"><button class="cal-nav" onclick="window.csApp.navWeek(-1)" aria-label="Semana anterior">‹</button>';
    html += '<p class="cal-range">'+weekRangeLabel(days)+'</p>';
    html += '<button class="cal-nav" onclick="window.csApp.navWeek(1)" aria-label="Semana siguiente">›</button></div>';
    html += '<div class="cal-grid">';

    days.forEach(function(d, idx){
      var iso = toISO(d);
      var dayWorkouts = workouts.filter(function(w){ return w.date === iso; });
      html += '<div class="cal-day'+(iso === todayIso ? ' today' : '')+'">';
      html += '<p class="cal-daylabel">'+DAY_LABELS[idx]+'</p><p class="cal-daynum">'+d.getDate()+'</p>';

      dayWorkouts.forEach(function(w){
        var pct = progressPct(w);
        var titlePrefix = w.type === "travesia" ? "🏆 " : "";
        html += '<button class="cal-workout" onclick="window.csApp.selectWorkout(this.dataset.id)" data-id="'+w.id+'">';
        html += '<span class="cal-w-title">'+titlePrefix+escapeHtml(w.title)+'</span>';
        html += '<span class="cal-w-meta">'+w.total+'m · '+pct+'%</span></button>';
      });

      if(dayWorkouts.length === 0){
        var isWorkoutDay = (idx === 4 || idx === 6); // viernes o domingo
        if(isWorkoutDay){
          html += '<button class="cal-pending" onclick="window.csApp.openNewWorkout(this.dataset.date)" data-date="'+iso+'">';
          html += '<span class="cal-pending-title">Entreno pendiente</span>';
          html += '<span class="cal-pending-sub">Pídeselo a Claude</span></button>';
        } else {
          html += '<button class="cal-empty" onclick="window.csApp.openNewWorkout(this.dataset.date)" data-date="'+iso+'">+ entreno</button>';
        }
      }
      html += '</div>';
    });
    html += '</div>';
    wrap.innerHTML = html;
  }

  // ---------- modal ----------
  var overlay = document.getElementById("overlay");
  var editingId = null;

  function blocksToText(w){
    var lines = [];
    w.blocks.forEach(function(b){
      lines.push("## " + b.header);
      b.items.forEach(function(it){
        lines.push((it.type === "recovery" ? "→ " : "- ") + it.text);
      });
      lines.push("");
    });
    lines.push("Total: " + w.total + "m");
    return lines.join("\n");
  }

  async function exportPdf(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w){ showToast("No encuentro ese entreno."); return; }

    if(typeof window.jspdf === "undefined"){
      showToast("No se pudo cargar el generador de PDF.");
      return;
    }

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 34;
    var navy = [11, 45, 70];
    var teal = [14, 143, 140];
    var ink = [15, 36, 48];
    var inkSoft = [76, 101, 114];

    // ---------- cabecera (tamaño fijo, no se escala) ----------
    var y = margin;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(navy[0], navy[1], navy[2]);
    doc.text(appName(), margin, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(inkSoft[0], inkSoft[1], inkSoft[2]);
    doc.text("Polideportivo Jose Caballero", pageW - margin, y - 5, { align: "right" });
    y += 20;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(ink[0], ink[1], ink[2]);
    doc.text(w.title, margin, y);

    var poolLabel = (w.type === "travesia" ? "Travesía · " + w.pool : "Piscina " + w.pool + "m");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(inkSoft[0], inkSoft[1], inkSoft[2]);
    doc.text(poolLabel + "  ·  " + formatDate(w.date) + "  ·  " + w.total + "m totales", pageW - margin, y - 4, { align: "right" });
    y += 14;
    doc.text("Material: " + materialText(w), margin, y);
    y += 12;

    var headerBottom = y + 6;
    var contentWidth = pageW - margin*2;
    var colGap = 18;
    var colWidth = (contentWidth - colGap) / 2;
    var availHeight = pageH - margin - headerBottom;

    var expl = [];
    w.blocks.forEach(function(b){
      explanationsForBlock(b).forEach(function(g){
        if(!expl.some(function(e){ return e.term === g.term; })) expl.push(g);
      });
    });

    // ---------- mide la altura de un bloque a una escala dada ----------
    function blockHeight(b, scale){
      var h = 20*scale;
      b.items.forEach(function(it){
        doc.setFontSize(9.5*scale);
        var lines = doc.splitTextToSize((it.type==="recovery"?"\u2192 ":"\u2022 ")+it.text, colWidth-14);
        h += lines.length * (11.5*scale) + 2.5*scale;
      });
      return h + 8*scale;
    }
    function explHeight(scale){
      if(!expl.length) return 0;
      var h = 13*scale;
      expl.forEach(function(g){
        doc.setFontSize(8*scale);
        var labelW = doc.getTextWidth(g.term+": ");
        var lines = doc.splitTextToSize(g.def, contentWidth - labelW - 4);
        h += Math.max(lines.length, 1) * (9.5*scale) + 2*scale;
      });
      return h + 6*scale;
    }
    // reparte los bloques entre dos columnas equilibrando su altura
    function balanceColumns(scale){
      var left = [], right = [], leftH = 0, rightH = 0;
      w.blocks.forEach(function(b){
        var h = blockHeight(b, scale);
        if(leftH <= rightH){ left.push(b); leftH += h; }
        else { right.push(b); rightH += h; }
      });
      return { left: left, right: right, maxH: Math.max(leftH, rightH) };
    }

    // busca la mayor escala (hasta 1.0) que quepa en una sola página
    var scale = 1.0, layout = balanceColumns(1.0), eH = explHeight(1.0);
    while((layout.maxH + eH > availHeight) && scale > 0.55){
      scale -= 0.05;
      layout = balanceColumns(scale);
      eH = explHeight(scale);
    }

    // ---------- dibuja las dos columnas de bloques ----------
    function drawColumn(blocks, x, scale){
      var cy = headerBottom;
      blocks.forEach(function(b){
        doc.setFillColor(navy[0], navy[1], navy[2]);
        doc.rect(x, cy, colWidth, 16*scale, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10*scale);
        doc.setTextColor(255,255,255);
        // número de orden del bloque en el entreno (las columnas se reparten por altura, no por orden)
        doc.text((w.blocks.indexOf(b) + 1) + ". " + b.header, x + 6, cy + 11.5*scale);
        cy += (16*scale) + 4*scale;

        b.items.forEach(function(it){
          var prefix = it.type === "recovery" ? "\u2192 " : "\u2022 ";
          var color = it.type === "recovery" ? teal : ink;
          doc.setFont("helvetica", it.type === "recovery" ? "italic" : "normal");
          doc.setFontSize(9.5*scale);
          doc.setTextColor(color[0], color[1], color[2]);
          var lines = doc.splitTextToSize(prefix + it.text, colWidth - 14);
          doc.text(lines, x + 7, cy + 8*scale);
          cy += lines.length * (11.5*scale) + 2.5*scale;
        });
        cy += 8*scale;
      });
    }

    drawColumn(layout.left, margin, scale);
    drawColumn(layout.right, margin + colWidth + colGap, scale);

    // ---------- explicaciones, a todo el ancho al final ----------
    if(expl.length){
      var ey = headerBottom + layout.maxH + 6*scale;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10*scale);
      doc.setTextColor(navy[0], navy[1], navy[2]);
      doc.text("Explicación de los términos", margin, ey);
      ey += 12*scale;
      expl.forEach(function(g){
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8*scale);
        doc.setTextColor(ink[0], ink[1], ink[2]);
        var label = g.term + ": ";
        var labelW = doc.getTextWidth(label);
        doc.text(label, margin, ey);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(inkSoft[0], inkSoft[1], inkSoft[2]);
        var lines = doc.splitTextToSize(g.def, contentWidth - labelW - 4);
        doc.text(lines, margin + labelW, ey);
        ey += Math.max(lines.length,1) * (9.5*scale) + 2*scale;
      });
    }

    var blob = doc.output("blob");
    var filename = w.title.replace(/[^\p{L}\p{N} ]+/gu, "").trim().replace(/\s+/g, "-") + ".pdf";

    showPdfReady(blob, filename, w);
  }

  // Texto plano del entreno, para copiarlo o compartirlo
  function workoutToPlainText(w){
    var poolLine = w.type === "travesia" ? ("Travesía · " + w.pool) : ("Piscina " + w.pool + "m");
    var lines = [appName(), w.title, poolLine + " · " + formatDate(w.date) + " · " + w.total + "m totales", "Material: " + materialText(w), ""];
    w.blocks.forEach(function(b){
      lines.push(b.header);
      b.items.forEach(function(it){ lines.push((it.type === "recovery" ? "→ " : "- ") + it.text); });
      lines.push("");
    });
    lines.push("Total: " + w.total + "m");
    return lines.join("\n");
  }

  var pendingPdf = null;
  function showPdfReady(blob, filename, w){
    var url = URL.createObjectURL(blob);
    var text = workoutToPlainText(w);
    var canFiles = false, canText = false;
    try{
      if(navigator.canShare && typeof File === "function"){
        canFiles = navigator.canShare({ files: [new File([blob], filename, { type: "application/pdf" })] });
      }
      canText = !!navigator.share && (!navigator.canShare || navigator.canShare({ text: text }));
    }catch(e){ canFiles = false; canText = false; }
    pendingPdf = { blob: blob, filename: filename, url: url, text: text, title: w.title, canFiles: canFiles };

    var html = '<p class="hint" style="margin:0 0 6px;">Copia el entreno o abre el PDF en otra pestaña para guardarlo:</p>';
    html += '<textarea id="pdfTextBox" class="pdf-textbox" readonly></textarea>';
    html += '<div class="pdf-ready-actions">';
    html += '<button class="btn btn-primary" type="button" onclick="window.csApp.copyWorkoutText()">Copiar entreno</button>';
    if(canFiles || canText){
      html += '<button class="btn btn-primary" type="button" onclick="window.csApp.sharePdf()">Compartir / guardar en el móvil</button>';
    }
    html += '<a class="btn btn-ghost" href="'+url+'" target="_blank" rel="noopener">Abrir PDF en pestaña nueva</a></div>';
    document.getElementById("pdfReadyBody").innerHTML = html;
    document.getElementById("pdfTextBox").value = text;
    document.getElementById("pdfOverlay").classList.add("show");
  }

  function copyWorkoutText(){
    var box = document.getElementById("pdfTextBox");
    if(!box) return;
    var ok = false;
    try{ box.focus(); box.select(); box.setSelectionRange(0, box.value.length); ok = document.execCommand("copy"); }catch(e){ ok = false; }
    if(ok){ showToast("Entreno copiado. Pégalo en tus notas o en WhatsApp."); return; }
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(box.value)
        .then(function(){ showToast("Entreno copiado. Pégalo en tus notas o en WhatsApp."); })
        .catch(function(){ showToast("Mantén pulsado el texto de la caja para copiarlo."); });
    } else {
      showToast("Mantén pulsado el texto de la caja para copiarlo.");
    }
  }

  function closePdfReady(){
    document.getElementById("pdfOverlay").classList.remove("show");
    var done = pendingPdf;
    if(done){ setTimeout(function(){ try{ URL.revokeObjectURL(done.url); }catch(e){} }, 60000); }
  }

  async function sharePdf(){
    if(!pendingPdf) return;
    try{
      if(pendingPdf.canFiles){
        var file = new File([pendingPdf.blob], pendingPdf.filename, { type: "application/pdf" });
        await navigator.share({ files: [file], title: pendingPdf.title });
      } else {
        await navigator.share({ title: pendingPdf.title, text: pendingPdf.text });
      }
    }catch(e){
      if(e && e.name === "AbortError") return;
      showToast("No se pudo compartir; usa Copiar entreno.");
    }
  }

  function onTypeChange(){
    var isTravesia = document.getElementById("fType").value === "travesia";
    document.getElementById("fPoolLabel").textContent = isTravesia ? "Ubicación" : "Piscina";
    document.getElementById("fPool").style.display = isTravesia ? "none" : "";
    document.getElementById("fLocation").style.display = isTravesia ? "" : "none";
  }

  function openAddModal(prefillDate){
    editingId = null;
    document.getElementById("modalTitle").textContent = "Nuevo entreno";
    document.getElementById("btnSave").textContent = "Guardar entreno";
    document.getElementById("fTitle").value = "";
    document.getElementById("fDate").value = prefillDate || new Date().toISOString().slice(0,10);
    document.getElementById("fType").value = "pool";
    document.getElementById("fPool").value = "25";
    document.getElementById("fLocation").value = "";
    onTypeChange();
    document.getElementById("fPlan").value = "";
    materialTouchedFlag = false;
    setMaterialChecks([]);
    overlay.classList.add("show");
    document.getElementById("fTitle").focus();
  }

  function openEditModal(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    editingId = workoutId;
    document.getElementById("modalTitle").textContent = "Editar entreno";
    document.getElementById("btnSave").textContent = "Guardar cambios";
    document.getElementById("fTitle").value = w.title;
    document.getElementById("fDate").value = w.date;
    document.getElementById("fType").value = w.type === "travesia" ? "travesia" : "pool";
    if(w.type === "travesia"){
      document.getElementById("fLocation").value = w.pool;
    } else {
      document.getElementById("fPool").value = w.pool;
    }
    onTypeChange();
    document.getElementById("fPlan").value = blocksToText(w);
    setMaterialChecks(getMaterial(w));
    materialTouchedFlag = Array.isArray(w.material);
    overlay.classList.add("show");
    document.getElementById("fTitle").focus();
  }

  function closeModal(){
    overlay.classList.remove("show");
  }

  // Recalcula las distancias a partir de las series reales: la de cada bloque
  // (el número entre paréntesis del título) y el total del entreno. Si no se
  // puede leer ninguna serie, se respeta lo que haya escrito la persona.
  function normalizeTotals(parsed){
    var sum = 0;
    parsed.blocks.forEach(function(b){
      var bs = 0;
      b.items.forEach(function(it){ bs += itemDistance(it.text); });
      if(bs > 0){
        b.header = b.header.replace(/\(\s*[\d.,]+\s*(?:km|m)\s*\)/i, "(" + bs + "m)");
      }
      sum += bs;
    });
    if(sum > 0) parsed.total = sum;
  }

  function saveWorkout(){
    var title = document.getElementById("fTitle").value.trim();
    var date = document.getElementById("fDate").value || new Date().toISOString().slice(0,10);
    var type = document.getElementById("fType").value;
    var pool = type === "travesia"
      ? (document.getElementById("fLocation").value.trim() || "Aguas abiertas")
      : document.getElementById("fPool").value;
    var planText = document.getElementById("fPlan").value;
    if(!title){ showToast("Ponle un título al entreno."); return; }
    var parsed = parsePlan(planText);
    if(parsed.blocks.length === 0){ showToast("Escribe al menos una línea con el contenido del entreno."); return; }
    normalizeTotals(parsed);
    var data = { title: title, date: date, pool: pool, type: type, blocks: parsed.blocks, total: parsed.total, material: readMaterialChecks() };
    var wasEditing = editingId;
    closeModal();
    if(wasEditing){
      Store.updateWorkout(wasEditing, data);
      activeId = wasEditing;
      showToast("Entreno actualizado.");
    } else {
      data.progress = {};
      Store.addWorkout(data);
    }
    editingId = null;
    setTimeout(function(){
      var main = document.getElementById("mainPanel");
      if(main && main.scrollIntoView) main.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  }

  function navWeek(dir){
    currentWeekStart.setDate(currentWeekStart.getDate() + dir*7);
    renderCalendar();
    renderWeekStats();
  }

  function toggleCheckbox(workoutId, key, checked){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    Store.toggleItem(w, key, checked);
  }

  function setHeartRateById(workoutId, key, value){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    Store.setHeartRate(w, key, value);
  }

  function resetProgressById(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    Store.resetProgress(w);
    showToast("Progreso reiniciado.");
  }

  function completeWorkoutById(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    Store.completeAll(w);
    showToast("Entreno completado al 100%.");
  }

  function deleteWorkoutById(workoutId){
    var w = workouts.find(function(x){ return x.id === workoutId; });
    if(!w) return;
    if(pendingDeleteId !== workoutId){
      // primer clic: pide confirmación dentro del propio botón, sin usar confirm()
      pendingDeleteId = workoutId;
      renderMain();
      clearTimeout(deleteWorkoutById._t);
      deleteWorkoutById._t = setTimeout(function(){
        if(pendingDeleteId === workoutId){ pendingDeleteId = null; renderMain(); }
      }, 4000);
      return;
    }
    // segundo clic dentro de los 4s: confirma el borrado
    pendingDeleteId = null;
    Store.deleteWorkout(w);
    showToast("Entreno eliminado.");
  }

  function cancelDelete(){
    pendingDeleteId = null;
    renderMain();
  }

  // ---------- init ----------
  // ---------- material necesario ----------
  var MATERIALS = [["aletas","Aletas"],["palas","Palas"],["pullbuoy","Pullbuoy"]];
  // Detecta el material que usan las series ("sin aletas" no cuenta como aletas)
  function detectMaterial(blocks){
    var text = "";
    (blocks || []).forEach(function(b){ b.items.forEach(function(it){ text += " " + it.text; }); });
    text = text.replace(/\(?\s*sin\s+(?:aletas|palas|pullbuoy)\s*\)?/gi, " ");
    return MATERIALS.filter(function(m){ return new RegExp(m[0], "i").test(text); }).map(function(m){ return m[0]; });
  }
  // el guardado en el propio entreno manda; si no lo hay (entrenos antiguos), se deduce de las series
  function getMaterial(w){ return Array.isArray(w.material) ? w.material : detectMaterial(w.blocks); }
  function materialText(w){
    var arr = getMaterial(w);
    if(!arr.length) return "ninguno";
    return MATERIALS.filter(function(m){ return arr.indexOf(m[0]) !== -1; }).map(function(m){ return m[1]; }).join(" · ");
  }
  var materialTouchedFlag = false;
  function setMaterialChecks(arr){
    document.getElementById("fMatAletas").checked = arr.indexOf("aletas") !== -1;
    document.getElementById("fMatPalas").checked = arr.indexOf("palas") !== -1;
    document.getElementById("fMatPullbuoy").checked = arr.indexOf("pullbuoy") !== -1;
  }
  function readMaterialChecks(){
    var res = [];
    if(document.getElementById("fMatAletas").checked) res.push("aletas");
    if(document.getElementById("fMatPalas").checked) res.push("palas");
    if(document.getElementById("fMatPullbuoy").checked) res.push("pullbuoy");
    return res;
  }
  function markMaterialTouched(){ materialTouchedFlag = true; }
  // mientras nadie toque las casillas, siguen al plan que se escribe o se pega
  function syncMaterialFromPlan(){
    if(materialTouchedFlag) return;
    setMaterialChecks(detectMaterial(parsePlan(document.getElementById("fPlan").value).blocks));
  }


  // ---------- sección Técnica: animaciones explicativas (SVG animado) ----------
  function techSlug(term){ return "tech-" + term.toLowerCase().replace(/[^a-z0-9]+/g, "-"); }

  // Sculling: las manos dibujan un ocho pequeño, con los codos altos
  function animSculling(){
    var N = 48, A = 34, B = 18, cy = 120, ey = 70, dur = "3s";
    function samples(cx, mirror){
      var xs = [], ys = [];
      for(var i = 0; i <= N; i++){
        var t = i / N * 2 * Math.PI;
        xs.push((cx + (mirror ? -1 : 1) * A * Math.sin(t)).toFixed(1));
        ys.push((cy + B * Math.sin(2*t)).toFixed(1));
      }
      return { xs: xs, ys: ys };
    }
    function anim(attr, vals){
      return '<animate attributeName="' + attr + '" dur="' + dur + '" repeatCount="indefinite" values="' + vals.join(";") + '"/>';
    }
    var s = '<svg class="tech-svg" viewBox="0 0 320 180" role="img" aria-label="Animación de sculling: las manos dibujan un ocho">';
    s += '<rect class="an-water" x="0" y="42" width="320" height="138"/>';
    s += '<path class="an-surface" d="M0,42 Q20,36 40,42 T80,42 T120,42 T160,42 T200,42 T240,42 T280,42 T320,42"/>';
    s += '<circle class="an-ink-fill" cx="160" cy="32" r="12"/>';
    s += '<line class="an-limb" x1="94" y1="54" x2="226" y2="54"/>';
    [[100, false], [220, true]].forEach(function(h){
      var cx = h[0], sm = samples(cx, h[1]);
      var pts = sm.xs.map(function(x, i){ return x + "," + sm.ys[i]; }).join(" ");
      s += '<polyline class="an-guide" points="' + pts + '"/>';
      s += '<line class="an-limb" x1="' + (cx < 160 ? 94 : 226) + '" y1="54" x2="' + cx + '" y2="' + ey + '"/>';
      s += '<circle class="an-elbow" cx="' + cx + '" cy="' + ey + '" r="4"/>';
      s += '<line class="an-forearm" x1="' + cx + '" y1="' + ey + '" x2="' + sm.xs[0] + '" y2="' + sm.ys[0] + '">' + anim("x2", sm.xs) + anim("y2", sm.ys) + '</line>';
      s += '<circle class="an-hand" cx="' + sm.xs[0] + '" cy="' + sm.ys[0] + '" r="7">' + anim("cx", sm.xs) + anim("cy", sm.ys) + '</circle>';
    });
    s += '<text class="an-text" x="160" y="166" text-anchor="middle">codos altos · manos en ocho</text>';
    s += '</svg>';
    return s;
  }

  // Catch-up: un brazo espera extendido hasta que el otro llega y lo toca
  function animCatchUp(){
    var sx = 190, sy = 103, L = 62;
    function arm(cls, vals){
      return '<g><animateTransform attributeName="transform" type="rotate" dur="4s" repeatCount="indefinite" keyTimes="0;0.5;1" values="' + vals + '"/>' +
        '<line class="' + cls + '" x1="' + sx + '" y1="' + sy + '" x2="' + (sx + L) + '" y2="' + sy + '"/>' +
        '<circle class="' + cls + '-hand" cx="' + (sx + L) + '" cy="' + sy + '" r="6"/></g>';
    }
    var r0 = "0 " + sx + " " + sy, r360 = "360 " + sx + " " + sy;
    var s = '<svg class="tech-svg" viewBox="0 0 320 180" role="img" aria-label="Animación de catch-up: un brazo espera al otro">';
    s += '<rect class="an-water" x="0" y="100" width="320" height="80"/>';
    s += '<path class="an-surface" d="M0,100 Q20,95 40,100 T80,100 T120,100 T160,100 T200,100 T240,100 T280,100 T320,100"/>';
    s += '<line class="an-body" x1="200" y1="104" x2="62" y2="108"/>';
    s += '<line class="an-legs" x1="62" y1="108" x2="28" y2="114"/>';
    s += '<circle class="an-ink-fill" cx="214" cy="99" r="10"/>';
    s += arm("an-arm-b", r0 + ";" + r0 + ";" + r360);
    s += arm("an-arm-a", r0 + ";" + r360 + ";" + r360);
    s += '<circle class="an-shoulder" cx="' + sx + '" cy="' + sy + '" r="4.5"/>';
    s += '<text class="an-wait" x="' + (sx + L) + '" y="' + (sy - 18) + '" text-anchor="middle">espera</text>';
    s += '<circle class="an-flash" cx="' + (sx + L) + '" cy="' + sy + '" r="13">' +
      '<animate attributeName="opacity" dur="4s" repeatCount="indefinite" keyTimes="0;0.07;0.45;0.5;0.57;0.95;1" values="1;0;0;1;0;0;1"/></circle>';
    s += '<text class="an-text" x="160" y="18" text-anchor="middle">un brazo espera delante · el otro llega y lo toca</text>';
    s += '</svg>';
    return s;
  }

  // Cambio de ritmo: 25m técnica limpia (lento) / 25m velocidad (rápido)
  function animRhythm(){
    var x0 = 20, seg = 70, T = 2.2, V = 1.0, H = 0.6, tot = T + V + T + V + H;
    var kt = [0, T/tot, (T+V)/tot, (2*T+V)/tot, (2*T+2*V)/tot, 1].map(function(k){ return k.toFixed(4); }).join(";");
    var tr = "0 0;70 0;140 0;210 0;280 0;280 0";
    var vi = [0, T/tot, (T+0.05)/tot, (T+V)/tot, (T+V+0.05)/tot, (2*T+V)/tot, (2*T+V+0.05)/tot, (2*T+2*V)/tot, (2*T+2*V+0.05)/tot, 1]
      .map(function(k){ return k.toFixed(4); }).join(";");
    var ly = 34, lh = 62, cy = ly + 26;
    var s = '<svg class="tech-svg" viewBox="0 0 320 180" role="img" aria-label="Animación de cambio de ritmo: 25m técnica y 25m velocidad">';
    for(var i = 0; i < 4; i++){
      var fast = i % 2 === 1;
      s += '<rect class="' + (fast ? "an-seg-fast" : "an-seg-slow") + '" x="' + (x0 + i*seg) + '" y="' + ly + '" width="' + seg + '" height="' + lh + '"/>';
      s += '<text class="an-seg-label" x="' + (x0 + i*seg + seg/2) + '" y="' + (ly + lh - 8) + '" text-anchor="middle">' + (fast ? "velocidad" : "técnica") + '</text>';
    }
    for(var j = 0; j <= 4; j++){
      s += '<line class="an-tick" x1="' + (x0 + j*seg) + '" y1="' + (ly - 2) + '" x2="' + (x0 + j*seg) + '" y2="' + (ly + lh + 4) + '"/>';
      s += '<text class="an-text" x="' + (x0 + j*seg) + '" y="' + (ly + lh + 18) + '" text-anchor="middle">' + (j*25) + 'm</text>';
    }
    s += '<g>';
    s += '<animateTransform attributeName="transform" type="translate" dur="' + tot.toFixed(1) + 's" repeatCount="indefinite" keyTimes="' + kt + '" values="' + tr + '"/>';
    s += '<g class="an-speed"><animate attributeName="opacity" dur="' + tot.toFixed(1) + 's" repeatCount="indefinite" keyTimes="' + vi + '" values="0;0;1;1;0;0;1;1;0;0"/>' +
         '<line x1="' + (x0 - 16) + '" y1="' + (cy - 9) + '" x2="' + (x0 - 36) + '" y2="' + (cy - 9) + '"/><line x1="' + (x0 - 16) + '" y1="' + cy + '" x2="' + (x0 - 44) + '" y2="' + cy + '"/><line x1="' + (x0 - 16) + '" y1="' + (cy + 9) + '" x2="' + (x0 - 36) + '" y2="' + (cy + 9) + '"/></g>';
    s += '<ellipse class="an-ink-fill" cx="' + x0 + '" cy="' + cy + '" rx="16" ry="7.5"/><circle class="an-hand" cx="' + (x0 + 14) + '" cy="' + (cy - 1) + '" r="6"/>';
    s += '</g>';
    s += '<text class="an-text" x="160" y="146" text-anchor="middle">técnica limpia = suave y deslizando</text>';
    s += '<text class="an-text" x="160" y="161" text-anchor="middle">velocidad = a tope · el cambio es cada 25m, sin parar</text>';
    s += '</svg>';
    return s;
  }

  // ---- utilidades comunes de las animaciones ----
  function K(times, total){ return times.map(function(t){ return (t/total).toFixed(4); }).join(";"); }
  function A(attr, dur, vals, times, extra){
    return '<animate attributeName="' + attr + '" dur="' + dur + 's" repeatCount="indefinite" values="' + vals + '"' +
      (times ? ' keyTimes="' + K(times, dur) + '"' : '') + (extra || '') + '/>';
  }
  function AT(type, dur, vals, times, extra){
    return '<animateTransform attributeName="transform" type="' + type + '" dur="' + dur + 's" repeatCount="indefinite" values="' + vals + '"' +
      (times ? ' keyTimes="' + K(times, dur) + '"' : '') + (extra || '') + '/>';
  }
  function svgHead(label){ return '<svg class="tech-svg" viewBox="0 0 320 180" role="img" aria-label="' + label + '">'; }
  function waterBg(y){
    return '<rect class="an-water" x="0" y="' + y + '" width="320" height="' + (180 - y) + '"/>' +
      '<path class="an-surface" d="M0,' + y + ' Q20,' + (y-6) + ' 40,' + y + ' T80,' + y + ' T120,' + y + ' T160,' + y + ' T200,' + y + ' T240,' + y + ' T280,' + y + ' T320,' + y + '"/>';
  }
  function capText(txt, y){ return '<text class="an-text" x="160" y="' + (y || 170) + '" text-anchor="middle">' + txt + '</text>'; }
  function labelText(txt, x, y, opacityAnim, cls){
    return '<text class="' + (cls || "an-wait") + '" x="' + x + '" y="' + y + '" text-anchor="middle">' + txt + (opacityAnim ? A("opacity", opacityAnim.dur, opacityAnim.vals, opacityAnim.times) : "") + '</text>';
  }
  function swimmerSide(y){
    return '<line class="an-body" x1="128" y1="' + (y+1) + '" x2="46" y2="' + (y+7) + '"/><line class="an-legs" x1="46" y1="' + (y+7) + '" x2="20" y2="' + (y+12) + '"/>' +
      '<circle class="an-ink-fill" cx="142" cy="' + (y-6) + '" r="9"/>';
  }

  // Foco en agarre: fijar mano y antebrazo (codo alto) antes de tirar
  function animGrip(){
    var T = 4.5, t4 = [0, 1.5, 3.5, T];
    var s = svgHead("Animación de foco en agarre");
    s += waterBg(95) + swimmerSide(92);
    s += '<g>' + A("opacity", T, "1;1;0;0", [0, 3.9, 4.3, T]);
    s += '<line class="an-limb" x1="130" y1="94" x2="170" y2="100">' + A("x2", T, "170;170;125;125", t4) + '</line>';
    s += '<line class="an-forearm" x1="170" y1="100" x2="215" y2="104">' + A("x1", T, "170;170;125;125", t4) + A("x2", T, "215;170;125;125", t4) + A("y2", T, "104;150;150;150", t4) + '</line>';
    s += '<circle class="an-elbow" cx="170" cy="100" r="4">' + A("cx", T, "170;170;125;125", t4) + '</circle>';
    s += '<circle class="an-hand" cx="215" cy="104" r="6">' + A("cx", T, "215;170;125;125", t4) + A("cy", T, "104;150;150;150", t4) + '</circle>';
    s += '</g>';
    s += '<circle class="an-flash" cx="170" cy="150" r="13">' + A("opacity", T, "0;0;1;0;0", [0, 1.4, 1.6, 2.1, T]) + '</circle>';
    s += labelText("1 · fija la mano y el antebrazo", 160, 30, { dur: T, vals: "1;1;0;0", times: [0, 1.5, 1.7, T] });
    s += labelText("2 · tira con el antebrazo vertical", 160, 30, { dur: T, vals: "0;0;1;1;0", times: [0, 1.6, 1.8, 3.9, T] });
    s += capText("la mano \"agarra\" el agua antes de tirar", 172);
    return s + '</svg>';
  }

  // Técnica de rotación de cadera: hombros y cadera giran juntos (vista de frente)
  function animRoll(){
    var T = 3, sp = ' calcMode="spline" keySplines="0.4 0 0.6 1;0.4 0 0.6 1"', t3 = [0, 1.5, T];
    var s = svgHead("Animación de rotación de cadera: hombros y cadera giran");
    s += waterBg(46);
    s += '<circle class="an-ink-fill" cx="160" cy="34" r="12"/>';
    s += '<line class="an-limb" x1="160" y1="60" x2="160" y2="124"/>';
    s += '<g>' + AT("rotate", T, "-34 160 60;34 160 60;-34 160 60", t3, sp) +
      '<line class="an-limb an-bar-thick" x1="98" y1="60" x2="222" y2="60"/><circle class="an-hand" cx="98" cy="60" r="6"/><circle class="an-elbow" cx="222" cy="60" r="6"/></g>';
    s += '<g>' + AT("rotate", T, "-20 160 124;20 160 124;-20 160 124", t3, sp) +
      '<line class="an-limb an-bar-thick" x1="122" y1="124" x2="198" y2="124"/><circle class="an-hand" cx="122" cy="124" r="5"/><circle class="an-elbow" cx="198" cy="124" r="5"/></g>';
    s += '<text class="an-text" x="42" y="62" text-anchor="middle">hombros</text><text class="an-text" x="278" y="126" text-anchor="middle">cadera</text>';
    s += capText("visto de frente: gira desde la cadera, no nades plano", 168);
    return s + '</svg>';
  }

  // Tracción potente: el antebrazo acelera durante todo el tirón
  function animTraction(){
    var T = 3.8, t3 = [0, 3, T], sp = ' calcMode="spline" keySplines="0.5 0 1 0.6;0 0 1 1"';
    var s = svgHead("Animación de tracción potente: acelera durante todo el tirón");
    s += '<text class="an-text" x="30" y="26" text-anchor="middle">fuerza</text>';
    s += '<rect class="an-meter-bg" x="62" y="16" width="240" height="12" rx="6"/>';
    s += '<rect class="an-meter-fill" x="62" y="16" width="0" height="12" rx="6">' + A("width", T, "0;240;240", t3, sp) + '</rect>';
    s += waterBg(80) + swimmerSide(77);
    s += '<line class="an-limb" x1="130" y1="79" x2="205" y2="102">' + A("x2", T, "205;120;120", t3, sp) + '</line>';
    s += '<g>' + AT("translate", T, "0 0;-85 0;-85 0", t3, sp);
    s += '<line class="an-forearm" x1="205" y1="102" x2="205" y2="150"/><circle class="an-elbow" cx="205" cy="102" r="4"/><circle class="an-hand" cx="205" cy="150" r="6"/>';
    s += '<g class="an-speed">' + A("opacity", T, "0;0;1;1", [0, 0.6, 2.2, T]) +
      '<line x1="190" y1="120" x2="170" y2="120"/><line x1="190" y1="132" x2="162" y2="132"/><line x1="190" y1="144" x2="170" y2="144"/></g></g>';
    s += capText("empuja el agua hacia atrás, acelerando hasta el final", 172);
    return s + '</svg>';
  }

  // Ritmo umbral: el límite que aguantas, justo antes del máximo
  function animThreshold(){
    var T = 5, x0 = 20, w = 280, y = 66, h = 28;
    function px(p){ return (w * p).toFixed(1); }
    var s = svgHead("Animación de ritmo umbral: justo antes del esfuerzo máximo");
    s += '<rect class="an-z-easy" x="' + x0 + '" y="' + y + '" width="' + w*0.6 + '" height="' + h + '"/>';
    s += '<rect class="an-z-thr" x="' + (x0 + w*0.6) + '" y="' + y + '" width="' + w*0.25 + '" height="' + h + '"/>';
    s += '<rect class="an-z-max" x="' + (x0 + w*0.85) + '" y="' + y + '" width="' + w*0.15 + '" height="' + h + '"/>';
    s += '<text class="an-seg-label" x="' + (x0 + w*0.3) + '" y="' + (y + 18) + '" text-anchor="middle">suave</text>';
    s += '<text class="an-seg-label" x="' + (x0 + w*0.725) + '" y="' + (y + 18) + '" text-anchor="middle">umbral</text>';
    s += '<text class="an-seg-label" x="' + (x0 + w*0.925) + '" y="' + (y + 18) + '" text-anchor="middle">máx.</text>';
    s += '<g transform="translate(' + x0 + ',' + (y - 4) + ')"><g>' +
      AT("translate", T, px(0.1) + " 0;" + px(0.8) + " 0;" + px(0.83) + " 0;" + px(0.79) + " 0;" + px(0.82) + " 0;" + px(0.82) + " 0;" + px(0.1) + " 0", [0, 1.5, 2.2, 2.9, 3.6, 4.5, T]) +
      '<path class="an-marker" d="M0,0 L-8,-13 L8,-13 Z"/></g></g>';
    s += '<circle class="an-heart" cx="160" cy="128" r="7">' + A("r", T, "7;10;7", null, "").replace('repeatCount="indefinite"', 'repeatCount="indefinite"').replace('dur="' + T + 's"', 'dur="0.8s"') + A("opacity", T, "0;0;1;1;0", [0, 1.5, 1.7, 4.5, T]) + '</circle>';
    s += labelText("pulso alto, pero estable", 160, 148, { dur: T, vals: "0;0;1;1;0", times: [0, 1.5, 1.7, 4.5, T] }, "an-text");
    s += capText("duro pero sostenible: el límite antes de pasarte al máximo", 166);
    return s + '</svg>';
  }

  // Velocidad pura: 25m a tope y descanso largo
  function animSprint(){
    var T = 5, x0 = 20, w = 280;
    var s = svgHead("Animación de velocidad pura: sprint y descanso largo");
    s += '<rect class="an-seg-fast" x="' + x0 + '" y="44" width="' + w + '" height="46"/>';
    s += '<text class="an-text" x="' + x0 + '" y="104">0m</text><text class="an-text" x="' + (x0 + w) + '" y="104" text-anchor="end">25m</text>';
    s += '<g>' + AT("translate", T, "0 0;250 0;250 0", [0, 1.2, T]);
    s += '<g class="an-speed">' + A("opacity", T, "0;1;1;0;0", [0, 0.1, 1.1, 1.3, T]) +
      '<line x1="' + (x0 - 16) + '" y1="59" x2="' + (x0 - 38) + '" y2="59"/><line x1="' + (x0 - 16) + '" y1="67" x2="' + (x0 - 48) + '" y2="67"/><line x1="' + (x0 - 16) + '" y1="75" x2="' + (x0 - 38) + '" y2="75"/></g>';
    s += '<ellipse class="an-ink-fill" cx="' + (x0 + 4) + '" cy="67" rx="16" ry="7.5"/><circle class="an-hand" cx="' + (x0 + 18) + '" cy="66" r="6"/></g>';
    s += labelText("¡a tope!", 160, 36, { dur: T, vals: "1;1;0;0", times: [0, 1.2, 1.4, T] });
    s += '<rect class="an-meter-bg" x="' + x0 + '" y="126" width="' + w + '" height="12" rx="6"/>';
    s += '<rect class="an-meter-fill" x="' + x0 + '" y="126" width="0" height="12" rx="6">' + A("width", T, "0;0;280;280", [0, 1.3, 4.6, T]) + '</rect>';
    s += labelText("descanso largo (45″): recupera para el siguiente", 160, 122, { dur: T, vals: "0;0;1;1;0", times: [0, 1.3, 1.6, 4.6, T] });
    s += capText("esfuerzo máximo en poca distancia, con descanso largo", 164);
    return s + '</svg>';
  }

  // Deslizamiento: aprovechar el impulso sin dar brazada
  function animGlide(){
    var T = 4, t3 = [0, 3, T], sp = ' calcMode="spline" keySplines="0.1 0.8 0.3 1;0 0 1 1"';
    var s = svgHead("Animación de deslizamiento: avanza con el impulso");
    s += waterBg(70);
    s += '<line class="an-ruler" x1="40" y1="138" x2="40" y2="138">' + A("x2", T, "40;240;240", t3, sp) + '</line>';
    s += '<circle class="an-hand" cx="40" cy="138" r="4"/><circle class="an-hand" cx="40" cy="138" r="4">' + A("cx", T, "40;240;240", t3, sp) + '</circle>';
    s += '<g>' + AT("translate", T, "0 0;200 0;200 0", t3, sp);
    s += '<g class="an-speed">' + A("opacity", T, "1;0.7;0.2;0;0", [0, 0.4, 1.6, 3, T]) +
      '<line x1="22" y1="102" x2="4" y2="102"/><line x1="22" y1="112" x2="-4" y2="112"/><line x1="22" y1="122" x2="4" y2="122"/></g>';
    s += '<ellipse class="an-ink-fill" cx="60" cy="112" rx="22" ry="6.5"/><circle class="an-ink-fill" cx="86" cy="111" r="6"/>' +
      '<line class="an-limb" x1="90" y1="111" x2="112" y2="111"/><line class="an-legs" x1="38" y1="113" x2="24" y2="116"/></g>';
    s += labelText("impulso", 60, 156, { dur: T, vals: "1;1;0;0", times: [0, 0.6, 0.9, T] });
    s += labelText("metros ganados sin dar brazada", 160, 156, { dur: T, vals: "0;0;1;1;0", times: [0, 1.5, 2.2, 3.6, T] });
    s += capText("alarga el impulso: más metros por brazada", 174);
    return s + '</svg>';
  }

  // Técnica de entrada de mano: a la altura del hombro, sin cruzar la línea central
  function animEntry(){
    var T = 3.4;
    var panels = [
      { ax: 80, hx: 102, path: "M102,128 L102,28", ok: true, title: "A la altura del hombro", ex: 102 },
      { ax: 240, hx: 262, path: "M262,128 C262,96 232,76 222,28", ok: false, title: "Cruzando la línea central", ex: 222 }
    ];
    var s = svgHead("Animación de entrada de mano: bien y mal");
    panels.forEach(function(p){
      s += '<line class="an-axis" x1="' + p.ax + '" y1="22" x2="' + p.ax + '" y2="140"/>';
      s += '<circle class="an-ink-fill" cx="' + p.ax + '" cy="46" r="8"/>';
      s += '<line class="an-limb" x1="' + (p.ax - 22) + '" y1="72" x2="' + (p.ax + 22) + '" y2="72"/>';
      s += '<path class="an-guide" d="' + p.path + '"/>';
      s += '<circle class="an-hand" cx="0" cy="0" r="6"><animateMotion dur="' + T + 's" repeatCount="indefinite" path="' + p.path + '" keyPoints="0;1;1" keyTimes="' + K([0, 2.2, T], T) + '" calcMode="linear"/></circle>';
      s += '<circle class="an-flash" cx="' + p.ex + '" cy="28" r="12">' + A("opacity", T, "0;0;1;0;0", [0, 2.1, 2.3, 2.9, T]) + '</circle>';
      s += '<text class="' + (p.ok ? "an-ok" : "an-bad") + '" x="' + p.ax + '" y="158" text-anchor="middle">' + (p.ok ? "✔ bien" : "✘ mal") + A("opacity", T, "0;0;1;1;0", [0, 2.1, 2.3, 3.2, T]) + '</text>';
      s += '<text class="an-text" x="' + p.ax + '" y="14" text-anchor="middle">' + p.title + '</text>';
    });
    s += '<text class="an-text" x="160" y="174" text-anchor="middle">vista desde arriba</text>';
    return s + '</svg>';
  }

  // Técnica de respiración: exhala bajo el agua, gira y inhala de lado
  function animBreath(){
    var T = 4.5, t6 = [0, 1.5, 2.0, 2.8, 3.3, T];
    var s = svgHead("Animación de respiración: exhala, gira, inhala");
    s += '<g>' + AT("translate", T, "0 0;0 0;0 -12;0 -12;0 0;0 0", t6) + '<g>' + AT("rotate", T, "0 160 128;0 160 128;-30 160 128;-30 160 128;0 160 128;0 160 128", t6);
    s += '<circle class="an-head" cx="160" cy="96" r="28"/><circle class="an-eye" cx="150" cy="92" r="5"/><circle class="an-eye" cx="170" cy="92" r="5"/>' +
      '<ellipse class="an-mouth" cx="160" cy="108" rx="7" ry="4"/></g></g>';
    s += waterBg(100);
    s += '<g>' + A("opacity", T, "1;1;0;0;1;1", [0, 1.4, 1.5, 3.3, 3.4, T]);
    [[186, 0], [194, 0.4], [190, 0.8]].forEach(function(b){
      s += '<circle class="an-bubble" cx="' + b[0] + '" cy="118" r="3.5">' + A("cy", 1.2, "118;102", null, "").replace('repeatCount="indefinite"', 'repeatCount="indefinite" begin="' + b[1] + 's"') + '</circle>';
    });
    s += '</g>';
    s += labelText("exhala bajo el agua", 160, 28, { dur: T, vals: "1;1;0;0;1;1", times: [0, 1.4, 1.6, 3.3, 3.5, T] });
    s += labelText("gira de lado e inhala", 160, 28, { dur: T, vals: "0;0;1;1;0;0", times: [0, 1.8, 2.1, 2.8, 3.1, T] });
    s += capText("gira la cabeza con el cuerpo, sin levantarla", 172);
    return s + '</svg>';
  }

  // Técnica limpia: todo en su sitio antes de ir rápido
  function animClean(){
    var T = 5, rows = ["Agarre", "Rotación", "Patada", "Respiración"], s = svgHead("Animación de técnica limpia: lista de comprobación");
    rows.forEach(function(r, i){
      var y = 36 + i * 30, t0 = 0.4 + i * 0.7;
      s += '<rect class="an-box" x="70" y="' + (y - 14) + '" width="20" height="20" rx="4"/>';
      s += '<path class="an-check" d="M74,' + (y - 3) + ' l5,6 l9,-12" opacity="0">' + A("opacity", T, "0;0;1;1;0", [0, t0, t0 + 0.15, 4.2, T]) + '</path>';
      s += '<text class="an-seg-label" x="104" y="' + y + '">' + r + '</text>';
    });
    s += labelText("→ ahora sí, la velocidad", 160, 156, { dur: T, vals: "0;0;1;1;0", times: [0, 3.3, 3.6, 4.2, T] }, "an-ok");
    s += capText("primero el gesto correcto; después, la velocidad", 174);
    return s + '</svg>';
  }

  // Ritmo suave / moderado-constante: la misma comodidad en cada repetición
  function animSteady(){
    var T = 5, s = svgHead("Animación de ritmo constante: repeticiones iguales");
    s += '<line class="an-axis" x1="24" y1="60" x2="296" y2="60"/>';
    for(var i = 0; i < 6; i++){
      var x = 40 + i * 42, t0 = 0.3 + i * 0.6;
      s += '<g>' + A("opacity", T, "0;0;1;1;0", [0, t0, t0 + 0.2, 4.4, T]) +
        '<rect class="an-bar" x="' + x + '" y="60" width="30" height="64" rx="4"/>' +
        '<text class="an-text" x="' + (x + 15) + '" y="140" text-anchor="middle">' + (i + 1) + '</text></g>';
    }
    s += '<text class="an-text" x="160" y="46" text-anchor="middle">cada repetición, el mismo tiempo</text>';
    s += capText("cómodo y constante: sin picos ni bajones", 168);
    return s + '</svg>';
  }

  // Puño cerrado: antebrazo solo, y luego mano abierta con más agarre
  function animFist(){
    var T = 6;
    function arm(open){
      var g = '<line class="an-forearm" x1="230" y1="100" x2="230" y2="130"/><circle class="an-elbow" cx="230" cy="100" r="4"/><line class="an-limb" x1="230" y1="100" x2="262" y2="62"/>';
      if(open){
        g += '<ellipse class="an-palm" cx="230" cy="138" rx="6.5" ry="8"/>' +
          '<line class="an-finger" x1="226" y1="144" x2="225" y2="153"/><line class="an-finger" x1="229" y1="145" x2="229" y2="155"/><line class="an-finger" x1="232" y1="145" x2="232" y2="155"/><line class="an-finger" x1="235" y1="144" x2="236" y2="153"/>';
      } else {
        g += '<circle class="an-fist" cx="230" cy="136" r="7.5"/>';
      }
      return g;
    }
    var s = svgHead("Animación de puño cerrado frente a mano abierta");
    s += waterBg(70);
    s += '<g>' + A("opacity", T, "1;1;0;0", [0, 2.4, 2.6, T]) + '<g>' + AT("translate", T, "0 0;-90 0;-90 0", [0, 2.2, T]) + arm(false) + '</g></g>';
    s += '<g>' + A("opacity", T, "0;0;1;1;0", [0, 3, 3.2, 5.8, T]) + '<g>' + AT("translate", T, "0 0;0 0;-90 0;-90 0", [0, 3.2, 5.4, T]) + arm(true) +
      '<g class="an-speed"><line x1="214" y1="130" x2="196" y2="130"/><line x1="214" y1="142" x2="190" y2="142"/><line x1="214" y1="154" x2="196" y2="154"/></g></g></g>';
    s += labelText("puño cerrado: el antebrazo hace el trabajo", 160, 36, { dur: T, vals: "1;1;0;0", times: [0, 2.6, 2.8, T] });
    s += labelText("mano abierta: ¡mucho más agarre!", 160, 36, { dur: T, vals: "0;0;1;1;0", times: [0, 3, 3.2, 5.8, T] });
    s += capText("primero sin la mano, luego la abres y notas la diferencia", 172);
    return s + '</svg>';
  }

  // 6 patadas + 1 brazada: seis patadas de lado y un giro con brazada
  function animSixKick(){
    var T = 8, bx = [50, 88, 126, 164, 202, 240, 278], cx = bx.join(";") + ";" + bx[6] + ";" + bx[6];
    var s = svgHead("Animación de 6 patadas más 1 brazada");
    s += '<rect class="an-water" x="0" y="20" width="320" height="76"/>';
    s += '<g transform="translate(0,56)"><g>' + AT("scale", T, "1 1;1 1;1 -1;1 -1;1 1;1 1", [0, 3, 3.5, 7, 7.5, T]);
    s += '<ellipse class="an-ink-fill" cx="140" cy="0" rx="34" ry="9"/><circle class="an-ink-fill" cx="182" cy="0" r="8"/>';
    s += '<line class="an-limb" x1="178" y1="-4" x2="252" y2="-12"/><circle class="an-hand" cx="252" cy="-12" r="5"/><line class="an-limb" x1="150" y1="8" x2="112" y2="11"/>';
    s += '<g>' + AT("rotate", 0.5, "-16 108 0;16 108 0;-16 108 0", null) + '<line class="an-legs" x1="108" y1="0" x2="62" y2="0"/></g>';
    s += '<g>' + AT("rotate", 0.5, "16 108 0;-16 108 0;16 108 0", null) + '<line class="an-legs" x1="108" y1="0" x2="62" y2="0"/></g>';
    s += '</g></g>';
    for(var i = 0; i < 7; i++){
      s += '<circle class="' + (i === 6 ? "an-dot-b" : "an-dot") + '" cx="' + bx[i] + '" cy="132" r="13"/>';
      s += '<text class="an-seg-label" x="' + bx[i] + '" y="136" text-anchor="middle">' + (i === 6 ? "B" : (i + 1)) + '</text>';
    }
    s += '<circle class="an-ring" cx="50" cy="132" r="17"><animate attributeName="cx" dur="4s" repeatCount="indefinite" calcMode="discrete" values="' + cx + '" keyTimes="0;0.125;0.25;0.375;0.5;0.625;0.75;0.875;1"/></circle>';
    s += '<text class="an-text" x="145" y="162" text-anchor="middle">6 patadas</text><text class="an-text" x="278" y="162" text-anchor="middle">1 brazada</text>';
    s += '<text class="an-text" x="160" y="14" text-anchor="middle">vista desde arriba: de lado, y al 7.º tiempo giras al otro lado</text>';
    return s + '</svg>';
  }

  // Brazada a un brazo: dos brazadas con un brazo, el otro extendido y quieto
  function animOneArm(){
    var T = 8, sx = 190, sy = 103, L = 62, r0 = "0 " + sx + " " + sy, r720 = "720 " + sx + " " + sy;
    function arm(cls, vals){
      return '<g>' + AT("rotate", T, vals, [0, 4, T]) +
        '<line class="' + cls + '" x1="' + sx + '" y1="' + sy + '" x2="' + (sx + L) + '" y2="' + sy + '"/><circle class="' + cls + '-hand" cx="' + (sx + L) + '" cy="' + sy + '" r="6"/></g>';
    }
    var s = svgHead("Animación de brazada a un brazo");
    s += waterBg(100);
    s += '<line class="an-body" x1="200" y1="104" x2="62" y2="108"/><line class="an-legs" x1="62" y1="108" x2="28" y2="114"/><circle class="an-ink-fill" cx="214" cy="99" r="10"/>';
    s += arm("an-arm-b", r0 + ";" + r0 + ";" + r720) + arm("an-arm-a", r0 + ";" + r720 + ";" + r720);
    s += '<circle class="an-shoulder" cx="' + sx + '" cy="' + sy + '" r="4.5"/>';
    s += '<text class="an-wait" x="' + (sx + L) + '" y="' + (sy - 18) + '" text-anchor="middle">quieto</text>';
    s += '<text class="an-text" x="160" y="18" text-anchor="middle">2 brazadas con un brazo · el otro, extendido · y se cambia</text>';
    return s + '</svg>';
  }

  // Arrastre de dedos: recobro con el codo alto y los dedos rozando el agua
  function animFingerDrag(){
    var T = 3.5, t3 = [0, 3, T], wy = 118;
    var ex = "140;245;245", ey = "88;70;80", hx = "116;226;226";
    var s = svgHead("Animación de arrastre de dedos en el recobro");
    s += waterBg(wy);
    s += '<line class="an-body" x1="200" y1="130" x2="62" y2="134"/><line class="an-legs" x1="62" y1="134" x2="28" y2="140"/><circle class="an-ink-fill" cx="214" cy="125" r="10"/>';
    s += '<line class="an-trail" x1="112" y1="' + wy + '" x2="116" y2="' + wy + '">' + A("x2", T, hx, t3) + '</line>';
    s += '<ellipse class="an-ripple" cx="116" cy="' + wy + '" rx="10" ry="3">' + A("cx", T, hx, t3) + '</ellipse>';
    s += '<line class="an-limb" x1="190" y1="128" x2="140" y2="88">' + A("x2", T, ex, t3) + A("y2", T, ey, t3) + '</line>';
    s += '<line class="an-forearm" x1="140" y1="88" x2="116" y2="' + wy + '">' + A("x1", T, ex, t3) + A("y1", T, ey, t3) + A("x2", T, hx, t3) + '</line>';
    s += '<circle class="an-elbow" cx="140" cy="88" r="4.5">' + A("cx", T, ex, t3) + A("cy", T, ey, t3) + '</circle>';
    s += '<circle class="an-hand" cx="116" cy="' + wy + '" r="5.5">' + A("cx", T, hx, t3) + '</circle>';
    s += '<circle class="an-shoulder" cx="190" cy="128" r="4.5"/>';
    s += '<text class="an-text" x="160" y="18" text-anchor="middle">codo alto · dedos rozando el agua</text>';
    return s + '</svg>';
  }

  // Patada lateral: de lado, un brazo extendido y patada continua (vista desde arriba)
  function animSideKick(){
    var s = svgHead("Animación de patada lateral");
    s += '<rect class="an-water" x="0" y="24" width="320" height="128"/>';
    s += '<g transform="translate(0,88)">';
    s += '<ellipse class="an-ink-fill" cx="140" cy="0" rx="34" ry="9"/><circle class="an-ink-fill" cx="182" cy="0" r="8"/>';
    s += '<line class="an-limb" x1="178" y1="-4" x2="252" y2="-12"/><circle class="an-hand" cx="252" cy="-12" r="5"/><line class="an-limb" x1="150" y1="8" x2="112" y2="11"/>';
    s += '<g>' + AT("rotate", 0.6, "-18 108 0;18 108 0;-18 108 0", null) + '<line class="an-legs" x1="108" y1="0" x2="58" y2="0"/></g>';
    s += '<g>' + AT("rotate", 0.6, "18 108 0;-18 108 0;18 108 0", null) + '<line class="an-legs" x1="108" y1="0" x2="58" y2="0"/></g>';
    s += '</g>';
    s += '<text class="an-text" x="252" y="62" text-anchor="middle">brazo extendido</text><text class="an-text" x="70" y="126" text-anchor="middle">patada continua</text>';
    s += '<text class="an-text" x="160" y="16" text-anchor="middle">vista desde arriba: el cuerpo, de lado</text>';
    s += capText("de lado, con un brazo delante y el otro pegado al cuerpo", 172);
    return s + '</svg>';
  }

  // Cremallera: en el recobro, la mano sube pegada al costado, de la cadera a la axila
  function animZipper(){
    var T = 4.2, t4 = [0, 2, 3, T];
    var ex = "146;176;243;243", ey = "70;50;89;89", hx = "110;186;283;283", hy = "98;98;100;100";
    var s = svgHead("Animación de cremallera: la mano sube pegada al costado");
    s += waterBg(100);
    s += '<line class="an-body" x1="200" y1="104" x2="62" y2="108"/><line class="an-legs" x1="62" y1="108" x2="28" y2="114"/><circle class="an-ink-fill" cx="214" cy="99" r="10"/>';
    s += '<line class="an-guide" x1="104" y1="96" x2="192" y2="96"/>';
    s += '<g>' + A("opacity", T, "1;1;1;0", [0, 3.4, 3.9, T]);
    s += '<line class="an-trail" x1="108" y1="96" x2="110" y2="96">' + A("x2", T, "110;186;186;186", t4) + '</line>';
    s += '<line class="an-limb" x1="190" y1="103" x2="146" y2="70">' + A("x2", T, ex, t4) + A("y2", T, ey, t4) + '</line>';
    s += '<line class="an-forearm" x1="146" y1="70" x2="110" y2="98">' + A("x1", T, ex, t4) + A("y1", T, ey, t4) + A("x2", T, hx, t4) + A("y2", T, hy, t4) + '</line>';
    s += '<circle class="an-elbow" cx="146" cy="70" r="4.5">' + A("cx", T, ex, t4) + A("cy", T, ey, t4) + '</circle>';
    s += '<circle class="an-hand" cx="110" cy="98" r="5.5">' + A("cx", T, hx, t4) + A("cy", T, hy, t4) + '</circle>';
    s += '</g>';
    s += '<circle class="an-shoulder" cx="190" cy="103" r="4.5"/>';
    s += labelText("cadera", 104, 122, null, "an-text");
    s += labelText("axila", 190, 122, null, "an-text");
    s += '<text class="an-text" x="160" y="18" text-anchor="middle">la mano sube pegada al costado, como una cremallera</text>';
    return s + '</svg>';
  }

  var TECH_ANIM = {
    "Catch-up":        { svg: animCatchUp, caption: "Un brazo espera extendido delante hasta que el otro llega y lo toca; solo entonces empieza su brazada." },
    "Puño cerrado":    { svg: animFist, caption: "Con el puño cerrado solo trabaja el antebrazo. Al abrir la mano notas cuánto agarre ganas." },
    "6 patadas + 1 brazada": { svg: animSixKick, caption: "Seis patadas de lado con un brazo delante; al séptimo tiempo das una brazada y giras al otro lado." },
    "Brazada a un brazo": { svg: animOneArm, caption: "Nadas con un solo brazo mientras el otro queda quieto y extendido; luego cambias de brazo." },
    "Sculling":        { svg: animSculling, caption: "Las manos dibujan un ocho pequeño: salen hacia fuera y vuelven hacia dentro, con los codos altos." },
    "Arrastre de dedos": { svg: animFingerDrag, caption: "En el recobro el codo va alto y los dedos rozan la superficie, como arrastrándolos por el agua." },
    "Cremallera":      { svg: animZipper, caption: "En el recobro la mano sube pegada al costado, de la cadera a la axila, con el codo alto; luego se extiende y entra al agua." },
    "Patada lateral":  { svg: animSideKick, caption: "Cuerpo de lado, un brazo extendido y el otro pegado: patada continua y buena posición." },
    "Foco en agarre":  { svg: animGrip, caption: "Primero fijas la mano y el antebrazo; solo después tiras hacia atrás con el antebrazo vertical." },
    "Técnica de rotación de cadera": { svg: animRoll, caption: "Visto de frente: hombros y cadera giran juntos en cada brazada, en vez de nadar plano." },
    "Técnica de entrada de mano": { svg: animEntry, caption: "La mano entra a la altura del hombro (bien), no cruzando la línea central del cuerpo (mal)." },
    "Técnica de respiración": { svg: animBreath, caption: "Exhalas bajo el agua, giras la cabeza junto con el cuerpo e inhalas de lado sin levantarla." },
    "Deslizamiento":   { svg: animGlide, caption: "Tras el impulso avanzas sin dar brazada: cuanto más alargas, más metros ganas con cada brazada." },
    "Técnica limpia":  { svg: animClean, caption: "Antes de acelerar, el gesto va completo: agarre, rotación, patada y respiración en su sitio." },
    "Tracción potente": { svg: animTraction, caption: "Empujas el agua hacia atrás acelerando durante todo el tirón, hasta el final del recorrido." },
    "Ritmo umbral":    { svg: animThreshold, caption: "El ritmo más fuerte que aún puedes sostener: justo antes de pasar al esfuerzo máximo." },
    "Velocidad pura":  { svg: animSprint, caption: "Esfuerzo máximo en tramos cortos (25m) con descansos largos para recuperar entre repeticiones." },
    "Ritmo suave / moderado-constante": { svg: animSteady, caption: "Un ritmo cómodo y repetible: cada repetición con el mismo tiempo y sensación." },
    "Cambio de ritmo": { svg: animRhythm, caption: "Dentro de la misma serie se alternan 25m de técnica limpia (suave) y 25m de velocidad, sin parar en la pared." }
  };

  var TECH_GROUPS = [
    { name: "Ejercicios de técnica", terms: ["Catch-up", "Puño cerrado", "6 patadas + 1 brazada", "Brazada a un brazo", "Sculling", "Arrastre de dedos", "Cremallera", "Patada lateral"] },
    { name: "Gestos y posición", terms: ["Foco en agarre", "Técnica de rotación de cadera", "Técnica de entrada de mano", "Técnica de respiración", "Deslizamiento", "Técnica limpia"] },
    { name: "Intensidad y ritmo", terms: ["Tracción potente", "Ritmo umbral", "Velocidad pura", "Ritmo suave / moderado-constante", "Cambio de ritmo"] }
  ];
  // palabras con las que la gente puede buscar cada término
  var TECH_ALIASES = {
    "Catch-up": "catch up esperar sincronizar alcance un brazo",
    "Puño cerrado": "puño mano cerrada fist antebrazo",
    "6 patadas + 1 brazada": "seis patadas 6/1/6 de lado giro",
    "Brazada a un brazo": "un solo brazo unilateral",
    "Sculling": "remo apoyo manos ocho sentir agua",
    "Arrastre de dedos": "recobro codo alto dedos rozar agua",
    "Patada lateral": "batida costado de lado piernas",
    "Cremallera": "zipper recobro costado codo alto axila cadera",
    "Foco en agarre": "catch fijar mano antebrazo agarrar agua",
    "Técnica de rotación de cadera": "balanceo giro tronco hombros roll",
    "Técnica de entrada de mano": "entrar mano agua hombro cruzar",
    "Técnica de respiración": "respirar aire inhalar exhalar cabeza",
    "Deslizamiento": "glide impulso planear alargar brazada",
    "Técnica limpia": "gesto correcto control calidad",
    "Tracción potente": "fuerza tirón empuje potencia",
    "Ritmo umbral": "umbral lactato duro sostenible aeróbico anaeróbico",
    "Velocidad pura": "sprint máximo rápido esfuerzo",
    "Ritmo suave / moderado-constante": "suave moderado constante aeróbico cómodo",
    "Cambio de ritmo": "alternar tramos variar velocidad técnica"
  };
  var techQuery = "";
  function normText(s){ return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function pauseIfReducedMotion(root){
    try{
      if(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        root.querySelectorAll(".tech-anim").forEach(function(box){
          var sv = box.querySelector("svg");
          if(sv && sv.pauseAnimations){ sv.pauseAnimations(); box.classList.add("paused"); }
        });
      }
    }catch(e){}
  }

  function toggleAnim(box){
    var svg = box.querySelector("svg");
    if(!svg || !svg.pauseAnimations) return;
    var paused = box.classList.toggle("paused");
    if(paused) svg.pauseAnimations(); else svg.unpauseAnimations();
  }

  // la animación se dibuja solo al abrir el desplegable (así la pantalla va ligera)
  function techToggle(details){
    if(!details.open || details.getAttribute("data-ready")) return;
    var card = details.closest(".tech-card");
    var a = card && TECH_ANIM[card.getAttribute("data-term")];
    if(!a) return;
    details.querySelector(".tech-body").innerHTML =
      '<div class="tech-anim" onclick="window.csApp.toggleAnim(this)">' + a.svg() + '<span class="tech-pause">⏸ Pausado</span></div>' +
      '<p class="tech-caption">' + escapeHtml(a.caption) + '</p>';
    details.setAttribute("data-ready", "1");
    pauseIfReducedMotion(details);
  }

  function techSearch(value){
    techQuery = value || "";
    var words = normText(techQuery).split(/\s+/).filter(Boolean);
    var panel = document.getElementById("mainPanel");
    var visible = [];
    panel.querySelectorAll(".tech-card").forEach(function(card){
      var hay = card.getAttribute("data-search");
      var ok = words.every(function(w){ return hay.indexOf(w) !== -1; });
      card.hidden = !ok;
      if(ok) visible.push(card);
    });
    panel.querySelectorAll(".tech-group").forEach(function(g){
      g.hidden = !g.querySelector(".tech-card:not([hidden])");
    });
    var none = document.getElementById("techNone");
    if(none) none.hidden = visible.length > 0;
    // si solo queda un resultado, se abre su animación directamente
    if(visible.length === 1 && words.join("").length >= 3){
      var d = visible[0].querySelector("details");
      if(d && !d.open){ d.open = true; }
    }
  }

  // Sección de vídeos grabados en la piscina (de momento, solo el aviso de «Próximamente»)
  function renderVideos(main){
    document.getElementById("heroLabel").textContent = "Vídeos";
    document.getElementById("heroDistance").innerHTML = "— <sup>vídeos</sup>";
    document.getElementById("heroSub").textContent = "Grabaciones hechas en la piscina";
    main.innerHTML =
      '<div class="workout-header"><div><h2>Vídeos</h2><p class="meta">Grabaciones hechas en la piscina</p></div></div>'+
      '<div class="empty coming-soon"><div class="coming-icon" aria-hidden="true">🎬</div>'+
      '<h3>Próximamente</h3>'+
      '<p>Aquí aparecerán los vídeos grabados en la piscina para revisar la técnica.</p></div>';
  }

  function renderTechnique(main){
    document.getElementById("heroLabel").textContent = "Técnica";
    document.getElementById("heroDistance").innerHTML = Object.keys(TECH_ANIM).length + " <sup>términos</sup>";
    document.getElementById("heroSub").textContent = "Ejercicios y términos de los entrenos, con animación";

    var defs = {};
    GLOSSARY.forEach(function(g){ defs[g.term] = g.def; });
    var placed = {};
    var html = '<div class="workout-header"><div><h2>Técnica</h2><p class="meta">Busca un término y abre su animación</p></div></div>';
    html += '<input type="search" id="techSearch" class="tech-search" placeholder="Buscar un término o ejercicio…" value="' + escapeHtml(techQuery) + '" oninput="window.csApp.techSearch(this.value)" autocomplete="off">';
    function card(term){
      placed[term] = true;
      var a = TECH_ANIM[term];
      var search = normText(term + " " + defs[term] + " " + (TECH_ALIASES[term] || ""));
      return '<div class="tech-card" id="' + techSlug(term) + '" data-term="' + escapeHtml(term) + '" data-search="' + escapeHtml(search) + '">' +
        '<h3>' + escapeHtml(term) + '</h3><p class="tech-def">' + escapeHtml(defs[term] || "") + '</p>' +
        (a ? '<details class="tech-details" ontoggle="window.csApp.techToggle(this)"><summary>Ver animación</summary><div class="tech-body"></div></details>' : '') +
        '</div>';
    }
    TECH_GROUPS.forEach(function(g){
      var terms = g.terms.filter(function(t){ return defs[t]; });
      if(!terms.length) return;
      html += '<div class="tech-group"><h3 class="tech-sub">' + escapeHtml(g.name) + '</h3><div class="tech-cards">' + terms.map(card).join("") + '</div></div>';
    });
    var others = GLOSSARY.filter(function(g){ return !placed[g.term]; });
    if(others.length){
      html += '<div class="tech-group"><h3 class="tech-sub">Otros</h3><div class="tech-cards">' + others.map(function(g){ return card(g.term); }).join("") + '</div></div>';
    }
    html += '<p class="empty" id="techNone" hidden>No hay ningún término con esa búsqueda.</p>';
    main.innerHTML = html;
    if(techQuery) techSearch(techQuery);
  }

  function openTechnique(term){
    sidebarView = "tecnica";
    techQuery = "";
    renderList();
    renderMain();
    var el = document.getElementById(techSlug(term));
    if(el){
      var d = el.querySelector("details");
      if(d) d.open = true;
      if(el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("tech-highlight");
      setTimeout(function(){ el.classList.remove("tech-highlight"); }, 1800);
    }
  }

  // ---------- generador automático de entrenos ----------
  // Reglas propias (sin IA): reparte la distancia total en bloques según el
  // objetivo y usa solo el material marcado. Piscina de 25m o de 50m y
  // distancias múltiplos de 50m, con la suma exacta igual a la pedida.
  function r50(x){ return Math.round(x/50)*50; }
  function clampN(x, a, b){ return Math.max(a, Math.min(b, x)); }
  function shuffleArr(arr){
    var a = arr.slice();
    for(var i = a.length-1; i > 0; i--){ var j = Math.floor(Math.random()*(i+1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function hasAll(mat, needs){ return needs.every(function(n){ return mat.indexOf(n) !== -1; }); }

  function fmtSet(desc, reps, d, rest){
    var base = reps > 1 ? (reps + "x" + d + "m") : (d + "m");
    return base + " " + desc + ((rest && reps > 1) ? ", " + rest + "\" descanso" : "");
  }
  function chooseDist(v, p){
    var ok = v.dists.filter(function(d){ return p % d === 0 && p/d <= 16; });
    if(!ok.length) return null;
    var pref = ok.filter(function(d){ var r = p/d; return r >= 2 && r <= 8; });
    var pool = pref.length ? pref : ok;
    return pool[Math.floor(Math.random()*pool.length)];
  }
  // escribe p metros con una variante; si no cuadra, lo parte en dos tramos
  function emitVariant(v, p){
    if(p <= 0) return [];
    var d = chooseDist(v, p);
    if(d) return [{ v: v, d: d, reps: p/d }];
    for(var q = p - 50; q >= 50; q -= 50){
      var d2 = chooseDist(v, q);
      if(d2){
        var tail = emitVariant(v, p - q);
        if(tail) return [{ v: v, d: d2, reps: q/d2 }].concat(tail);
      }
    }
    return null;
  }
  var GENERIC_VARIANT = { needs: [], dists: [50, 100, 200], rest: "15", desc: "crol suave, técnica limpia" };
  // mejor encaje parcial: la mayor cantidad de metros que cuadra, y lo que sobra
  function emitBest(v, p){
    for(var q = p; q >= 50; q -= 50){
      var d = chooseDist(v, q);
      if(d) return { segs: [{ v: v, d: d, reps: q/d }], rest: p - q };
    }
    return null;
  }
  function placeBlock(variants, target, mat, maxSets, unit){
    unit = unit || 100;
    var elig = shuffleArr(variants.filter(function(v){ return hasAll(mat, v.needs); }));
    var n = Math.max(1, Math.min(maxSets, elig.length, Math.floor(target/100) || 1));
    var base = Math.max(unit, Math.round(target/n/unit)*unit);
    var used = {}, segs = [], leftover = 0, t;
    for(var k = 0; k < n; k++){
      var part = (k === n-1) ? target - base*(n-1) : base;
      if(part <= 0) continue;
      var done = false;
      for(t = 0; t < elig.length && !done; t++){
        if(used[t]) continue;
        var exact = emitVariant(elig[t], part);
        if(exact){ used[t] = true; segs = segs.concat(exact); done = true; }
      }
      for(t = 0; t < elig.length && !done; t++){
        if(used[t]) continue;
        var best = emitBest(elig[t], part);
        if(best){ used[t] = true; segs = segs.concat(best.segs); leftover += best.rest; done = true; }
      }
      if(!done) leftover += part;
    }
    if(leftover > 0){
      var tail = null;
      for(t = 0; t < elig.length && !tail; t++){ tail = emitVariant(elig[t], leftover); }
      if(!tail) tail = emitVariant(GENERIC_VARIANT, leftover) || [];
      segs = segs.concat(tail);
    }
    // une tramos iguales (misma serie y misma distancia) en una sola línea
    var merged = [];
    segs.forEach(function(s){
      var prev = merged.filter(function(m){ return m.v === s.v && m.d === s.d; })[0];
      if(prev) prev.reps += s.reps; else merged.push({ v: s.v, d: s.d, reps: s.reps });
    });
    return merged.map(function(s){ return fmtSet(s.v.desc, s.reps, s.d, s.v.rest); });
  }

  var GEN_TECH = {
    velocidad: [
      { needs: ["palas"], dists: [50,100], rest: "15", desc: "con palas, foco en agarre" },
      { needs: ["pullbuoy"], dists: [100,50], rest: "20", desc: "con pullbuoy, técnica de rotación de cadera" },
      { needs: [], dists: [25,50], rest: "15", desc: "crol, técnica de entrada de mano" },
      { needs: [], dists: [25,50], rest: "15", desc: "braza, técnica de brazada y patada, foco en deslizamiento" },
      { needs: ["aletas","palas"], dists: [25], rest: "45", desc: "aletas + palas combinadas, tracción potente" }
    ],
    resistencia: [
      { needs: ["palas"], dists: [50,100], rest: "15", desc: "con palas, foco en agarre" },
      { needs: ["pullbuoy"], dists: [100,50], rest: "20", desc: "con pullbuoy, técnica de rotación de cadera" },
      { needs: [], dists: [25,50], rest: "15", desc: "crol, técnica de entrada de mano" },
      { needs: [], dists: [25,50], rest: "15", desc: "braza, técnica de brazada y patada, foco en deslizamiento" }
    ],
    regeneracion: [
      { needs: ["aletas"], dists: [50,100], rest: "20", desc: "con aletas, deslizamiento, técnica limpia" },
      { needs: ["pullbuoy"], dists: [100,50], rest: "20", desc: "con pullbuoy, técnica de rotación de cadera" },
      { needs: [], dists: [25,50], rest: "15", desc: "espalda, técnica de brazada, foco en deslizamiento" },
      { needs: [], dists: [25,50], rest: "15", desc: "braza, técnica de brazada y patada, foco en deslizamiento" }
    ]
  };
  var GEN_MAIN = {
    umbral: [
      { needs: ["pullbuoy","palas"], dists: [100,150,200], rest: "15", desc: "con pullbuoy + palas, ritmo umbral" },
      { needs: ["palas"], dists: [100,200], rest: "20", desc: "con palas, ritmo umbral" },
      { needs: ["pullbuoy"], dists: [100,150], rest: "20", desc: "con pullbuoy, ritmo umbral" },
      { needs: [], dists: [100,200], rest: "20", desc: "crol, ritmo umbral" }
    ],
    sprint: [
      { needs: [], dists: [25,50], rest: "45", desc: "rápidos SIN material, velocidad pura" },
      { needs: [], dists: [25,50], rest: "45", desc: "rápidos, respiración cada 5 brazadas, velocidad pura" },
      { needs: ["aletas"], dists: [25,50], rest: "45", desc: "con aletas, velocidad pura" }
    ],
    resistencia: [
      { needs: ["pullbuoy","palas"], dists: [300,200,400,100], rest: "30", desc: "con pullbuoy + palas, ritmo moderado-constante" },
      { needs: ["pullbuoy"], dists: [300,200,400,100], rest: "25", desc: "con pullbuoy, ritmo moderado-constante" },
      { needs: ["aletas"], dists: [200,300,100], rest: "20", desc: "con aletas, ritmo moderado-constante" },
      { needs: [], dists: [200,300,400,100,50], rest: "25", desc: "crol, ritmo moderado-constante" }
    ],
    regeneracion: [
      { needs: ["pullbuoy"], dists: [200,100], rest: "20", desc: "con pullbuoy, ritmo suave-constante, respiración bilateral" },
      { needs: ["aletas"], dists: [100,200,50], rest: "20", desc: "con aletas, deslizamiento y técnica, ritmo suave-moderado" },
      { needs: [], dists: [100,200,50], rest: "20", desc: "crol suave, deslizamiento, respiración cada 3 brazadas" },
      { needs: [], dists: [50,100], rest: "20", desc: "espalda suave, deslizamiento, ritmo suave-constante" },
      { needs: [], dists: [50,100], rest: "20", desc: "braza suave, técnica de brazada y patada, foco en deslizamiento" }
    ]
  };
  var GEN_FINAL = {
    velocidad: [
      { needs: ["aletas"], dists: [100], rest: "20", desc: "aletas, con cambio de ritmo cada 25m: técnica limpia / velocidad" },
      { needs: [], dists: [100,50], rest: "20", desc: "crol, con cambio de ritmo cada 25m: técnica limpia / velocidad" }
    ],
    resistencia: [
      { needs: ["aletas"], dists: [150,100,50], rest: "20", desc: "aletas, ritmo suave-moderado, técnica limpia" },
      { needs: ["pullbuoy"], dists: [100,50], rest: "15", desc: "con pullbuoy, ritmo suave-constante, técnica de respiración" },
      { needs: [], dists: [100,50], rest: "15", desc: "crol, ritmo suave-moderado, técnica limpia" }
    ],
    regeneracion: [
      { needs: [], dists: [100], rest: "20", desc: "4 estilos (25m mariposa / 25m espalda / 25m braza / 25m crol), técnica limpia",
        p50: { dists: [200], desc: "4 estilos (50m mariposa / 50m espalda / 50m braza / 50m crol), técnica limpia" } },
      { needs: [], dists: [50,100], rest: "15", desc: "espalda y crol alternando 25m, deslizamiento" },
      { needs: ["pullbuoy"], dists: [100,50], rest: "15", desc: "con pullbuoy suave, técnica de respiración" }
    ]
  };

  // Plantillas adicionales para dar variedad. Los ejercicios técnicos usan los nombres exactos
  // del glosario (GLOSSARY) para que la app les asocie su explicación y su animación.
  GEN_TECH.velocidad.push(
    { needs: [], dists: [50,100], rest: "15", desc: "crol catch-up, foco en deslizamiento" },
    { needs: [], dists: [25,50], rest: "15", desc: "crol con puño cerrado, foco en agarre" },
    { needs: ["aletas"], dists: [50], rest: "15", desc: "con aletas, patada lateral, foco en deslizamiento" },
    { needs: [], dists: [50,100], rest: "20", desc: "crol, 6 patadas + 1 brazada, técnica de rotación de cadera" },
    { needs: [], dists: [25,50], rest: "15", desc: "crol brazada a un brazo, técnica de entrada de mano" }
  );
  GEN_TECH.resistencia.push(
    { needs: [], dists: [50,100], rest: "15", desc: "crol catch-up, foco en deslizamiento" },
    { needs: [], dists: [50,100], rest: "15", desc: "crol, arrastre de dedos, técnica de rotación de cadera" },
    { needs: [], dists: [50,100], rest: "15", desc: "crol cremallera, técnica de entrada de mano" },
    { needs: [], dists: [25,50], rest: "15", desc: "espalda, sculling, foco en deslizamiento" },
    { needs: ["aletas"], dists: [50], rest: "15", desc: "con aletas, patada lateral, técnica limpia" }
  );
  GEN_TECH.regeneracion.push(
    { needs: [], dists: [50,100], rest: "15", desc: "crol catch-up, técnica limpia" },
    { needs: [], dists: [25,50], rest: "15", desc: "crol con puño cerrado, foco en agarre" },
    { needs: [], dists: [50,100], rest: "20", desc: "crol, 6 patadas + 1 brazada, deslizamiento" },
    { needs: [], dists: [25,50], rest: "15", desc: "crol brazada a un brazo, técnica de entrada de mano" },
    { needs: ["aletas"], dists: [50], rest: "20", desc: "con aletas, patada lateral, técnica limpia" }
  );
  GEN_MAIN.umbral.push(
    { needs: ["aletas"], dists: [100,150], rest: "20", desc: "con aletas, ritmo umbral" },
    { needs: [], dists: [50,100,150], rest: "15", desc: "crol, ritmo umbral, respiración cada 3 brazadas" },
    { needs: [], dists: [100,200], rest: "20", desc: "alternando crol y espalda por series, ritmo umbral" },
    { needs: ["pullbuoy","palas"], dists: [200,100], rest: "20", desc: "con pullbuoy + palas, ritmo umbral, técnica limpia" }
  );
  GEN_MAIN.sprint.push(
    { needs: ["palas"], dists: [25,50], rest: "45", desc: "con palas, tracción potente, velocidad pura" },
    { needs: [], dists: [25,50], rest: "45", desc: "espalda rápida, velocidad pura" },
    { needs: [], dists: [50], rest: "30", desc: "crol, cambio de ritmo a mitad de largo, velocidad pura" }
  );
  GEN_MAIN.resistencia.push(
    { needs: [], dists: [200,300,400], rest: "20", desc: "alternando crol y espalda cada 100m, ritmo moderado-constante" },
    { needs: ["palas"], dists: [200,300,100], rest: "25", desc: "con palas, ritmo moderado-constante" },
    { needs: [], dists: [400,200,300], rest: "30", desc: "crol, ritmo suave-moderado, respiración bilateral" },
    { needs: ["pullbuoy"], dists: [200,400], rest: "20", desc: "con pullbuoy, respiración cada 5 brazadas, ritmo suave-moderado" }
  );
  GEN_MAIN.regeneracion.push(
    { needs: [], dists: [100,200], rest: "20", desc: "alternando crol y espalda por series, ritmo suave-constante" },
    { needs: ["palas"], dists: [100,50], rest: "20", desc: "con palas suaves, foco en agarre, ritmo suave-constante" },
    { needs: ["aletas"], dists: [100,200], rest: "20", desc: "con aletas, patada lateral, ritmo suave-constante" }
  );
  GEN_FINAL.velocidad.push(
    { needs: ["pullbuoy"], dists: [100,50], rest: "20", desc: "con pullbuoy, con cambio de ritmo cada 25m: técnica limpia / velocidad" },
    { needs: [], dists: [50], rest: "30", desc: "espalda rápida, velocidad pura" }
  );
  GEN_FINAL.resistencia.push(
    { needs: [], dists: [100,50], rest: "15", desc: "espalda, ritmo suave-moderado, deslizamiento" },
    { needs: ["palas"], dists: [100,50], rest: "15", desc: "con palas suaves, foco en agarre, ritmo suave-constante" },
    { needs: ["aletas"], dists: [100,50], rest: "15", desc: "con aletas, patada lateral, ritmo suave-constante" }
  );
  GEN_FINAL.regeneracion.push(
    { needs: [], dists: [100,50], rest: "15", desc: "crol suave, 6 patadas + 1 brazada, técnica limpia" },
    { needs: ["aletas"], dists: [100,50], rest: "15", desc: "con aletas, brazada a un brazo, técnica limpia" },
    { needs: [], dists: [100,50], rest: "15", desc: "espalda suave, catch-up, deslizamiento" }
  );

  // En piscina de 50m no se pueden nadar tramos de 25m: pasan a 50m, los cambios "cada 25m"
  // a "cada 50m" y el 4 estilos de 100m (25m cada uno) a 200m (50m cada uno).
  function adaptVariants(list, pool){
    if(pool !== 50) return list;
    return list.map(function(v){
      var dists = [];
      (v.p50 && v.p50.dists || v.dists).forEach(function(d){ var x = d === 25 ? 50 : d; if(dists.indexOf(x) === -1) dists.push(x); });
      var desc = (v.p50 && v.p50.desc) || String(v.desc).replace("cada 25m", "cada 50m").replace("alternando 25m", "alternando 50m");
      return Object.assign({}, v, { dists: dists, desc: desc });
    });
  }

  function generateWorkoutPlan(totalM, objective, mat, poolM){
    var pool = poolM === 50 ? 50 : 25;
    function av(list){ return adaptVariants(list, pool); }
    var D = clampN(r50(totalM), 600, 6000);
    var regen = objective === "regeneracion";
    var w = clampN(r50(D*0.17), 200, 600);
    var c = clampN(r50(D*(regen ? 0.12 : 0.09)), 100, 300);
    var t = D >= 800 ? r50(D*(objective === "velocidad" ? 0.22 : regen ? 0.15 : 0.18)) : 0;
    var f = D >= 1500 ? r50(D*0.13) : 0;
    var m = D - w - c - t - f;
    if(m % 100 !== 0){ c += 50; m -= 50; }   // la serie principal, siempre en múltiplos de 100m

    var blocks = [];

    // calentamiento
    var wa = Math.max(100, r50(w*0.55));
    var wb = w - wa;
    var warm = [wa + "m suave, estilo libre, respiración bilateral"];
    if(wb > 0){
      warm.push(mat.indexOf("aletas") !== -1
        ? wb + "m con aletas, piernas variando crol / espalda"
        : wb + "m suave alternando crol / espalda");
    }
    blocks.push({ name: "Calentamiento", lines: warm });

    if(t > 0){
      blocks.push({ name: mat.length ? "Bloque técnica + material" : "Bloque técnica",
                    lines: placeBlock(av(GEN_TECH[objective]), t, mat, 3) });
    }

    if(objective === "velocidad"){
      var u = m >= 500 ? Math.round(m*0.55/100)*100 : 0;
      var s = m - u;
      if(u > 0) blocks.push({ name: "Serie principal · umbral", lines: placeBlock(av(GEN_MAIN.umbral), u, mat, u >= 800 ? 2 : 1, 100) });
      blocks.push({ name: u > 0 ? "Serie principal · velocidad" : "Serie principal", lines: placeBlock(av(GEN_MAIN.sprint), s, mat, s >= 600 ? 2 : 1) });
    } else {
      blocks.push({ name: "Serie principal", lines: placeBlock(av(GEN_MAIN[objective]), m, mat, m >= 1000 ? 2 : (regen && m >= 600 ? 2 : 1), 100) });
    }

    if(f > 0){
      blocks.push({ name: "Bloque final", lines: placeBlock(av(GEN_FINAL[objective]), f, mat, 2) });
    }
    blocks.push({ name: "Vuelta a la calma", lines: [c + "m suave combinando estilos, sin material"] });

    var total = 0;
    var plan = [];
    blocks.forEach(function(b){
      var sum = 0;
      b.lines.forEach(function(l){ sum += itemDistance(l); });
      total += sum;
      plan.push("## " + b.name + " (" + sum + "m)");
      b.lines.forEach(function(l){ plan.push("- " + l); });
      plan.push("");
    });
    plan.push("Total: " + total + "m");

    var label = objective === "velocidad" ? "Velocidad" : (regen ? "Regeneración muscular" : "Resistencia");
    return { title: "Entreno " + label.toLowerCase(), plan: plan.join("\n"), total: total };
  }

  // "Nuevo entreno" pregunta primero si se hace a mano o automático (conserva la fecha del día pulsado)
  var pendingNewDate = null;
  function openNewWorkout(prefillDate){
    pendingNewDate = prefillDate || null;
    document.getElementById("newChoiceOverlay").classList.add("show");
  }
  function closeNewChoice(){
    document.getElementById("newChoiceOverlay").classList.remove("show");
  }
  function chooseManual(){
    closeNewChoice();
    openAddModal(pendingNewDate || undefined);
  }
  function chooseAuto(){
    closeNewChoice();
    openGenerator(pendingNewDate || undefined);
  }

  function openGenerator(prefillDate){
    document.getElementById("gDate").value = prefillDate || new Date().toISOString().slice(0,10);
    document.getElementById("genOverlay").classList.add("show");
  }
  function closeGenerator(){
    document.getElementById("genOverlay").classList.remove("show");
  }
  function runGenerator(){
    var dist = parseInt(document.getElementById("gDistance").value, 10);
    if(isNaN(dist) || dist < 600 || dist > 6000){ showToast("Indica una distancia entre 600 y 6000 m."); return; }
    var objective = document.getElementById("gObjective").value;
    var mat = [];
    if(document.getElementById("gMatAletas").checked) mat.push("aletas");
    if(document.getElementById("gMatPalas").checked) mat.push("palas");
    if(document.getElementById("gMatPullbuoy").checked) mat.push("pullbuoy");
    var date = document.getElementById("gDate").value || new Date().toISOString().slice(0,10);
    var pool = parseInt(document.getElementById("gPool").value, 10) === 50 ? 50 : 25;
    var res = generateWorkoutPlan(dist, objective, mat, pool);
    closeGenerator();
    openAddModal(date);
    document.getElementById("fTitle").value = res.title;
    document.getElementById("fPool").value = String(pool);
    document.getElementById("fPlan").value = res.plan;
    materialTouchedFlag = false;
    syncMaterialFromPlan();
    showToast("Entreno generado: revísalo y pulsa Guardar.");
  }


  window.csApp = {
    selectWorkout: selectWorkout,
    openAddModal: openAddModal,
    openEditModal: openEditModal,
    closeModal: closeModal,
    saveWorkout: saveWorkout,
    toggleTheme: toggleTheme,
    navWeek: navWeek,
    toggleCheckbox: toggleCheckbox,
    setHeartRate: setHeartRateById,
    resetProgress: resetProgressById,
    completeWorkout: completeWorkoutById,
    deleteWorkout: deleteWorkoutById,
    cancelDelete: cancelDelete,
    exportPdf: exportPdf,
    viewNewWorkout: viewNewWorkout,
    dismissNewBanner: dismissNewBanner,
    deleteComment: deleteComment,
    openTechnique: openTechnique,
    toggleAnim: toggleAnim,
    techToggle: techToggle,
    techSearch: techSearch,
    copyWorkoutText: copyWorkoutText,
    markMaterialTouched: markMaterialTouched,
    syncMaterialFromPlan: syncMaterialFromPlan,
    openNewWorkout: openNewWorkout,
    closeNewChoice: closeNewChoice,
    chooseManual: chooseManual,
    chooseAuto: chooseAuto,
    openGenerator: openGenerator,
    closeGenerator: closeGenerator,
    runGenerator: runGenerator,
    sharePdf: sharePdf,
    closePdfReady: closePdfReady,
    switchTab: switchTab,
    setMetricsPeriod: setMetricsPeriod,
    onTypeChange: onTypeChange,
    togglePastWorkouts: togglePastWorkouts,
    selectUser: selectUser,
    switchUser: switchUser
  };

  // ---------- acceso: código del club + nombre ----------
  var CLUB_KEY = "cst_club_v2";
  var EMOJIS = ["🦈","🐬","🦭","🐳","🐙","🐠","🦦","🐢","🦀","🐟","🦑","🐡"];
  var members = [];

  function emojiFor(m){
    if(m.emoji) return m.emoji;
    var h = 0, s = String(m.name || "");
    for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return EMOJIS[h % EMOJIS.length];
  }
  function $(id){ return document.getElementById(id); }
  function showStep(step){
    ["stepCode", "stepName", "stepPin", "stepLocal"].forEach(function(id){
      $(id).style.display = (id === step) ? "" : "none";
    });
    if(step === "stepCode") setTimeout(function(){ $("clubCodeInput").focus(); }, 50);
    if(step === "stepPin") setTimeout(function(){ $("pinInput").focus(); }, 50);
  }
  function setLoginError(msg){ $("loginError").textContent = msg || ""; }
  function setTitles(){
    var n = appName();
    $("loginTitle").textContent = n;
    $("appTitle").textContent = n;
    document.title = (n === "Lane Up") ? "Lane Up · Level up your lane" : n + " · Lane Up";
  }

  function buildLoginGrid(){
    var grid = $("loginGrid");
    grid.innerHTML = "";
    // lista ordenada alfabéticamente (sin tener en cuenta tildes ni mayúsculas)
    members.slice().sort(function(x, y){
      return String(x.name || "").localeCompare(String(y.name || ""), "es", { sensitivity: "base" });
    }).forEach(function(m){
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "login-btn";
      var e = document.createElement("span"); e.className = "login-emoji"; e.textContent = emojiFor(m);
      var n = document.createElement("span"); n.textContent = m.name;
      btn.appendChild(e); btn.appendChild(n);
      btn.addEventListener("click", function(){ enterAs(m.name); });
      grid.appendChild(btn);
    });
  }

  function useClub(code, c){
    clubCode = code;
    club = c;
    members = Array.isArray(c.members) ? c.members : [];
    setTitles();
    buildLoginGrid();
  }

  function showApp(){
    $("loginScreen").style.display = "none";
    $("appRoot").style.display = "block";
    var el = $("swimmerName");
    var m = members.filter(function(x){ return x.name === currentUser; })[0];
    if(el) el.textContent = (currentUser ? (m ? emojiFor(m) : "🏊") + " " : "") + (currentUser || "—");
    setTitles();
  }

  function selectUser(name){
    name = String(name || "").trim().slice(0, 30);
    if(!name) return;
    currentUser = name;
    try{ localStorage.setItem(USER_KEY, name); }catch(e){}
    showApp();
    initStore();
  }

  // ---------- PIN de cada nadador (lo reparte el administrador) ----------
  var PIN_PREFIX = "cst_pin_v1_";
  var pendingName = null;
  function pinKey(name){ return PIN_PREFIX + (club ? club.id : "x") + "_" + sanitizeUser(name); }
  function clearPins(){
    try{
      Object.keys(localStorage).filter(function(k){ return k.indexOf(PIN_PREFIX) === 0; })
        .forEach(function(k){ localStorage.removeItem(k); });
    }catch(e){}
  }
  var PIN_MESSAGES = {
    invalid_pin: "PIN incorrecto.",
    no_pin: "Este nadador aún no tiene PIN. Pídeselo al administrador.",
    locked: "Demasiados intentos. Espera 15 minutos o pídele al administrador que te desbloquee."
  };
  function askPin(name, msg){
    pendingName = name;
    $("pinWho").textContent = name;
    $("pinInput").value = "";
    showStep("stepPin");
    setLoginError(msg || "");
  }
  // Entrar como un nadador: en la nube hace falta su PIN (se recuerda en este dispositivo).
  function enterAs(name){
    if(!(window.Sync && Sync.enabled() && clubCode)){ selectUser(name); return; }
    var pin = null;
    try{ pin = localStorage.getItem(pinKey(name)); }catch(e){}
    if(pin){ currentPin = pin; selectUser(name); }
    else askPin(name);
  }
  async function submitPin(){
    var pin = $("pinInput").value.trim();
    if(!pin){ setLoginError("Escribe tu PIN."); return; }
    var btn = $("pinBtn");
    btn.disabled = true; setLoginError("");
    try{
      await Sync.login(clubCode, pendingName, pin);
      try{ localStorage.setItem(pinKey(pendingName), pin); }catch(e){}
      currentPin = pin;
      selectUser(pendingName);
    }catch(e){
      if(e && (e.code === "pin" || e.code === "locked")) setLoginError(PIN_MESSAGES[e.reason] || PIN_MESSAGES.invalid_pin);
      else if(e && e.code === "auth") setLoginError("Código de club no válido.");
      else setLoginError("No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.");
    }finally{
      btn.disabled = false;
    }
  }
  // El servidor rechazó el PIN guardado (lo cambió el administrador o se bloqueó): se vuelve a pedir.
  function pinRejected(e){
    clearPins();
    try{ localStorage.removeItem(USER_KEY); sessionStorage.setItem("cst_pin_msg", PIN_MESSAGES[e.reason] || PIN_MESSAGES.invalid_pin); }catch(_){}
    location.reload();
  }

  function switchUser(){
    clearPins();
    try{ localStorage.removeItem(USER_KEY); }catch(e){}
    location.reload();
  }

  function changeClub(){
    clearPins();
    try{ localStorage.removeItem(USER_KEY); localStorage.removeItem(CLUB_KEY); }catch(e){}
    location.reload();
  }

  async function submitClubCode(){
    var code = $("clubCodeInput").value.trim();
    if(!code){ setLoginError("Escribe el código de tu club."); return; }
    var btn = $("clubCodeBtn");
    btn.disabled = true; setLoginError("");
    try{
      var c = await Sync.joinClub(code);
      writeJson(CLUB_KEY, { code: code, club: c });
      useClub(code, c);
      showStep("stepName");
    }catch(e){
      setLoginError(e && e.code === "auth" ? "Código incorrecto." : "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.");
    }finally{
      btn.disabled = false;
    }
  }

  function submitLocalName(){
    var name = $("localNameInput").value.trim();
    if(!name){ setLoginError("Escribe tu nombre."); return; }
    selectUser(name);
  }

  window.csApp.changeClub = changeClub;

  // ---------- arranque ----------
  $("clubCodeBtn").addEventListener("click", submitClubCode);
  $("clubCodeInput").addEventListener("keydown", function(e){ if(e.key === "Enter") submitClubCode(); });
  $("localNameBtn").addEventListener("click", submitLocalName);
  $("localNameInput").addEventListener("keydown", function(e){ if(e.key === "Enter") submitLocalName(); });
  $("pinBtn").addEventListener("click", submitPin);
  $("pinInput").addEventListener("keydown", function(e){ if(e.key === "Enter") submitPin(); });
  $("pinBackBtn").addEventListener("click", function(){ setLoginError(""); showStep("stepName"); });
  $("changeClubBtn").addEventListener("click", changeClub);
  $("changeClubBtn2").addEventListener("click", changeClub);

  (function boot(){
    setTitles();
    var savedUser = null;
    try{ savedUser = localStorage.getItem(USER_KEY); }catch(e){}

    if(!(window.Sync && Sync.enabled())){
      // sin Supabase configurado: modo local, cada nadador escribe su nombre
      $("changeClubBtn2").style.display = "none";
      showStep("stepLocal");
      if(savedUser) selectUser(savedUser);
      return;
    }

    var saved = readJson(CLUB_KEY, null);
    if(saved && saved.code && saved.club){
      useClub(saved.code, saved.club);
      var known = members.some(function(m){ return m.name === savedUser; });
      if(savedUser && known) enterAs(savedUser); else showStep("stepName");
      var pinMsg = null;
      try{ pinMsg = sessionStorage.getItem("cst_pin_msg"); sessionStorage.removeItem("cst_pin_msg"); }catch(_){}
      if(pinMsg) setLoginError(pinMsg);
      // refresca nombre y lista de miembros del club sin bloquear el arranque
      Sync.joinClub(saved.code).then(function(c){
        writeJson(CLUB_KEY, { code: saved.code, club: c });
        club = c; members = Array.isArray(c.members) ? c.members : [];
        buildLoginGrid(); setTitles();
      }).catch(function(e){
        if(e && e.code === "auth"){
          try{ localStorage.removeItem(CLUB_KEY); }catch(_){}
          setSyncStatus("auth");
        }
      });
    } else {
      showStep("stepCode");
    }
  })();
})();
