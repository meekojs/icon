import type { IconifyJSON } from '@iconify/types'

import { getIconData, iconToSVG } from '@iconify/utils'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import type { IconData } from './index'
import type { ResolvedIconOptions } from './options'

import { sanitizeSvg } from './sanitize'

/**
 * Icon sources on the Node side: the `@iconify-json/<prefix>` packages of the project and the SVG
 * files of the local folder. Everything is read from disk at build time; nothing is fetched.
 */

/** Folder of the local icons when `icon.local` does not name one. */
export const defaultLocalFolder = 'app/icons'

/** A collection read from its package. */
export interface Collection {
	readonly data: IconifyJSON
	/** Every icon and alias name, sorted. */
	readonly names: readonly string[]
	readonly prefix: string
}

/** The icons the project can use, by full name. */
export interface IconSources {
	readonly collections: ReadonlyMap<string, Collection>
	/** Files watched for each local icon, so a change invalidates the components that embed it. */
	readonly localFiles: ReadonlyMap<string, string>
	/** Absolute folder of the local icons, if any. */
	readonly localDirectory: string | undefined
	/** `local:<name>` icons. */
	readonly locals: ReadonlyMap<string, IconData>
}

/** The `@iconify-json/*` packages that `package.json` of the project declares, by prefix. */
export function installedCollections(root: string): string[] {
	let manifest: Record<string, unknown>
	try {
		manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>
	} catch {
		return []
	}
	const names = new Set<string>()
	for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
		const dependencies = manifest[field]
		if (dependencies && typeof dependencies === 'object') for (const name of Object.keys(dependencies)) if (name.startsWith('@iconify-json/')) names.add(name.slice('@iconify-json/'.length))
	}
	return [...names].sort()
}

/** The file of `@iconify-json/<prefix>` as the project resolves it, or `undefined` if it is not installed. */
function collectionFile(root: string, prefix: string): string | undefined {
	try {
		return createRequire(join(root, 'package.json')).resolve(`@iconify-json/${prefix}/icons.json`)
	} catch {
		return undefined
	}
}

/** Reads `@iconify-json/<prefix>`; a missing package is a clear error. */
export function loadCollection(root: string, prefix: string): Collection {
	const file = collectionFile(root, prefix)
	if (!file) {
		throw new Error(`icon: the collection "${prefix}" of icon.collections is not installed in ${root}. Install it with: pnpm add -D @iconify-json/${prefix}`)
	}
	const data = JSON.parse(readFileSync(file, 'utf8')) as IconifyJSON
	if (!data || typeof data !== 'object' || typeof data.icons !== 'object') throw new Error(`icon: ${file} is not an Iconify JSON collection`)
	if (data.prefix !== prefix) throw new Error(`icon: @iconify-json/${prefix} declares the prefix "${data.prefix}"`)
	const names = [...Object.keys(data.icons), ...Object.keys(data.aliases ?? {})].sort()
	return { data, names, prefix }
}

/**
 * Makes the ids of an icon body unique to that icon, deterministically: SSR and the browser build agree.
 * The new ids have no dashes: in the `begin` and `end` of an animation (`a.end-0.1s`) a dash is a minus sign.
 */
export function scopeIds(body: string, scope: string): string {
	const ids = new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]!))
	if (!ids.size) return body
	const prefix = `meeko_icon_${scope.replace(/\W/g, '_')}_`
	return body
		.replace(/(\sid="|#)([^"')]+)(?=["')])/g, (match, before: string, id: string) => (ids.has(id) ? `${before}${prefix}${id}` : match))
		.replace(/(\s(?:begin|end)=")([^"]*)/g, (_match, before: string, times: string) => {
			const scoped = times.split(';').map((time) => {
				const start = time.trimStart()
				return [...ids].some((id) => start.startsWith(`${id}.`)) ? `${prefix}${start}` : time
			})
			return `${before}${scoped.join(';')}`
		})
}

/** Builds the icon `name` of a collection, or `undefined` if the collection has no such icon. */
export function collectionIcon(collection: Collection, name: string): IconData | undefined {
	const data = getIconData(collection.data, name)
	if (!data) return undefined
	const svg = iconToSVG(data)
	return [svg.attributes.viewBox, scopeIds(svg.body, `${collection.prefix}-${name}`)]
}

/** Receives the problems of the sources. */
export interface IconReport {
	/** The error of a local SVG file that cannot be used, which is then left out. Without it, the first one is thrown. */
	readonly onInvalid?: ((error: Error) => void) | undefined
	/** Something that is ignored: a part of a local SVG file, or a declared collection that is not installed. */
	readonly onWarning?: ((message: string) => void) | undefined
}

/** Absolute folder of the local icons: `icon.local`, or `app/icons` if it exists. */
export function localIconsDirectory(root: string, local: ResolvedIconOptions['local']): string | undefined {
	if (local === false) return undefined
	const directory = resolve(root, local ?? defaultLocalFolder)
	if (existsSync(directory)) return directory
	if (local === undefined) return undefined
	throw new Error(`icon: icon.local names a folder that does not exist: ${directory}`)
}

/** The files of a folder and its subfolders. A link to a folder is not followed: it could leave the project or never end. */
function filesOf(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name)
		return entry.isDirectory() ? filesOf(path) : [path]
	})
}

