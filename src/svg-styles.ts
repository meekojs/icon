/**
 * The CSS of the project's own SVG files. An embedded icon cannot carry a `<style>`, which would reach the whole
 * page, so its rules and the `style` attributes become presentation attributes of each element. The sanitizer
 * checks them afterwards like any other attribute.
 */

export interface SvgElement {
	readonly attributes: Map<string, string>
	readonly children: SvgNode[]
	readonly name: string
}
export type SvgNode = SvgElement | string

/** Presentation attributes that `style` and `<style>` can also set. `color` only matters to the page around the icon. */
const properties = new Set(['clip-path', 'clip-rule', 'display', 'fill', 'fill-opacity', 'fill-rule', 'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing', 'mask', 'opacity', 'paint-order', 'stop-color', 'stop-opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'text-anchor', 'vector-effect', 'visibility'])

interface Declaration {
	readonly important: boolean
	readonly name: string
	readonly value: string
}

/** A selector without combinators, such as `path.a`. */
interface Compound {
	readonly classes: readonly string[]
	/** Whether the element must be a child of the one before (`>`), and not just inside it. */
	readonly child: boolean
	readonly ids: readonly string[]
	readonly tag: string | undefined
}

interface StyleRule {
	readonly declarations: readonly Declaration[]
	readonly selector: readonly Compound[]
	readonly specificity: number
}

/** The presentation properties of a CSS declaration block. */
function declarations(css: string): Declaration[] {
	return css.split(';').flatMap((declaration) => {
		const colon = declaration.indexOf(':')
		const name = declaration.slice(0, colon).trim().toLowerCase()
		const raw = declaration.slice(colon + 1).trim()
		const value = raw.replace(/\s*!\s*important$/i, '')
		return colon > 0 && value && properties.has(name) ? [{ important: value !== raw, name, value }] : []
	})
}

/** Parses tags, classes and ids joined by the descendant and child combinators; `undefined` for anything else. */
function parseSelector(source: string): Compound[] | undefined {
	const parts = source
		.trim()
		.replace(/\s*>\s*/g, ' >')
		.split(/\s+/)
	const selector: Compound[] = []
	for (const [index, part] of parts.entries()) {
		const match = /^(>?)(\*|[A-Za-z][\w-]*)?((?:[.#][\w-]+)*)$/.exec(part)
		if (!match || (!match[2] && !match[3]) || (index === 0 && match[1])) return undefined
		const names = match[3]!.match(/[.#][\w-]+/g) ?? []
		const starting = (character: string): string[] => names.filter((name) => name.startsWith(character)).map((name) => name.slice(1))
		selector.push({ child: match[1] === '>', classes: starting('.'), ids: starting('#'), tag: match[2] === '*' ? undefined : match[2] })
	}
	return selector
}

/** Orders selectors as CSS does: ids, then classes, then tags. */
function specificityOf(selector: readonly Compound[]): number {
	return selector.reduce((total, { classes, ids, tag }) => total + ids.length * 1_000_000 + classes.length * 1000 + (tag ? 1 : 0), 0)
}

/** The rules of the `<style>` elements, from least to most specific. */
function styleRules(svg: SvgElement, warn: (message: string) => void): StyleRule[] {
	const rules: StyleRule[] = []
	const ignored = (what: string): void => warn(`"${what.trim().replace(/\s+/g, ' ')}" of <style> is ignored; an icon can only use tags, classes and ids, inside each other or as children (>)`)
	const collect = (nodes: readonly SvgNode[]): void => {
		for (const node of nodes) {
			if (typeof node === 'string') continue
			if (node.name !== 'style') {
				collect(node.children)
				continue
			}
			const css = node.children
				.filter((child) => typeof child === 'string')
				.join('')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				// An at-rule, such as a dark theme in @media, does not always apply.
				.replace(/(@[^{};]*)(?:;|\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})/g, (_rule, prelude: string) => {
					if (!/^@(?:charset|namespace)\b/i.test(prelude)) ignored(prelude)
					return ''
				})
			for (const [, selectors, block] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
				const styles = declarations(block!)
				if (!styles.length) continue
				for (const source of selectors!.split(',')) {
					const selector = parseSelector(source)
					if (selector) rules.push({ declarations: styles, selector, specificity: specificityOf(selector) })
					else ignored(source)
				}
			}
		}
	}
	collect(svg.children)
	return rules.sort((a, b) => a.specificity - b.specificity)
}

function matchesCompound(element: SvgElement, { classes, ids, tag }: Compound): boolean {
	const own = element.attributes.get('class')?.split(/\s+/) ?? []
	return (!tag || tag === element.name) && classes.every((name) => own.includes(name)) && ids.every((id) => id === element.attributes.get('id'))
}

/** Whether the last element of `path`, which starts at the root, matches the selector. */
function matches(path: readonly SvgElement[], selector: readonly Compound[]): boolean {
	const compound = selector.at(-1)!
	if (!path.length || !matchesCompound(path.at(-1)!, compound)) return false
	const outer = selector.slice(0, -1)
	if (!outer.length) return true
	if (compound.child) return matches(path.slice(0, -1), outer)
	return path.some((_element, end) => matches(path.slice(0, end), outer))
}

/**
 * Writes the properties of `<style>` and `style` as attributes, in the order in which they win in CSS.
 *
 * @param svg The `<svg>` element, changed in place.
 * @param warn Receives a message for each rule that cannot become attributes.
 */
export function applyStyles(svg: SvgElement, warn: (message: string) => void): void {
	const rules = styleRules(svg, warn)
	const visit = (element: SvgElement, ancestors: readonly SvgElement[]): void => {
		const path = [...ancestors, element]
		const styles = [...rules.filter(({ selector }) => matches(path, selector)).flatMap((rule) => rule.declarations), ...declarations(element.attributes.get('style') ?? '')]
		for (const important of [false, true]) for (const style of styles) if (style.important === important) element.attributes.set(style.name, style.value)
		for (const child of element.children) if (typeof child !== 'string') visit(child, path)
	}
	visit(svg, [])
}
