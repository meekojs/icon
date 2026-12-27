# @meekojs/icon

Iconos de Iconify y SVG propios con `<UIIcon>`, resueltos y tipados al compilar. Repositorio de un solo paquete, sin workspace; antes vivía en el [monorepo de Meeko](https://github.com/meekojs/meeko), que sigue teniendo su documentación pública.

## Estructura

- `src/module.ts` y `options.ts`: módulo de Meeko y sus opciones.
- `src/collections.ts`, `transform.ts`, `declarations.ts`: lectura de colecciones, sustitución al compilar y tipos generados.
- `src/sanitize.ts`: saneado de los SVG propios; `src/svg-styles.ts` pasa antes su CSS a atributos.
- `src/app/`: componente, registro y estilos.
- `scripts/`: construcción de `dist/`. `meeko-package.mjs` es el único sitio que sabe dónde están los archivos del `@meekojs/meeko` instalado.
- `tests/`: pruebas `node:test`; `tests/fixtures/site/` es la aplicación de la prueba de navegador.

## Comandos

Requiere Node.js 24+ y pnpm 12.14.0.

- `pnpm install`, `pnpm build`, `pnpm check`, `pnpm lint`, `pnpm format:check`.
- `pnpm test` construye y ejecuta `tests/*.test.mjs`; `pnpm test:e2e`, las de navegador.
- Las pruebas leen `dist/`: para una sola, `pnpm build` y después `node --test tests/<archivo>.test.mjs`.
- La de navegador necesita Chromium (`pnpm exec playwright-core install chromium`) o la ruta de otro en `MEEKO_CHROME_PATH`.

## Reglas

- Los iconos se resuelven en el build: nada de peticiones a Iconify en ejecución.
- Las colecciones (`@iconify-json/<colección>`) son dependencias del proyecto que las usa, no de este paquete.
- Todo SVG propio pasa por `sanitize.ts`. Un cambio ahí necesita una prueba con un SVG hostil en `tests/sanitize.test.mjs`.
- Si se distribuye material de terceros, actualiza `THIRD_PARTY_NOTICES.md`.
- TypeScript, identificadores en inglés y JSDoc público en español. Los imports relativos en `src/` no llevan `.js`. No edites `dist/`.
- `@meekojs/meeko` es peer y devDependency: si usas algo nuevo del núcleo, sube el mínimo del peer. `core-main.yml` prueba cada día contra su `main`.

## Git

Conventional Commits en español e imperativo. Cada tarea termina con su PR en verde hacia `main`; no crees etiquetas de publicación ni apruebes la publicación en npm sin autorización de Diego. Las incidencias viven en [meekojs/meeko](https://github.com/meekojs/meeko/issues).

`main` exige el check `test`, y sólo un administrador crea etiquetas `v*`. Una etiqueta ejecuta `publish.yml`, que pasa toda la CI sobre ese commit antes de pedir la aprobación. Para ensayarlo sin publicar: `gh workflow run publish.yml --ref <rama>`; si la versión de `package.json` ya está en npm, el último paso lo avisa y termina en verde.
