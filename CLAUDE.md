# musica-iphone

Reproductor de música **privado, solo para escuchar**, pensado para el **iPhone** (PWA). Las canciones están en una carpeta privada de Google Drive; esta web (GitHub Pages) solo contiene el reproductor, nunca música ni datos personales. Sin borrar, capturar ni etiquetar: eso se queda en el PC (`tablet-audio`).

Lee `SPEC.md` antes de escribir código. Decisiones y dudas → `NOTAS.md`. Ideas → `IDEAS.md`.

## Comandos (comprobados)
- Instalar: `npm install` (solo hace falta para el e2e: `npm i -D playwright` y `npx playwright install chromium`)
- Ejecutar en local: `npm run serve` → http://localhost:8780 (modo demo con `?demo=1`, sin Google ni Drive)
- Tests: `npm test`
- Linter: `npm run lint` (sintaxis de todos los .js y comprobaciones del proyecto)
- Build: `npm run build` (valida y estampa la versión del service worker; es una web estática, no hay compilación)
- Todo junto: `npm run check`
- E2E móvil (Playwright): `npm run e2e`
- Sincronizar música (en el PC): `py -3.13 tools/sync.py --dry-run` y luego sin `--dry-run`

## Stack
Web estática: HTML + CSS + JS sin frameworks ni bundler (módulos ES). Node ≥ 20 para tests/serve. Python 3.13 (mutagen) para `tools/sync.py`. Hosting: GitHub Pages. Almacenamiento: Google Drive (OAuth con Google Identity Services, alcance `drive.readonly`).

## Convenciones
- Código en inglés, textos de interfaz y documentos en español.
- Diseño **móvil primero** (iPhone, 390×844, zonas seguras `env(safe-area-inset-*)`, objetivos táctiles ≥ 44 px).
- La lógica pura (filtros, mezcla, cola) vive en `js/logic.js` y se prueba con `node:test`; la interfaz no contiene reglas de negocio.
- Nunca guardar claves, tokens ni nombres de canciones en el repositorio. El Client ID de Google es público por diseño y va en `js/config.js`.
- Nada de música, `library.json` ni carátulas en git (están en Drive).

## Reglas fijas del flujo de trabajo
- Trabaja **siempre en una rama nueva**, nunca directamente en `main`.
- Commits pequeños con mensajes claros.
- Nunca des una tarea por terminada sin ejecutar tests, linter y build, y sin que pasen.
- **No me hagas preguntas durante un ciclo**: si dudas, decide y anótalo en `NOTAS.md`.
- Tope de **5 iteraciones por ciclo**; si no converge, para y resume qué falla.
- No implementes mejoras que no estén aprobadas en `SPEC.md`; las ideas nuevas van a `IDEAS.md`.
- Pruebas silenciosas en el PC: nunca reproducir audio real con volumen (en Playwright, audio silenciado).
- No toques nada fuera de este proyecto salvo `tools/sync.py` leyendo `Música\Canciones` (solo lectura) y escribiendo en la carpeta de Drive.
- No crear cuentas, claves ni publicar en público sin permiso explícito del usuario.
