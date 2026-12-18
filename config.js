// Configuración de la app. Estos valores son públicos (viajan al navegador):
// la clave "anon"/"publishable" de Supabase está pensada para ello. La seguridad la
// da el código del club, que se valida en el servidor (ver supabase/schema.sql).
//
// Si supabaseUrl y supabaseAnonKey están vacíos, la app funciona en modo local:
// cada nadador guarda sus datos solo en su navegador, sin sincronización.
window.APP_CONFIG = {
  appName: "Lane Up",           // se sustituye por el nombre del club al entrar
  venue: "",                   // opcional: instalación que aparece en la cabecera impresa
  supabaseUrl: "https://gwqxfrivhbgsqkwvytjc.supabase.co",
  supabaseAnonKey: "sb_publishable_5qhQD2IMCPRowukS_qBk-A_HpttpS-k"  // clave pública (anon o publishable)
};
