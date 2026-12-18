# Lane Up — instrucciones para Claude

Lema: **Level up your lane**.

App de entrenos de natación para un club. Estática (HTML/CSS/JS sin build) + Supabase. Mira `README.md` para la arquitectura.

## Tarea semanal: generar los entrenos del viernes, del sábado y del domingo

Cuando el usuario pida "los entrenos de la semana" (o similar), genera **tres entrenos** (viernes, sábado y domingo) y cárgalos en `data/workouts.json`.

### Qué hacer, paso a paso
1. Lee los últimos entrenos de `data/workouts.json` para **no repetir** lo reciente: títulos, ejercicios técnicos, estilos y estructura de las 3-4 últimas semanas (ver «Variedad» más abajo).
2. Calcula las fechas del **viernes**, del **sábado** y del **domingo** de la semana que pida el usuario (si no dice cuál, la próxima que no tenga entrenos). Comprueba el día de la semana, no lo supongas.
3. Escribe cada plan en un fichero de texto temporal (fuera de `data/`) con el formato de abajo.
4. Cárgalo con el script, que valida y calcula `total` y `material`:
   ```
   node tools/add-workout.mjs --date AAAA-MM-DD --title "Título" --plan ruta/plan.txt
   ```
5. Si el script avisa de que el total no cuadra, **corrige el plan** y vuelve a cargarlo (con `--replace --id <id>` si ya se había añadido). No dejes avisos del entreno nuevo.
6. Ejecuta `node tools/add-workout.mjs --check`. Los avisos de entrenos antiguos (p. ej. el de 2026-10-02) son conocidos; no los toques.
7. Muestra al usuario el resumen de los tres entrenos (título, fecha, metros, material) y **pídele que revise antes de publicar**. Dile que haga `git add data/workouts.json`, `git commit` y `git push`. No hagas push tú.

### Convención observada (confírmala con el usuario si dudas)
- **Viernes: intensidad.** Umbral, velocidad pura, cambios de ritmo, pirámides y trenes de 100.
- **Sábado: mixto (volumen + intensidad).** Una parte de volumen (serie larga a ritmo moderado-constante o aeróbico) y otra de intensidad (cambios de ritmo, series de 50-100 m rápidas, pirámides cortas). Que ninguna de las dos parte domine: reparte los metros de la serie principal entre ambas.
- **Domingo: volumen.** Series largas a ritmo suave-constante o moderado-constante, resistencia aeróbica, técnica.
- Piscina de **25 m**. Total habitual entre **2.100 y 3.000 m** (lo normal, 2.200–2.500).
- Lenguaje en español, tono práctico, sin florituras.
- Alterna cada semana los ejercicios técnicos (catch-up, puño cerrado, 6 patadas + 1 brazada, a un brazo, sculling, arrastre de dedos, cremallera, patada lateral, etc.). Cada término debe estar escrito igual que en el glosario de `js/app.js` (`GLOSSARY`) para que la app le asocie su explicación y su animación.
- De vez en cuando, un bloque con **apnea** (en los últimos entrenos son 4x25m con aletas), siempre con la frase "con un compañero vigilando" y nadando suave, sin forzar.

### Variedad (los tres entrenos)
- **Ejercicios variados y sin repetir entre semanas.** No uses en la semana nueva los ejercicios técnicos de las 3-4 semanas anteriores si hay alternativas en el glosario. Tampoco repitas el mismo ejercicio entre el viernes, el sábado y el domingo de una misma semana.
- **Alguna semana, mezcla estilos.** De vez en cuando (no todas las semanas) haz que la serie principal o un bloque combine estilos: crol + espalda, 4 estilos, estilos por series o 25 m de cada uno. Mira antes qué semanas recientes ya los mezclaron para no encadenarlas. Los términos de otros estilos también deben coincidir con el glosario.
- Varía además la estructura (pirámides, series descendentes, trenes, escaleras), no solo los ejercicios.

### Formato del plan
```
## Calentamiento (400m)
- 200m suave, estilo libre, respiración bilateral
- 4x50m con aletas, patada continua, 10" descanso

## Bloque técnica + material (500m)
- 4x50m crol catch-up, foco en deslizamiento, 15" descanso
→ 50m nado muy suave, soltar músculos

## Serie principal (800m)
- 4x100m con pullbuoy + palas, ritmo umbral, 15" descanso

## Vuelta a la calma (200m)
- 200m suave combinando crol y espalda, sin material

Total: 2250m
```
- Cada bloque empieza por `## Nombre (Nm)`. Estructura habitual: Calentamiento · Bloque técnica + material · Serie principal · Bloque final · Vuelta a la calma.
- Una serie por línea, con `-`. Descansos escritos `15" descanso`. Series sin material: "SIN material".
- Las recuperaciones suaves van con `→` y **cuentan para el total**.
- `Total: Nm` al final. Debe ser exactamente la suma de **todas** las series, recuperaciones incluidas. El script lo comprueba.
- Material: escribe "aletas", "palas" y "pullbuoy" tal cual; la app los detecta del texto. "sin aletas" no cuenta como aletas.

## Corregir un entreno ya publicado
Usa `--replace --id <id>` con el plan corregido: el script sube el `rev`, y así los nadadores reciben la versión nueva una vez y conservan lo marcado en los bloques que no cambian. No cambies nunca un `id` publicado.

## Reglas del proyecto
- **Nunca** escribas ni subas el código del club, los PIN de los nadadores, la contraseña de administración, claves `service_role`/`secret`, ni contraseñas. `config.js` solo lleva la URL y la clave pública de Supabase.
- No edites a mano `data/workouts.json` si puedes usar el script (evita errores de formato).
- Tras tocar `js/app.js` o `js/sync.js`, ejecuta `npm test` (necesita Edge o Chrome).
- Los nombres de los nadadores no están en el repositorio: viven en la tabla `clubs` de Supabase.
