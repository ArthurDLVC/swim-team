# Lane Up

**Level up your lane.**

App web de entrenos de natación para clubes. Los miembros entran con el **código del club**, su **nombre** y su **PIN**, ven todos los entrenos del club, marcan su progreso serie a serie y anotan su frecuencia cardíaca. El progreso se sincroniza en la nube, así que no se pierde si se limpia el navegador ni al cambiar de dispositivo.

Cada entreno tiene un **hilo de comentarios** para que los nadadores compartan sus impresiones (solo texto, máximo 400 caracteres, 20 por entreno y nadador y 10 cada 10 minutos; cada uno borra los suyos y el administrador cualquiera). Se bajan con el mismo ciclo de sincronización de 60 s, sin consultas propias.

Incluye: calendario semanal, métricas, generador automático de entrenos, glosario técnico con animaciones, modo oscuro y exportación a PDF.

**Coste: 0 €/mes** con GitHub Pages (o Cloudflare Pages) y el plan gratuito de Supabase.

## Cómo funciona

| Pieza | Dónde vive |
|---|---|
| La app (HTML/CSS/JS, sin build ni framework) | GitHub Pages / Cloudflare Pages |
| Entrenos del club | `data/workouts.json` (los editas y haces commit) |
| Progreso, FC y entrenos propios de cada nadador | Supabase (Postgres) + copia en `localStorage` |
| Acceso | Código del club + nombre + **PIN del nadador** (todo se valida en el servidor) |

- La app funciona **sin conexión**: guarda en el dispositivo y sube los cambios cuando vuelve la red.
- Si dos dispositivos cambian el mismo entreno, **gana el cambio más reciente**.
- Sin Supabase configurado, la app funciona en **modo local**: cada nadador escribe su nombre y sus datos se quedan en su navegador.

## Puesta en marcha

### 1. Probarla en local

```
node serve.mjs
```

Abre http://localhost:8080. Sin configurar nada arranca en modo local.

### 2. Crear la base de datos (Supabase, plan gratuito)

1. Crea un proyecto en https://supabase.com.
2. Abre **SQL Editor**, pega todo `supabase/schema.sql` y ejecútalo.
3. Crea tu club ejecutando (cambia nombre, código y miembros):

   ```sql
   insert into public.clubs (name, code_hash, members) values (
     'Mi club de natación',
     encode(extensions.digest(lower(trim('CAMBIA-ESTE-CODIGO-LARGO')), 'sha256'), 'hex'),
     '[{"name":"Ana","emoji":"🦈"},{"name":"Luis"}]'::jsonb
   );
   ```

   `emoji` es opcional. Para añadir un miembro más tarde, mira el final de `schema.sql`.
4. En **Project Settings → API** copia la *Project URL* y la clave pública (*anon* o *publishable*).

### 3. Contraseña de administración y PIN de los nadadores

Cada nadador entra con un PIN que reparte el administrador, y la **contraseña de administración** te abre a cualquier nadador. Ejecútalo en el SQL Editor (cambia el nombre del club):

```sql
-- tu contraseña de administración (10+ caracteres, solo tuya)
select public.admin_set_password('Mi club de natación', 'UNA-CONTRASEÑA-LARGA-TUYA');

-- PIN de 4 cifras para cada nadador que no tenga; devuelve una tabla para repartirlos
select * from public.admin_generar_pins('Mi club de natación');
```

- Anota la tabla: los PIN no se pueden volver a consultar, solo cambiar con `admin_set_pin('Mi club de natación', 'Ana', '4821')` (que además desbloquea al nadador).
- Tras 5 PIN fallidos seguidos, el nadador se bloquea 15 minutos. El administrador entra igualmente.
- Al añadir un miembro nuevo, dale PIN con `admin_set_pin` o `admin_generar_pins`. Sin PIN no puede entrar.
- Los PIN y la contraseña se guardan solo como hash. **No los escribas nunca en el repositorio.**
- Al actualizar `schema.sql` en una base de datos ya creada, vuelve a ejecutarlo entero: conserva los datos. Hazlo y asigna los PIN justo antes de publicar la versión nueva de la app.

### 4. Configurar la app

Edita `config.js`:

