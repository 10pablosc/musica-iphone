---
description: Lanza el subagente qa-humano, corrige los fallos y vuelve a probar hasta que no queden
---

1. Estar en rama distinta de `main`.
2. Lanza el subagente `qa-humano` y recoge su lista de fallos.
3. Corrige cada fallo (con un test que lo cubra cuando sea lógica) en commits pequeños.
4. Vuelve a lanzar `qa-humano`. Repite hasta que no queden fallos o llegues a **5 iteraciones**; si no converge, para y resume qué sigue fallando.
5. Al final ejecuta `npm run lint`, `npm test` y `npm run build`.
6. No hagas preguntas: decide y anota en `NOTAS.md`.
