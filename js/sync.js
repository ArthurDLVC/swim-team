// Cliente mínimo de Supabase: solo llama a tres funciones RPC (ver supabase/schema.sql).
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

  window.Sync = {
    enabled: enabled,
    joinClub: function(code){
      return rpc("join_club", { p_code: code });
    },
    pull: function(code, member){
      return rpc("pull_member", { p_code: code, p_member: member });
    },
    push: function(code, member, workoutId, data, deleted, ts){
      return rpc("push_member", {
        p_code: code, p_member: member, p_workout_id: workoutId,
        p_data: data, p_deleted: !!deleted, p_updated_at: new Date(ts).toISOString()
      });
    }
  };
})();
