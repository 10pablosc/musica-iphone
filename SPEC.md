# SPEC — musica-iphone

> **Borrador para revisar.** Deducido del reproductor del PC (`tablet-audio/pc/music`) y de lo pedido por el usuario. Nada fuera de este documento se implementa sin aprobación.

## Qué es
Reproductor web (PWA) para iPhone que reproduce, en modo aleatorio y con filtros, las canciones de una carpeta **privada** de Google Drive. Solo escucha.

## Alcance aprobado (v1)
1. **Inicio de sesión con Google** (GIS, `drive.readonly`). Sin sesión no se ve nada de la música.
2. **Biblioteca**: lista de canciones (título, artista, año, género, categorías) leída de `library.json` en Drive; los ficheros se localizan listando la carpeta de Drive por nombre.
3. **Reproducción** de MP3 desde Drive descargando la canción como blob (el audio de iOS no admite cabeceras de autorización) y descargando la siguiente por adelantado; reproducir/pausar, siguiente, anterior, barra de progreso con arrastre, tiempo.
4. **Aleatorio sin repetir** (bolsa) respetando el filtro; anterior vuelve a la historia.
5. **Filtros acumulados** como en el PC: categorías (Tranquilas, En español, …) Y épocas Y géneros; artistas desactivables. Vacío = todos.
6. **Pantalla de iPhone**: pestañas inferiores (Inicio, Buscar, Biblioteca), mini-reproductor, reproductor a pantalla completa con carátula grande y degradado del color de la carátula, listas por categoría/época/género, buscador.
7. **Controles de bloqueo / pantalla de inicio**: Media Session (título, artista, carátula, play/pausa/siguiente/anterior).
8. **Instalable** en la pantalla de inicio (manifest + iconos + service worker para cargar la app sin conexión; la música no se guarda sin conexión en v1).
9. **Modo demo** (`?demo=1`) con canciones falsas generadas en el navegador, para pruebas y capturas sin Google.
10. **`tools/sync.py`** en el PC: copia unidireccional `Música\Canciones` → carpeta de Drive (nunca modifica el original), genera `library.json` y miniaturas de carátula (en `covers/`).

## Fuera de alcance (explícito)
Borrar, capturar, etiquetar/asignar categorías, descargar sin conexión, subir música desde el móvil, cuentas de varios usuarios.

## Criterios de aceptación (comprobables)
- **A1** `npm test` pasa: mezcla sin repetir hasta agotar la bolsa; filtros acumulados (categoría ∧ época ∧ género, artistas apagados); época por año (`<1990`, 90s, 2000–2009, 2010–2017, 2018+, sin año); `anterior` vuelve a la canción previa.
- **A2** `npm run lint` y `npm run build` pasan.
- **A3** E2E en viewport 390×844 con `?demo=1`: se ve la pantalla de inicio, tocar una canción abre el mini-reproductor, tocar el mini abre el reproductor completo, siguiente cambia de título, el filtro reduce la lista y el contador, buscar "xyz" sin resultados muestra mensaje, sin scroll horizontal, y ningún botón de borrar/capturar/etiquetar existe en el DOM.
- **A4** Ningún elemento táctil < 44 px de alto en la barra inferior y los controles del reproductor.
- **A5** Sin sesión de Google (no demo): solo se muestra la pantalla de acceso, ninguna petición a Drive.
- **A6** `tools/sync.py --dry-run` informa de cuántas canciones copiaría y no escribe nada; sin `--dry-run` copia solo lo que falta o cambió y genera `library.json` válido.
- **A7** Ningún `.mp3`, `library.json` ni imagen de carátula de música está versionado en git.

## Limitaciones conocidas (se avisan al usuario)
- En iOS, las sesiones de Google (token de ~1 h) pueden pedir volver a entrar; con la app OAuth en «prueba», el permiso caduca a los 7 días.
- La reproducción en segundo plano / pantalla bloqueada de una PWA en iOS no se ha verificado hasta probarla en el iPhone real.
