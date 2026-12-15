# NOTAS — decisiones tomadas sin preguntar

- 2026-12-15: El flujo de trabajo (CLAUDE.md, agentes, comandos) se aplica a este proyecto nuevo y no a `tablet-audio` (no es repo git) ni a `youtube learn` (tiene otro CLAUDE.md que no se toca).
- 2026-12-15: Repositorio nuevo con una confirmación inicial vacía para poder volver atrás. Al ser proyecto nuevo, los tests unitarios se escriben junto al código.
- 2026-12-15: La web no tiene compilación; «build» valida el proyecto y estampa la versión del service worker.
- 2026-12-15: Los ficheros se localizan listando la carpeta de Drive por nombre (el cliente de Drive para escritorio no da IDs), por eso `library.json` va por nombre de archivo.
- 2026-12-15: Alcance `drive.readonly` (restringido): la app Google quedará «en prueba» con el propio usuario como probador.
- 2026-12-15: El audio se descarga entero (blob) con el token y se reproduce desde memoria; <audio> no puede enviar cabeceras Authorization y MSE no es fiable en iOS. Se precarga la siguiente canción.
- 2026-12-15 (/revisar, primera pasada): corregidos puntos 1, 2, 3, 4, 5, 6 (descargas duplicadas), 7, 9, 11, 12 (validación de library.json) y 13 de la revisión. NO aplicados: 8 (CSP: hay que probarla con el login real de Google antes de activarla; riesgo de romper el inicio de sesión), 10 (gestión de foco/aria de hojas y reproductor completo), 14 (detalles menores: scrubber táctil, barajado Fisher-Yates), 15 (tests de sync.py y de search con caracteres raros), cancelación de descargas con AbortController y límite de concurrencia de carátulas, botón de cerrar sesión. Se harán en una segunda pasada si se aprueba.
- 2026-12-15 (/probar, primera pasada): qa-humano no encontró fallos graves. Corregidos: filtro guardado obsoleto (épocas/géneros/artistas) y plural de «artista apagado». No corregido: «ñ» se normaliza a «n» en la búsqueda (decisión: buscar sin acentos es más útil en el móvil). Sus scripts manuales están en tests/qa-manual (no se ejecutan con npm run e2e).
