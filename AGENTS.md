# @meekojs/icon

Iconos de Iconify y SVG propios con `<UIIcon>`, resueltos y tipados al compilar. Repositorio de un solo paquete, sin workspace; antes vivía en el [monorepo de Meeko](https://github.com/meekojs/meeko), que sigue teniendo su documentación pública.

## Estructura

- `src/module.ts` y `options.ts`: módulo de Meeko y sus opciones.
- `src/collections.ts`, `transform.ts`, `declarations.ts`: lectura de colecciones, sustitución al compilar y tipos generados.
- `src/sanitize.ts`: saneado de los SVG propios; `src/svg-styles.ts` pasa antes su CSS a atributos.
- `src/app/`: componente, registro y estilos.
- `scripts/`: auxiliares de las pruebas. `meeko-package.mjs` es el único sitio que sabe dónde están los archivos del `@meekojs/meeko` instalado. `dist/` lo construye `meeko build-module` (`bun run build`), sin `src/app/styles/`, que se publica como fuente, ni `src/app/types/virtual.d.ts`, que solo sirve aquí.
- `tests/`: pruebas `node:test`; `tests/fixtures/site/` es la aplicación de la prueba de navegador.

## Comandos

Requiere Bun 1.5.0 y Node.js 24+: Bun instala, construye, comprueba los tipos y ejecuta las pruebas unitarias; ESLint, Prettier y las pruebas de navegador usan Node.js.

- `bun install`, `bun run build`, `bun run check`, `bun run lint`, `bun run format:check`. Con `run`: `bun build` y `bun test` son órdenes propias de Bun, no los scripts.
- `bun run test` construye y ejecuta `tests/*.test.mjs`; `bun run test:unit`, sin construir; `bun run test:e2e`, las de navegador.
- Las pruebas leen `dist/`: para una sola, `bun run build` y después `bun test tests/<archivo>.test.mjs --timeout 240000` (sin él, Bun corta cada prueba a los 5 s). Se escriben con `node:test` y también pasan con `node --test`, que es como las ejecuta `core-main.yml`.
- La de navegador necesita Chromium (`bunx playwright-core install chromium`) o la ruta de otro en `MEEKO_CHROME_PATH`.

## Reglas

- Los iconos se resuelven en el build: nada de peticiones a Iconify en ejecución.
- Las colecciones (`@iconify-json/<colección>`) son dependencias del proyecto que las usa, no de este paquete.
- Todo SVG propio pasa por `sanitize.ts`. Un cambio ahí necesita una prueba con un SVG hostil en `tests/sanitize.test.mjs`.
- Los avisos de Dependabot no leen `bun.lock`: `audit.yml` ejecuta cada día `bun audit` y falla con una vulnerabilidad alta o crítica.
- Si se distribuye material de terceros, actualiza `THIRD_PARTY_NOTICES.md`.
- TypeScript, identificadores en inglés y JSDoc público en español. Los imports relativos en `src/` no llevan `.js`. No edites `dist/`.
- `@meekojs/meeko` es peer y devDependency: si usas algo nuevo del núcleo, sube el mínimo del peer. `core-main.yml` prueba cada día contra su `main`.

## Git

Conventional Commits en español e imperativo. Cada tarea termina con su PR en verde hacia `main`; no crees etiquetas de publicación ni apruebes la publicación en npm sin autorización de Diego. Las incidencias de este paquete viven [aquí](https://github.com/meekojs/icon/issues) y las del núcleo, en [meekojs/meeko](https://github.com/meekojs/meeko/issues); todas se planifican en el tablero «MeekoJS» con el skill `meeko-feedback`.

`main` exige el check `test`, y sólo un administrador crea etiquetas `v*`. Una etiqueta ejecuta `publish.yml`, que pasa toda la CI sobre ese commit antes de pedir la aprobación. Para ensayarlo sin publicar: `gh workflow run publish.yml --ref <rama>`; si la versión de `package.json` ya está en npm, el último paso lo avisa y termina en verde.
