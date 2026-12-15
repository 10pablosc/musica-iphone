---
description: Ejecuta revisar, probar, tests y build en bucle hasta que todo pase (máx. 5 iteraciones)
---

Haz un ciclo completo, sin preguntar nada (decide y anota en `NOTAS.md`):

Repite hasta 5 veces:
1. Ejecuta `/revisar`.
2. Ejecuta `/probar`.
3. Ejecuta `npm run lint`, `npm test` y `npm run build`.
4. Si todo pasa y `qa-humano` no encuentra fallos → sal del bucle.

Si tras la iteración 5 no converge, **para** y resume qué falla y por qué.

Termina con un resumen: iteraciones usadas, qué se corrigió, qué queda abierto, estado de lint/test/build.
