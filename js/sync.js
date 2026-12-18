// Cliente mínimo de Supabase: solo llama a funciones RPC (ver supabase/schema.sql).
// No hay librerías ni sesión: el acceso se controla con el código del club, que el
// servidor comprueba en cada llamada.
(function(){
  "use strict";
  var C = window.APP_CONFIG || {};

  function enabled(){ return !!(C.supabaseUrl && C.supabaseAnonKey); }

  async function rpc(fn, body){
    var res;
    try{
      res = await fetch(C.supabaseUrl.replace(/\/+$/, "") + "/rest/v1/rpc/" + fn, {
        method: "POST",
        headers: { "apikey": C.supabaseAnonKey, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    }catch(e){
      var net = new Error("network"); net.code = "network"; throw net;
    }
    var text = await res.text();
    if(!res.ok){
      var err = new Error("rpc " + fn + " " + res.status + ": " + text.slice(0, 200));
      err.code = /invalid_club_code/.test(text) ? "auth" : "http";
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  // Las funciones con PIN no lanzan error si el PIN falla (para que el servidor cuente los
  // intentos): devuelven { status }. Aquí se convierte en un error con code "pin" o "locked".
  function check(r){
    var st = r && r.status;
    if(st === "ok" || st === "admin") return r;
    var e = new Error("access " + st);
    e.code = (st === "locked") ? "locked" : "pin";
    e.reason = st;
    throw e;
  }

  window.Sync = {
    enabled: enabled,
    joinClub: function(code){
      return rpc("join_club", { p_code: code });
    },
    // devuelve "ok" o "admin"; lanza error con code "pin" / "locked" si el PIN no vale
    login: async function(code, member, pin){
      return check(await rpc("login_member", { p_code: code, p_member: member, p_pin: pin })).status;
    },
    pull: async function(code, member, pin){
      var r = check(await rpc("pull_member", { p_code: code, p_member: member, p_pin: pin }));
      return r.rows || [];
    },
    // comentarios del club cambiados desde "since" (ISO; null = todos): { rows, admin }
    pullComments: async function(code, member, pin, since){
      var r = check(await rpc("pull_comments", { p_code: code, p_member: member, p_pin: pin, p_since: since || null }));
      return { rows: r.rows || [], admin: r.status === "admin" };
    },
    postComment: async function(code, member, pin, workoutId, body){
      return check(await rpc("post_comment", { p_code: code, p_member: member, p_pin: pin, p_workout_id: workoutId, p_body: body })).row;
    },
    deleteComment: async function(code, member, pin, id){
      await check(await rpc("delete_comment", { p_code: code, p_member: member, p_pin: pin, p_id: id }));
    },
    push: async function(code, member, pin, workoutId, data, deleted, ts){
      check(await rpc("push_member", {
        p_code: code, p_member: member, p_pin: pin, p_workout_id: workoutId,
        p_data: data, p_deleted: !!deleted, p_updated_at: new Date(ts).toISOString()
      }));
    }
  };
})();
