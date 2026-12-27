# Cambios de Meeko Icon

## 2.9.0 — 2026-12-27

- **Instalar una colección basta para usarla.** Sin `icon.collections`, el módulo usa todas las `@iconify-json/*` que declara el `package.json` del proyecto; `[]` no usa ninguna ([#969](https://github.com/meekojs/meeko/issues/969)).
- **`app/icons` admite subcarpetas:** `app/icons/marcas/x.svg` es `local:marcas-x`. Antes se ignoraban sin avisar; ahora sus SVG se comprueban como los demás, así que uno mal nombrado o no válido hace fallar `meeko build` ([#969](https://github.com/meekojs/meeko/issues/969)).

## 2.8.0 — 2026-12-27

- **Las animaciones encadenadas ya no se paran.** Los iconos con `begin="a.end"`, como 24 de los 46 de `svg-spinners`, siguen a sus `id`, que ahora llevan el prefijo `meeko_icon_` ([#970](https://github.com/meekojs/meeko/issues/970)).
- **Los SVG propios conservan sus colores.** El negro implícito cuenta como color y se conserva en un dibujo de varios; las máscaras y los `clipPath` no cuentan, y un mismo color escrito de varias formas es uno solo. Las propiedades de `style` y de las reglas de `<style>` pasan a ser atributos en lugar de perderse, y un aviso nombra las reglas que no se pueden aplicar, como las de `@media`.
- **El saneado sólo admite funciones CSS conocidas** en los atributos de un SVG propio, además de las referencias internas `url(#id)`.
- **`meeko dev` recoge los SVG nuevos sin reiniciar**, en `include: ['local:*']` y en los tipos. Un archivo no válido da un aviso y sólo se descarta él; `meeko build` y `meeko check` siguen fallando.
- `name=lucide:x` sin comillas y las comillas dobles dentro de `bind:name='…'` también se resuelven al compilar.
- **El JavaScript lleva una copia de cada icono por componente**, no una por cada uso y función de dibujo. Lo que ya está en `icon.include` no se repite ([#967](https://github.com/meekojs/meeko/issues/967)).
- **Los estilos de la aplicación pueden cambiar los del icono desde una capa.** `.meeko-icon` va en `@layer base`, así que ganan una regla en `components`, una utilidad como `hidden` o una sin capa ([#968](https://github.com/meekojs/meeko/issues/968)).
- **Un botón ocupado (`aria-busy`) sólo esconde sus iconos si es de `@meekojs/ui`**, que pinta el indicador de carga en su lugar. Los demás los conservan.

## 2.7.1 — 2026-12-23

- El paquete se publica desde su propio repositorio, sin cambios funcionales.

## 2.7.0 — 2026-12-22

- Publicación coordinada con `@meekojs/meeko` 2.7.0, sin cambios funcionales en este paquete.

## 2.6.0 — 2026-12-21

- Publicación coordinada con `@meekojs/meeko` 2.6.0, sin cambios funcionales en este paquete.

## 2.5.0 — 2026-12-20

- Publicación coordinada con `@meekojs/meeko` 2.5.0, sin cambios funcionales en este paquete.

## 2.4.0 — 2026-12-19

- Publicación coordinada con `@meekojs/meeko` 2.4.0, sin cambios funcionales en este paquete.

## 2.3.0 — 2026-12-16

- Publicación coordinada con `@meekojs/meeko` 2.3.0, sin cambios funcionales en este paquete.

## 2.2.0 — 2026-12-16

- **El paquete declara sus `sideEffects`.** El empaquetador descarta los módulos que la aplicación no usa; los `.meeko` y las hojas CSS se conservan siempre ([#485](https://github.com/meekojs/meeko/issues/485)).

## 2.1.0 — 2026-12-14

- Publicación coordinada con `@meekojs/meeko` 2.1.0, sin cambios funcionales en este paquete.

## 2.0.1 — 2026-12-14

- Publicación coordinada con `@meekojs/meeko` 2.0.1, sin cambios funcionales en este paquete.

## 2.0.0 — 2026-12-12

- **Incompatible: exige `@meekojs/meeko` `>=2 <3`.** Publicación coordinada con el núcleo, sin más cambios en este paquete.

## 1.18.0 — 2026-12-12

- **El aviso de un icono dinámico ausente dice qué añadir a `icon.include`.** En desarrollo, `<UIIcon bind:name>` con un nombre que no está en `icon.include` avisa una vez con la línea que falta (`include: ['lucide:x']`). El aviso sigue siendo sólo de desarrollo; el servidor no añade ninguno.

## 1.17.0 — 2026-12-10

- Publicación coordinada con `@meekojs/meeko` 1.17.0, sin cambios funcionales en este paquete.

## 1.16.0 — 2026-12-10

- Publicación coordinada con `@meekojs/meeko` 1.16.0, sin cambios funcionales en este paquete.

## 1.15.0 — 2026-12-04

- Publicación coordinada con `@meekojs/meeko` 1.15.0, sin cambios funcionales en este paquete.

## 1.14.0 — 2026-11-29

- Publicación coordinada con `@meekojs/meeko` 1.14.0, sin cambios funcionales en este paquete.

## 1.13.0 — 2026-11-29

- Publicación coordinada con `@meekojs/meeko` 1.13.0, sin cambios funcionales en este paquete.

## 1.12.0 — 2026-11-28

- Publicación coordinada con `@meekojs/meeko` 1.12.0, sin cambios funcionales en este paquete.

## 1.11.0 — 2026-11-25

- Publicación coordinada con `@meekojs/ui` 1.11.0, sin cambios funcionales en este paquete.

## 1.10.2 — 2026-11-24

- **El icono deja su sitio al indicador de un botón ocupado.** Un `<UIButton loading>` con un `<UIIcon>` dentro, también con `iconOnly`, mostraba a la vez el indicador de carga y el icono: la hoja del icono no tiene capa, así que su `display` ganaba a la utilidad de `@meekojs/ui` que lo oculta. Ahora un botón o enlace con `aria-busy="true"` oculta el icono que contiene directamente. La regla usa `:where(button, a)` para que la aplicación la cambie con un selector sencillo.

## 1.10.1 — 2026-11-23

- Publicación coordinada con `@meekojs/meeko` 1.10.1, sin cambios funcionales en este paquete.

## 1.10.0 — 2026-11-23

- **`componentName` cambia el nombre del componente de iconos.** `icon: { componentName: 'AppIcon' }` autoimporta `<AppIcon>` en lugar de `<UIIcon>` y resuelve al compilar esa etiqueta; un nombre que no está en PascalCase es un error de la opción. Por defecto sigue siendo `UIIcon`.

## 1.9.0 — 2026-11-05

- Publicación coordinada con `@meekojs/meeko` 1.9.0, sin cambios funcionales en este paquete.

## 1.8.0 — 2026-11-04

- **Primera versión.** Módulo `@meekojs/icon`: se registra con `modules: ['@meekojs/icon']` y sus opciones van en la clave `icon` (`collections`, `include`, `local`, `size`), tipada sin imports.
- **`<UIIcon>` resuelto al compilar.** Cada `name` literal (y cada literal de una expresión `bind:name`) se resuelve durante el build con `@iconify/utils` y el paquete `@iconify-json/<colección>` del proyecto, y se incrusta en el `<svg>` del componente que lo usa: el bundle sólo lleva los iconos usados, sin peticiones en tiempo de ejecución ni CDN. Los nombres dinámicos que no son literales salen de `icon.include` (o `'<colección>:*'`); fuera de él se pinta un `<svg>` vacío y `meeko dev` avisa.
- **Tipos.** La unión de los nombres disponibles se genera por colección en `.meeko/types/modules/`; un nombre inexistente es `TS2820` con la sugerencia más parecida, en las plantillas y en `icon.include`. El editor completa `name="…"`.
- **SVG propios.** `app/icons/<nombre>.svg` (o la carpeta de `icon.local`) es `local:<nombre>`, saneado al compilar: sin `<script>`, `<style>`, manejadores, estilos en línea ni referencias externas, y en `currentColor` si es de un solo color.
- **Accesible y compatible con CSP estricta.** Decorativo por defecto (`aria-hidden="true"`, `focusable="false"`); con `label`, `role="img"` y `aria-label`. Alto `1em` por defecto, `currentColor`, y ancho, alto y relleno como atributos, nunca `style` en línea.
