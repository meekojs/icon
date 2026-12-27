import { defineMeekoModule } from '@meekojs/meeko/framework'
import { normalize, resolve } from 'node:path'

import type { IconSources } from './collections'
import type { IconData } from './index'
import type { IconModuleOptions } from './options'

import { defaultLocalFolder, installedCollections, loadLocalSources, loadSources, resolveIcon } from './collections'
import { iconDeclarations } from './declarations'
import { resolveOptions } from './options'
import { position, transformIconTags } from './transform'

export type { IconModuleOptions } from './options'

declare module '@meekojs/meeko/framework' {
	interface MeekoConfig {
		/** Opciones de `@meekojs/icon`, que se registra con `modules: ['@meekojs/icon']`. */
		readonly icon?: IconModuleOptions
	}
}

const registryId = 'virtual:meeko-icon'
const resolvedRegistry = '\0meeko-icon:registry'

/** The icons of `icon.include`, by name, for the registry of dynamic names. */
function includedIcons(sources: IconSources, include: readonly string[]): Record<string, IconData> {
	const icons: Record<string, IconData> = {}
	for (const entry of include) {
		const [prefix, name] = entry.split(':') as [string, string]
		if (name !== '*') icons[entry] = resolveIcon(sources, entry)
		else if (prefix === 'local') Object.assign(icons, Object.fromEntries(sources.locals))
		else {
			const collection = sources.collections.get(prefix)
			if (!collection) throw new Error(`icon: icon.include names "${entry}", but "${prefix}" is not in icon.collections`)
			for (const icon of collection.names) icons[`${prefix}:${icon}`] = resolveIcon(sources, `${prefix}:${icon}`)
		}
	}
	return icons
}

/**
 * Módulo de iconos de Iconify para Meeko. Registra `<UIIcon>` (o `icon.componentName`), resuelve al compilar cada nombre
 * literal en el `<svg>` incrustado, empaqueta para nombres dinámicos sólo los iconos de
 * `icon.include` y genera los tipos de los nombres disponibles. Se registra por su nombre:
 * `modules: ['@meekojs/icon']`, con las opciones en la clave `icon`.
 *
 * @since 0.1.0
 * @example
 * ```ts
 * import { defineMeekoConfig } from '@meekojs/meeko/framework'
 *
 * export default defineMeekoConfig({
 * 	modules: ['@meekojs/icon'],
 * 	icon: { collections: ['lucide'], include: ['lucide:check', 'lucide:x'] },
 * })
 * ```
 */
export default defineMeekoModule<IconModuleOptions>({
	meta: { name: '@meekojs/icon', configKey: 'icon', compatibility: { meeko: '>=2 <3' } },
	defaults: {},
	setup(options, meeko) {
		const resolved = resolveOptions(options)
		const root = meeko.rootDir
		// In dev a file that is half written or badly named only leaves its own icon out.
		const sources = loadSources(root, resolved, meeko.dev ? (error) => meeko.warn(error.message) : undefined)
		for (const [file, contents] of iconDeclarations(sources, installedCollections(root))) meeko.addTypeTemplate(file, contents)

		// A new, edited or deleted SVG runs this setup again, which types its name and reloads the page.
		if (resolved.local !== false) meeko.addWatchFile(resolve(root, resolved.local ?? defaultLocalFolder))

		// The Vite plugin of the first setup stays: in dev it reads the local icons again when it needs them.
		const current = (): IconSources => (meeko.dev ? { ...sources, ...loadLocalSources(root, resolved, () => {}) } : sources)
		includedIcons(sources, resolved.include)

		meeko.addComponentsDir(new URL('./app/components', import.meta.url), { prefix: 'UI', ...(resolved.componentName === 'UIIcon' ? {} : { rename: { Icon: resolved.componentName } }) })
		meeko.addStylesheet(new URL('../src/app/styles/icon.css', import.meta.url))
		meeko.addVitePlugin({
			name: 'meeko-icon',
			resolveId(id: string) {
				if (id === registryId) return resolvedRegistry
			},
			load(this: { addWatchFile(file: string): void }, id: string) {
				if (id !== resolvedRegistry) return undefined
				const state = current()
				const icons = includedIcons(state, resolved.include)
				for (const name of Object.keys(icons)) {
					const file = state.localFiles.get(name)
					if (file) this.addWatchFile(file)
				}
				return `export const icons = ${JSON.stringify(icons)};\nexport const size = ${JSON.stringify(resolved.size)};\nexport const dev = ${JSON.stringify(meeko.dev)};\n`
			},
			// `order: 'pre'` runs before Meeko compiles the component: this hook sees the template source.
			transform: {
				order: 'pre',
				handler(this: { addWatchFile(file: string): void }, code: string, id: string) {
					if (!id.endsWith('.meeko')) return undefined
					let locals: IconSources | undefined
					let result
					try {
						result = transformIconTags(code, (name) => resolveIcon(name.startsWith('local:') ? (locals ??= current()) : sources, name), resolved.componentName)
					} catch (error) {
						const offset = (error as Error & { offset?: number }).offset
						const at = offset === undefined ? '' : `:${position(code, offset).line}:${position(code, offset).column}`
						throw new Error(`${normalize(id)}${at}: ${(error as Error).message}`, { cause: error })
					}
					if (!result) return undefined
					for (const name of result.names) {
						const file = locals?.localFiles.get(name)
						if (file) this.addWatchFile(file)
					}
					// Only the inserted attributes move code, within their lines.
					return { code: result.code, map: null }
				},
			},
		})
	},
})
