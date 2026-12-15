---
description: Lanza el subagente revisor y aplica las correcciones
---

1. Asegúrate de estar en una rama que no sea `main` (si no, crea `fix/revision-<fecha>`).
2. Lanza el subagente `revisor` sobre el código actual.
3. Aplica las correcciones de gravedad alta y media; las bajas, si son triviales. Lo que no apliques, anótalo en `NOTAS.md` con el motivo. Si algo es una idea nueva, va a `IDEAS.md`.
4. Un commit pequeño por corrección.
5. Ejecuta `npm run lint`, `npm test` y `npm run build`; deben pasar.
6. No hagas preguntas. Resume qué se corrigió y qué quedó pendiente.
