---
description: Implementa una funcionalidad aprobada siguiendo SPEC.md, con tests
argument-hint: <qué implementar>
---

Implementa: $ARGUMENTS

1. Lee `CLAUDE.md` y `SPEC.md`. Si lo pedido no está en el alcance aprobado de `SPEC.md`, **no lo implementes**: añádelo a `IDEAS.md` y termina explicándolo.
2. Crea una rama nueva (`git switch -c feat/<nombre-corto>`); nunca trabajes en `main`.
3. Escribe primero los tests de la lógica (en `tests/unit`) y luego el código, en commits pequeños.
4. No hagas preguntas: ante una duda, decide y anótalo en `NOTAS.md`.
5. Antes de terminar ejecuta `npm run lint`, `npm test` y `npm run build`; solo es «terminado» si los tres pasan.
6. Resume qué cambiaste y qué criterios de `SPEC.md` cumple.