```js
window.APP_CONFIG = {
  appName: "Lane Up",
  venue: "",                                   // opcional, sale en la cabecera impresa
  supabaseUrl: "https://TU-PROYECTO.supabase.co",
  supabaseAnonKey: "tu-clave-publica"
};
```

La clave *anon/publishable* es pública por diseño. **No pongas nunca la clave `service_role`.**

### 5. Publicarla

Sube el repositorio a GitHub y activa **Settings → Pages** (rama `main`, carpeta raíz). Comparte con el club la URL y el código.

## Añadir entrenos

Lo más cómodo es el script: escribe el plan en un fichero de texto (`## Bloque`, `- serie`, `→ recuperación`, `Total: Nm`) y ejecuta

```
node tools/add-workout.mjs --date 2026-12-18 --title "Series de umbral" --plan plan.txt
node tools/add-workout.mjs --id wk-2026-12-18 --plan plan-corregido.txt --replace   # corrige y sube el rev
node tools/add-workout.mjs --check                                                  # valida todo el fichero
```

Calcula el `total`, detecta el material, genera el `id`, avisa si los metros no cuadran y no guarda nada si hay errores. Si usas Claude Code dentro de este repositorio, `CLAUDE.md` le explica cómo generar los dos entrenos semanales con este script.

También puedes editar `data/workouts.json` a mano. Cada entreno tiene esta forma:

```json
{
  "id": "wk-2026-12-18",
  "title": "Series de umbral",
  "date": "2026-12-18",
  "pool": "25",
  "total": 2400,
  "rev": 1,
  "material": ["aletas", "palas"],
  "progress": {},
  "blocks": [
    { "header": "Calentamiento (400m)",
      "items": [ { "text": "200m suave, estilo libre", "type": "normal" },
                 { "text": "50m nado muy suave", "type": "recovery" } ] }
  ]
}
```

- `id` debe ser único y no cambiar nunca una vez publicado.
- Si corriges un entreno ya publicado, **sube su `rev`**: quien lo tenga recibe la versión nueva una vez y conserva lo marcado en los bloques que no cambian.
- Cada nadador puede además crear sus propios entrenos desde la app (botón *Nuevo entreno* o *Generar entreno automático*); esos solo los ve él.

## Seguridad y límites (léelo antes de compartir el enlace)

- **El código del club es la única barrera.** Quien lo tenga puede leer y escribir los datos de cualquier miembro de ese club. Es adecuado para un grupo de amigos; no para datos sensibles. Usa un código largo (12+ caracteres) para que no se pueda adivinar.
- Las tablas no son accesibles directamente: todo pasa por tres funciones de `schema.sql` que comprueban el código, el miembro y límites de tamaño (100 KB por entreno, 500 entrenos por nadador).
- El código del club se guarda en el navegador de cada miembro para no pedirlo cada vez.
- **Plan gratuito de Supabase:** pausa los proyectos tras 1 semana sin actividad (se reactiva desde el panel; con uso semanal no ocurre), 500 MB de base de datos y sin copias de seguridad automáticas.
- No hay fotos: se eliminaron para no agotar el almacenamiento gratuito.

## Pruebas

```
npm test
```

Usa Edge o Chrome en modo headless (`BROWSER_PATH=...` si no está en la ruta por defecto de Windows) y un Supabase simulado. Comprueba, entre otras cosas: código incorrecto, restauración del progreso tras limpiar el navegador, trabajo sin conexión, cambios concurrentes, modo local y que las pestañas principales rendericen.

## Estructura

```
index.html            marcado y pantalla de acceso
config.js             configuración pública
css/styles.css        estilos
js/app.js             lógica de la app
js/sync.js            cliente de Supabase (solo fetch)
js/error-handler.js   aviso visible de errores de JS
data/workouts.json    entrenos del club
supabase/schema.sql   tablas y funciones del servidor
tools/add-workout.mjs añade, corrige y valida entrenos
CLAUDE.md             instrucciones para generar entrenos con Claude Code
tests/e2e.mjs         prueba extremo a extremo
serve.mjs             servidor estático de desarrollo
```

## Licencia

Pendiente de elegir antes de publicar el repositorio.
