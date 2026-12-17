# NOTAS — decisiones tomadas sin preguntar

- 2026-12-15: El flujo de trabajo (CLAUDE.md, agentes, comandos) se aplica a este proyecto nuevo y no a `tablet-audio` (no es repo git) ni a `youtube learn` (tiene otro CLAUDE.md que no se toca).
- 2026-12-15: Repositorio nuevo con una confirmación inicial vacía para poder volver atrás. Al ser proyecto nuevo, los tests unitarios se escriben junto al código.
- 2026-12-15: La web no tiene compilación; «build» valida el proyecto y estampa la versión del service worker.
- 2026-12-15: Los ficheros se localizan listando la carpeta de Drive por nombre (el cliente de Drive para escritorio no da IDs), por eso `library.json` va por nombre de archivo.
- 2026-12-15: Alcance `drive.readonly` (restringido): la app Google se publica «En producción» (sin verificar, solo para uso personal) y NO «en prueba»: en modo prueba el permiso caduca a los 7 días y el usuario no quiere repetir el alta cada semana. Coste: aviso de «app no verificada» una vez (Avanzado → Continuar). Pendiente de comprobar en iPhone real: si Safari permite renovar el token en silencio (ITP); si no, hay que tocar «Entrar» tras cerrar la app.
- 2026-12-15: El audio se descarga entero (blob) con el token y se reproduce desde memoria; <audio> no puede enviar cabeceras Authorization y MSE no es fiable en iOS. Se precarga la siguiente canción.
- 2026-12-15 (/revisar, primera pasada): corregidos puntos 1, 2, 3, 4, 5, 6 (descargas duplicadas), 7, 9, 11, 12 (validación de library.json) y 13 de la revisión. NO aplicados: 8 (CSP: hay que probarla con el login real de Google antes de activarla; riesgo de romper el inicio de sesión), 10 (gestión de foco/aria de hojas y reproductor completo), 14 (detalles menores: scrubber táctil, barajado Fisher-Yates), 15 (tests de sync.py y de search con caracteres raros), cancelación de descargas con AbortController y límite de concurrencia de carátulas, botón de cerrar sesión. Se harán en una segunda pasada si se aprueba.
- 2026-12-15 (/probar, primera pasada): qa-humano no encontró fallos graves. Corregidos: filtro guardado obsoleto (épocas/géneros/artistas) y plural de «artista apagado». No corregido: «ñ» se normaliza a «n» en la búsqueda (decisión: buscar sin acentos es más útil en el móvil). Sus scripts manuales están en tests/qa-manual (no se ejecutan con npm run e2e).

## Optimización (ordenador + datos)
- Ordenador (≥900 px): barra lateral a la izquierda, contenido ancho con rejilla adaptable, reproductor en barra inferior, reproductor completo centrado y los selectores como ventana central. 700–899 px conserva la columna centrada. Móvil sin cambios.
- Datos: la siguiente canción ya no se descarga al empezar la actual, sino cuando llevas 30 s o el 40 % (no se gastan datos si saltas). Respeta «Ahorro de datos» del navegador (no la pre-descarga). Las carátulas se piden como máximo 4 a la vez y sin repetir. La biblioteca muestra los MB descargados en la visita.
- No aplicado: Safari de iPhone no expone el tipo de red, así que no se puede distinguir Wi-Fi de datos móviles; no se pregunta nada al usuario.

## Prueba con el Drive real (inicio de sesión del usuario en el navegador del panel)
- Funciona: login, 391 de 392 canciones, carátulas, reproducción (~2 s hasta sonar), barra de progreso.
- Fallo 1 (arreglado): «Tengo un Ángel - Alex Rodríguez» no aparecía porque la tilde está escrita distinta en Drive y en library.json. Ahora se normalizan (NFC). Con test.
- Fallo 2 (arreglado): al saltar 6 canciones seguidas se descargaban las 6 enteras (~6 MB cada una). Ahora la descarga de una canción saltada se cancela (AbortController). Con test.
- Probado con el Drive real y sin fallos: búsqueda (100 ms, con tildes), filtros por género, 391 filas en la biblioteca, reproductor grande, barra de posición, paso automático a la siguiente (0,6 s, ya pre-descargada), Media Session activa, diseño de ordenador con carátulas reales.
- Hallazgo: tras recargar hay que pulsar «Continuar» (Google no renueva la sesión sin un toque). No tiene arreglo desde la app.
- Atajos de teclado en ordenador: Espacio = pausa/reproducir, Mayús+→ / Mayús+← = siguiente/anterior.
- Nota: GitHub Pages cachea los archivos unos 10 min; tras publicar, el navegador puede tardar en coger la versión nueva.
- Inicio: épocas, géneros y categorías se pueden combinar (tocar de nuevo quita). Ya no arranca música al tocar un filtro; se pulsa «Reproducir aleatorio».
- Sesión: el token de Google (1 h) se guarda en localStorage; si reabres la app dentro de esa hora entra sin pedir nada. Pasada la hora hay que pulsar «Continuar» (Google no permite renovarlo sin un toque; arreglarlo del todo exigiría un servidor propio con el secreto del cliente).
- Sincronización con el Drive: ya NO hay vigilante (se probó y se retiró). Ahora `Música\revisar.py` ejecuta `tools/sync.py` al terminar «Pasar aprobadas a Canciones». A mano: `py -3.13 tools/sync.py`.
- Aprendizaje (js/learn.js, todo en el iPhone, localStorage `mi.learn`): sesión = desde que eliges una canción. Una canción se «acepta» al llevar 30 s (o la mitad si es corta) y se enlaza con TODAS las aceptadas antes en la sesión; una saltada no se enlaza y resta (suma `skips`). «Reproducir aleatorio» también enlaza (orden aleatorio dentro del filtro). Siguiente en sesión = relacionada (enlaces aprendidos x3 + metadatos: artista, categorías, género, época; penaliza repetir artista). Inicio muestra «Para ti» desde 5 escuchas. Biblioteca: «He aprendido de N escuchas · Olvidar». Pendiente: probar en iPhone real; el historial no pasa de un dispositivo a otro; se podría decaer con el tiempo.

## Aprendizaje graduado + botones de 10 s
- Ya no hay "sí/no a los 30 s": cada escucha tiene un *engagement* de -1 a +1 según la fracción realmente escuchada (el tiempo saltado con la barra no cuenta; completa > le faltan 20 s > un rato > salto inmediato; retroceder suma un poco). Menos de 5 s = salto.
- Enlaces entre canciones de la misma sesión (elegir canción o aleatorio): fuerza = engagement A × engagement B, solo si ambas ≥ 0.15.
- Se guarda por canción: nº escuchas, suma de engagement, completas, segundos, última vez, franja horaria (madrugada/mañana/tarde/noche). Las escuchas antiguas pierden peso (vida media 60 días).
- Siguiente canción: radio = relacionadas primero; aleatorio con filtro = tus gustos primero (artista/género/época/categoría) y relacionadas después, con algo de variedad y bonus a lo nuevo.
- Inicio: "Para ti", "Lo que más escuchas", "Vuelve a escuchar". Todo local (localStorage `mi.learn`, v2; el formato antiguo se ignora).
- Botones ±10 s en el reproductor, flechas ←/→ del teclado (NO en el Media Session: iOS cambiaría anterior/siguiente por ±10 s en bloqueo y CarPlay).
- Sin probar en iPhone real.
