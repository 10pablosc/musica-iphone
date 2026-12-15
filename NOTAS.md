# NOTAS — decisiones tomadas sin preguntar

- 2026-12-15: El flujo de trabajo (CLAUDE.md, agentes, comandos) se aplica a este proyecto nuevo y no a `tablet-audio` (no es repo git) ni a `youtube learn` (tiene otro CLAUDE.md que no se toca).
- 2026-12-15: Repositorio nuevo con una confirmación inicial vacía para poder volver atrás. Al ser proyecto nuevo, los tests unitarios se escriben junto al código.
- 2026-12-15: La web no tiene compilación; «build» valida el proyecto y estampa la versión del service worker.
- 2026-12-15: Los ficheros se localizan listando la carpeta de Drive por nombre (el cliente de Drive para escritorio no da IDs), por eso `library.json` va por nombre de archivo.
- 2026-12-15: Alcance `drive.readonly` (restringido): la app Google quedará «en prueba» con el propio usuario como probador.
- 2026-12-15: El audio se descarga entero (blob) con el token y se reproduce desde memoria; <audio> no puede enviar cabeceras Authorization y MSE no es fiable en iOS. Se precarga la siguiente canción.
