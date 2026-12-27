import type { IconData } from './index'

/**
 * Build-time resolution of `<UIIcon>` tags in the source of a `.meeko` component, before Meeko
 * compiles it. A literal `name="lucide:search"` gets `bind:resolved="{…}"` with that icon, which
 * the script of the component imports from a module with its icons: a route loads exactly the ones
 * it uses, and a component has one copy of each, however many times it draws it. A module per icon,
 * with one copy for the whole application, was slower: each set of routes that shares an icon
 * became a file of its own (11 files per page instead of 4, and more bytes). String literals inside `bind:name` are resolved the same way, so
 * `bind:name="open.value ? 'lucide:x' : 'lucide:menu'"` needs no `icon.include`. The SSR and the
 * browser builds see the same text, so hydration matches.
 */

/** Tag of the component that this module registers. */
export const iconTag = 'UIIcon'

interface Attribute {
	readonly name: string
	readonly value: string | undefined
}

/** Ranges that are not template markup: `<script>`, `<style>` and comments. */
function skippedRanges(source: string): Array<readonly [number, number]> {
	const ranges: Array<readonly [number, number]> = []
	const pattern = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi
	for (const match of source.matchAll(pattern)) ranges.push([match.index, match.index + match[0].length])
	return ranges
}

/** The attributes of the tag that starts at `start`, and the offset after its name. */
function readTag(source: string, start: number, tag: string): { attributes: Attribute[]; end: number } | undefined {
	let cursor = start + 1 + tag.length
	const attributes: Attribute[] = []
	const pattern = /\s*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+?)(?=\s|\/?>)))?/y
	for (;;) {
		const close = /^\s*\/?>/.exec(source.slice(cursor, cursor + 64))
		if (close) return { attributes, end: cursor + close[0].length }
		pattern.lastIndex = cursor
		const match = pattern.exec(source)
		if (!match || match[0].length === 0) return undefined
		attributes.push({ name: match[1]!, value: match[2] ?? match[3] ?? match[4] })
		cursor = pattern.lastIndex
	}
}

/** Prefix of a module of icons, before {@link iconModuleNames}; the Vite plugin of the module serves it. */
export const iconModulePrefix = 'virtual:meeko-icon/'

/** Icons per module: `meeko dev` asks for each module by a URL with its names, and servers limit its length. */
const iconsPerModule = 50

/** Full names of the icons in the id of their module, without its prefix. */
export function iconModuleNames(id: string): string[] {
	return id.split(',')
}

/** Source of the module of `names`, with an export for each: `i0`, `i1`… */
export function iconModule(names: readonly string[], resolve: (name: string) => IconData): string {
	return names.map((name, index) => `export const i${index} = ${JSON.stringify(resolve(name))};\n`).join('')
}

/** The imports of a component, which name each icon as `identifiers` says. */
function iconImports(identifiers: ReadonlyMap<string, string>): string {
	// Sorted, two components with the same icons share the module.
	const names = [...identifiers.keys()].sort()
	let imports = ''
	for (let start = 0; start < names.length; start += iconsPerModule) {
		const group = names.slice(start, start + iconsPerModule)
		imports += `import { ${group.map((name, index) => `i${index} as ${identifiers.get(name)}`).join(', ')} } from '${iconModulePrefix}${group.join(',')}';`
	}
	return imports
}

/** Where the imports of a component go: the start of its client `<script>`, or a new one before everything. */
function importInsertion(source: string, imports: string): { offset: number; text: string } {
	const comments = [...source.matchAll(/<!--[\s\S]*?(?:-->|$)/g)]
	for (const { index } of source.matchAll(/<script(?=[\s>])/g)) {
		if (comments.some((comment) => index > comment.index && index < comment.index + comment[0].length)) continue
		const tag = readTag(source, index, 'script')
		if (tag && !tag.attributes.some((attribute) => attribute.name === 'server')) return { offset: tag.end, text: imports }
	}
	return { offset: 0, text: `<script lang="ts">${imports}</script>` }
}

/** Icon names written as string literals in a `bind:name` expression. */
export function literalNames(expression: string): string[] {
	return [...expression.matchAll(/(['"`])([a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:[-_][a-z0-9]+)*)\1/g)].map((match) => match[2]!)
}

/**
 * Adds the resolved icons to every configured icon component tag of a component source.
 *
 * @param source Text of the `.meeko` file.
 * @param resolve Checks a full icon name and throws for an unknown one. `false` leaves it to the registry of `icon.include`.
 * @param tag Name of the autoimported component. By default, `UIIcon`.
 * @returns The new source and the resolved names, or `undefined` when nothing changes.
 * @throws {Error} When a literal `name` does not resolve, with the offset of its tag in `offset`.
 */
export function transformIconTags(source: string, resolve: (name: string) => boolean, tag = iconTag): { code: string; names: string[] } | undefined {
	if (!source.includes(`<${tag}`)) return undefined
	const skipped = skippedRanges(source)
	const insertions: Array<{ offset: number; text: string }> = []
	const identifiers = new Map<string, string>()
	const tagPattern = new RegExp(`<${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[\\s/>])`, 'g')
	for (const match of source.matchAll(tagPattern)) {
		const offset = match.index
		if (skipped.some(([from, to]) => offset >= from && offset < to)) continue
		const parsed = readTag(source, offset, tag)
		if (!parsed) continue
		if (parsed.attributes.some((attribute) => attribute.name === 'resolved' || attribute.name === 'bind:resolved')) continue
		const icons = new Set<string>()
		for (const attribute of parsed.attributes) {
			if (attribute.name === 'name' && attribute.value !== undefined) {
				try {
					if (resolve(attribute.value)) icons.add(attribute.value)
				} catch (error) {
					throw Object.assign(new Error((error as Error).message, { cause: error }), { offset })
				}
			} else if (attribute.name === 'bind:name' && attribute.value !== undefined) {
				// A literal inside an expression may be any string: only the names that resolve are embedded.
				for (const name of literalNames(attribute.value)) {
					try {
						if (resolve(name)) icons.add(name)
					} catch {
						/* the type of `name` reports it; the runtime falls back to the registry */
					}
				}
			}
		}
		if (!icons.size) continue
		const entries = [...icons].map((name) => {
			const identifier = identifiers.get(name) ?? `__meekoIcon${identifiers.size}`
			identifiers.set(name, identifier)
			return `'${name}':${identifier}`
		})
		insertions.push({ offset: offset + 1 + tag.length, text: ` bind:resolved="{${entries.join(',')}}"` })
	}
	if (!insertions.length) return undefined
	insertions.push(importInsertion(source, iconImports(identifiers)))
	let code = source
	for (const { offset, text } of insertions.sort((a, b) => b.offset - a.offset)) code = code.slice(0, offset) + text + code.slice(offset)
	return { code, names: [...identifiers.keys()] }
}

/** Line and column (1-based) of `offset`, for errors. */
export function position(source: string, offset: number): { column: number; line: number } {
	const before = source.slice(0, offset).split(/\r?\n/)
	return { column: before.at(-1)!.length + 1, line: before.length }
}