/**
 * Reads and sanitizes the SVG files of the local folder and its subfolders. The name of an icon is its path
 * without `.svg`, joined by dashes: `brands/x.svg` is `local:brands-x`.
 *
 * @param report What to do with the problems of the files.
 */
export function loadLocalIcons(root: string, directory: string, report: IconReport = {}): { files: Map<string, string>; icons: Map<string, IconData> } {
	const files = new Map<string, string>()
	const icons = new Map<string, IconData>()
	const inside = relative(realpathSync(root), realpathSync(directory))
	if (isAbsolute(inside) || inside === '..' || inside.startsWith(`..${sep}`)) throw new Error(`icon: icon.local leaves the project: ${directory}`)
	for (const file of filesOf(directory).sort()) {
		const extension = extname(file)
		if (extension.toLowerCase() !== '.svg' || !statSync(file).isFile()) continue
		const name = relative(directory, file).slice(0, -extension.length).replaceAll(sep, '-')
		try {
			if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`icon: ${file}: rename it in kebab-case (letters, digits and dashes), with its folders, to use it as local:<name>`)
			const taken = files.get(`local:${name}`)
			if (taken) throw new Error(`icon: ${file} and ${taken} are both local:${name}; rename one of them`)
			const [viewBox, body] = sanitizeSvg(readFileSync(file, 'utf8'), file, report.onWarning)
			icons.set(`local:${name}`, [viewBox, scopeIds(body, `local-${name}`)])
			files.set(`local:${name}`, file)
		} catch (error) {
			if (!report.onInvalid) throw error
			report.onInvalid(error as Error)
		}
	}
	return { files, icons }
}

/** Loads every source of icons: the collections that the options name, or the installed ones, and the local icons. */
export function loadSources(root: string, options: ResolvedIconOptions, report?: IconReport): IconSources {
	const collections = new Map<string, Collection>()
	for (const prefix of options.collections ?? installedCollections(root)) {
		// Nobody asked for this one by name: only an icon that uses it is an error.
		if (!options.collections && !collectionFile(root, prefix)) report?.onWarning?.(`icon: package.json declares @iconify-json/${prefix}, but it is not installed; its icons are not available`)
		else collections.set(prefix, loadCollection(root, prefix))
	}
	return { collections, ...loadLocalSources(root, options, report) }
}

/** The part of the sources that changes while `meeko dev` runs: the local icons. */
export function loadLocalSources(root: string, options: ResolvedIconOptions, report?: IconReport): Omit<IconSources, 'collections'> {
	const localDirectory = localIconsDirectory(root, options.local)
	if (localDirectory === undefined) return { localDirectory, localFiles: new Map(), locals: new Map() }
	const { files, icons } = loadLocalIcons(root, localDirectory, report)
	return { localDirectory, localFiles: files, locals: icons }
}

/** The closest names to `name`, for the error of an unknown icon. */
function suggestions(name: string, candidates: readonly string[]): string[] {
	const distance = (a: string, b: string): number => {
		const row = Array.from({ length: b.length + 1 }, (_, index) => index)
		for (let i = 1; i <= a.length; i++) {
			let previous = row[0]!
			row[0] = i
			for (let j = 1; j <= b.length; j++) {
				const current = row[j]!
				row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
				previous = current
			}
		}
		return row[b.length]!
	}
	return candidates
		.map((candidate) => ({ candidate, score: distance(name, candidate) }))
		.filter(({ score }) => score <= Math.max(2, Math.floor(name.length / 3)))
		.sort((a, b) => a.score - b.score || a.candidate.localeCompare(b.candidate))
		.slice(0, 3)
		.map(({ candidate }) => candidate)
}

/**
 * Resolves `prefix:name` from the sources.
 *
 * @throws {Error} With the closest names when the icon or its collection does not exist.
 */
export function resolveIcon(sources: IconSources, fullName: string): IconData {
	const separator = fullName.indexOf(':')
	const prefix = fullName.slice(0, separator)
	const name = fullName.slice(separator + 1)
	if (separator <= 0 || !name) throw new Error(`icon: invalid icon name "${fullName}"; use "collection:name"`)
	if (prefix === 'local') {
		const icon = sources.locals.get(fullName)
		if (icon) return icon
		if (!sources.localDirectory) throw new Error(`icon: "${fullName}" needs a folder of local icons (app/icons or icon.local)`)
		const names = [...sources.locals.keys()]
		// The usual mistake with an icon of a subfolder is to leave the folder out.
		const close = [...new Set([...names.filter((local) => local.endsWith(`-${name}`)), ...suggestions(fullName, names)])].slice(0, 3)
		throw new Error(`icon: unknown icon "${fullName}": there is no ${name}.svg in ${sources.localDirectory}${close.length ? `. Did you mean ${close.join(', ')}?` : ''}`)
	}
	const collection = sources.collections.get(prefix)
	if (!collection) throw new Error(`icon: "${fullName}" belongs to the collection "${prefix}", which is not in icon.collections or not installed. Install it with: pnpm add -D @iconify-json/${prefix}`)
	const icon = collectionIcon(collection, name)
	if (icon) return icon
	const close = suggestions(name, collection.names).map((candidate) => `${prefix}:${candidate}`)
	throw new Error(`icon: unknown icon "${fullName}"${close.length ? `. Did you mean ${close.join(', ')}?` : ''}`)
}
