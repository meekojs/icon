import type { IconData } from './index'
import type { SvgElement, SvgNode } from './svg-styles'

import { applyStyles } from './svg-styles'

/**
 * Sanitizer for the project's own SVG files. It keeps an allowlist of shape, gradient and
 * clipping elements with their geometric and presentation attributes, and drops everything that
 * can run code, load a resource or style the page: `<script>`, `<style>`, `<foreignObject>`,
 * `<image>`, `<a>`, animations, `on*` handlers, `style`, `class` and any reference outside the
 * icon (`href` and `url(...)` only point at `#id`). The presentation properties of `style` and of
 * `<style>` become attributes first (svg-styles.ts), so the drawing keeps its look. Monochrome icons
 * are normalized to `currentColor`, so they take the color of the text; the others keep all theirs,
 * the black of the shapes without a `fill` included.
 */

const elements = new Set([
	'circle',
	'clipPath',
	'defs',
	'ellipse',
	'g',
	'line',
	'linearGradient',
	'mask',
	'path',
	'pattern',
	'polygon',
	'polyline',
	'radialGradient',
	'rect',
	'stop',
	'symbol',
	'text',
	'tspan',
	'use',
])

const attributes = new Set([
	'clip-path',
	'clip-rule',
	'clipPathUnits',
	'color',
	'cx',
	'cy',
	'd',
	'display',
	'dominant-baseline',
	'dx',
	'dy',
	'fill',
	'fill-opacity',
	'fill-rule',
	'font-family',
	'font-size',
	'font-style',
	'font-weight',
	'fr',
	'fx',
	'fy',
	'gradientTransform',
	'gradientUnits',
	'height',
	'href',
	'id',
	'letter-spacing',
	'mask',
	'maskContentUnits',
	'maskUnits',
	'offset',
	'opacity',
	'paint-order',
	'pathLength',
	'patternContentUnits',
	'patternTransform',
	'patternUnits',
	'points',
	'preserveAspectRatio',
	'r',
	'rx',
	'ry',
	'shape-rendering',
	'spreadMethod',
	'stop-color',
	'stop-opacity',
	'stroke',
	'stroke-dasharray',
	'stroke-dashoffset',
	'stroke-linecap',
	'stroke-linejoin',
	'stroke-miterlimit',
	'stroke-opacity',
	'stroke-width',
	'text-anchor',
	'transform',
	'vector-effect',
	'viewBox',
	'visibility',
	'width',
	'x',
	'x1',
	'x2',
	'xlink:href',
	'y',
	'y1',
	'y2',
])

/** Presentation attributes of the root `<svg>` that its children inherit: kept on a wrapping `<g>`. */
const inherited = new Set(['clip-rule', 'color', 'fill', 'fill-opacity', 'fill-rule', 'opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width'])

/** Paint attributes whose colors decide whether an icon is monochrome. */
const paints = new Set(['color', 'fill', 'stop-color', 'stroke'])

/** Elements that paint their inside in black when nothing sets their `fill`. */
const filled = new Set(['circle', 'ellipse', 'path', 'polygon', 'polyline', 'rect', 'text'])

/** The `fill` of a shape that nothing colors. */
const black = '#000'

/** Elements whose content is only drawn where a `<use>` names it. */
const templates = new Set(['defs', 'pattern', 'symbol'])

/** Elements whose colors are never seen: a mask uses their luminance and a clip path only their shape. */
const unpainted = new Set(['clipPath', 'mask'])

/** CSS functions that cannot load anything. `url(#id)` is checked apart. */
const functions = new Set(['calc', 'circle', 'color', 'color-mix', 'ellipse', 'hsl', 'hsla', 'hwb', 'inset', 'lab', 'lch', 'matrix', 'oklab', 'oklch', 'path', 'polygon', 'rgb', 'rgba', 'rotate', 'scale', 'skewx', 'skewy', 'translate'])

/** Elements dropped with all their content. */
const dropped = new Set(['a', 'animate', 'animateMotion', 'animateTransform', 'audio', 'desc', 'discard', 'feImage', 'filter', 'foreignObject', 'iframe', 'image', 'metadata', 'script', 'set', 'style', 'title', 'video'])

/** An error that names the file and what is wrong with it. */
function invalid(file: string, message: string): never {
	throw new TypeError(`icon: ${file}: ${message}`)
}

function decode(value: string): string {
	return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
		const lower = code.toLowerCase()
		if (lower === 'amp') return '&'
		if (lower === 'lt') return '<'
		if (lower === 'gt') return '>'
		if (lower === 'quot') return '"'
		if (lower === 'apos') return "'"
		const point = lower.startsWith('#x') ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10)
		return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity
	})
}

function escapeText(value: string): string {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function escapeAttribute(value: string): string {
	return escapeText(value).replaceAll('"', '&quot;')
}

/** Parses the markup of an SVG file into a tree; comments and processing instructions are dropped, and CDATA is text. */
function parse(source: string, file: string): SvgElement {
	const root: SvgElement = { attributes: new Map(), children: [], name: '#root' }
	const stack: SvgElement[] = [root]
	let index = 0
	while (index < source.length) {
		const open = source.indexOf('<', index)
		const text = source.slice(index, open < 0 ? source.length : open)
		if (text) stack.at(-1)!.children.push(decode(text))
		if (open < 0) break
		if (source.startsWith('<!--', open)) {
			const end = source.indexOf('-->', open + 4)
			if (end < 0) invalid(file, 'unclosed comment')
			index = end + 3
			continue
		}
		if (source.startsWith('<![CDATA[', open)) {
			const end = source.indexOf(']]>', open)
			if (end < 0) invalid(file, 'unclosed CDATA section')
			stack.at(-1)!.children.push(source.slice(open + '<![CDATA['.length, end))
			index = end + 3
			continue
		}
		if (source.startsWith('<?', open) || source.startsWith('<!', open)) {
			// A DOCTYPE with an internal subset can define entities: refuse it instead of guessing.
			const end = source.indexOf('>', open)
			if (end < 0) invalid(file, 'unclosed declaration')
			if (source.slice(open, end).includes('[')) invalid(file, 'DOCTYPE with an internal subset is not allowed')
			index = end + 1
			continue
		}
		if (source.startsWith('</', open)) {
			const end = source.indexOf('>', open)
			if (end < 0) invalid(file, 'unclosed end tag')
			const name = source.slice(open + 2, end).trim()
			const element = stack.pop()
			if (!element || element === root || element.name !== name) invalid(file, `unexpected </${name}>`)
			index = end + 1
			continue
		}
		const tag = /^<([A-Za-z][\w:.-]*)/.exec(source.slice(open))
		if (!tag) invalid(file, `invalid markup at offset ${open}`)
		const element: SvgElement = { attributes: new Map(), children: [], name: tag[1]! }
		let cursor = open + tag[0].length
		const attribute = /\s*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y
		for (;;) {
			const close = /^\s*(\/?)>/.exec(source.slice(cursor))
			if (close) {
				cursor += close[0].length
				stack.at(-1)!.children.push(element)
				if (!close[1]) stack.push(element)
				break
			}
			attribute.lastIndex = cursor
			const match = attribute.exec(source)
			if (!match) invalid(file, `invalid attribute in <${element.name}>`)
			element.attributes.set(match[1]!, decode(match[2] ?? match[3] ?? match[4] ?? ''))
			cursor = attribute.lastIndex
		}
		index = cursor
	}
	if (stack.length > 1) invalid(file, `unclosed <${stack.at(-1)!.name}>`)
	return root
}

/** Whether an attribute value refers only to the icon itself. */
function safeValue(name: string, value: string): boolean {
	const lower = value.toLowerCase().replace(/\s+/g, '')
	// A backslash can write any CSS name, `url` included, in a way the checks below do not see.
	if (/javascript:|vbscript:|data:|@import|[<>\\]/.test(lower)) return false
	if (name === 'href' || name === 'xlink:href') return /^#[\w:.-]+$/.test(value.trim())
	// Any other function, an unclosed or external `url(` included, may load a resource.
	const rest = lower.replace(/url\((['"]?)#[\w:.-]+\1\)/g, '')
	return [...rest.matchAll(/([\w-]*)\(/g)].every((match) => functions.has(match[1]!))
}

function isColor(value: string): boolean {
	const lower = value.trim().toLowerCase()
	return !!lower && !['currentcolor', 'inherit', 'none', 'transparent'].includes(lower) && !lower.startsWith('url(')
}

/** One spelling for the usual ways to write a color: `#000`, `#000000`, `black` and `rgb(0, 0, 0)`. */
function normalizeColor(value: string): string {
	const color = value.trim().toLowerCase().replace(/\s+/g, '')
	if (color === 'black') return '#000000'
	if (color === 'white') return '#ffffff'
	if (/^#[\da-f]{3}$/.test(color)) return color.replace(/[\da-f]/g, '$&$&')
	const rgb = /^rgb\((\d{1,3}),(\d{1,3}),(\d{1,3})\)$/.exec(color)
	return rgb
		? `#${rgb
				.slice(1)
				.map((channel) => Number(channel).toString(16).padStart(2, '0'))
				.join('')}`
		: color
}

/** What {@link scanPaints} finds in a tree. */
interface Paints {
	readonly colors: Set<string>
	/** Whether some shape has no `fill`, neither its own nor inherited: it is black. */
	implicitFill: boolean
}

/** The colors that a tree paints, with the black of the shapes that nothing colors. `targets` are its elements by id, for `<use>`. */
function scanPaints(nodes: readonly SvgNode[], targets: ReadonlyMap<string, SvgElement>, inheritedFill?: string, inheritedStroke?: string): Paints {
	const paint: Paints = { colors: new Set(), implicitFill: false }
	const used = new Set<string>()
	const visit = (children: readonly SvgNode[], drawn: boolean, outerFill?: string, outerStroke?: string): void => {
		for (const node of children) {
			if (typeof node === 'string' || unpainted.has(node.name) || dropped.has(node.name)) continue
			const fill = node.attributes.get('fill') ?? outerFill
			const stroke = node.attributes.get('stroke') ?? outerStroke
			for (const [name, value] of node.attributes) if (paints.has(name) && isColor(value)) paint.colors.add(normalizeColor(value))
			if (drawn && filled.has(node.name) && fill === undefined) {
				paint.implicitFill = true
				// A line drawing that forgets fill="none" is still an icon of one color.
				if (stroke === undefined || stroke === 'none') paint.colors.add('#000000')
			}
			visit(node.children, drawn && !templates.has(node.name), fill, stroke)
			if (node.name !== 'use' || !drawn) continue
			// What <use> draws inherits from it, not from where it is written.
			const id = (node.attributes.get('href') ?? node.attributes.get('xlink:href') ?? '').trim().slice(1)
			const target = targets.get(id)
			const key = JSON.stringify([id, fill, stroke])
			if (!target || used.has(key)) continue
			used.add(key)
			if (target.name === 'symbol') visit(target.children, true, target.attributes.get('fill') ?? fill, target.attributes.get('stroke') ?? stroke)
			else visit([target], true, fill, stroke)
		}
	}
	visit(nodes, true, inheritedFill, inheritedStroke)
	return paint
}

/** The elements of a tree by id. */
function elementsById(nodes: readonly SvgNode[], found = new Map<string, SvgElement>()): Map<string, SvgElement> {
	for (const node of nodes) {
		if (typeof node === 'string') continue
		const id = node.attributes.get('id')
		if (id !== undefined && !found.has(id)) found.set(id, node)
		elementsById(node.children, found)
	}
	return found
}

/** Writes in each mask the paint that it inherits, before that paint becomes the color of the text: a mask needs its own luminance. */
function fixMaskPaints(nodes: readonly SvgNode[], targets: ReadonlyMap<string, SvgElement>, inheritedFill?: string, inheritedStroke?: string): void {
	for (const node of nodes) {
		if (typeof node === 'string') continue
		const fill = node.attributes.get('fill') ?? inheritedFill
		const stroke = node.attributes.get('stroke') ?? inheritedStroke
		if (node.name === 'mask') {
			if (scanPaints(node.children, targets, node.attributes.get('fill')).implicitFill) node.attributes.set('fill', fill ?? black)
			if (stroke !== undefined) node.attributes.set('stroke', stroke)
		} else fixMaskPaints(node.children, targets, fill, stroke)
	}
}

function serialize(nodes: readonly SvgNode[], monochrome: boolean): string {
	let output = ''
	for (const node of nodes) {
		if (typeof node === 'string') {
			output += escapeText(node.replace(/\s+/g, ' '))
			continue
		}
		if (dropped.has(node.name) || !elements.has(node.name)) continue
		const recolor = monochrome && !unpainted.has(node.name)
		const kept: string[] = []
		for (const [name, raw] of node.attributes) {
			if (!attributes.has(name) || !safeValue(name, raw)) continue
			const value = recolor && paints.has(name) && isColor(raw) ? 'currentColor' : raw
			kept.push(` ${name}="${escapeAttribute(value)}"`)
		}
		const children = serialize(node.children, recolor)
		output += children ? `<${node.name}${kept.join('')}>${children}</${node.name}>` : `<${node.name}${kept.join('')}/>`
	}
	return output.replace(/>\s+</g, '><').trim()
}

function dimension(value: string | undefined): number | undefined {
	const match = value && /^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(value)
	return match ? Number(match[1]) : undefined
}

/**
 * Cleans an SVG file of the project and returns its `viewBox` and content, ready to embed.
 *
 * @param source Text of the SVG file.
 * @param file Name of the file, for the errors.
 * @param warn Receives a message for each part of its styles that is ignored.
 * @returns The icon, monochrome ones normalized to `currentColor`.
 * @throws {TypeError} If the file is not a single `<svg>` element or has no usable `viewBox`.
 */
export function sanitizeSvg(source: string, file: string, warn: (message: string) => void = () => {}): IconData {
	const root = parse(source.replace(/^\uFEFF/, ''), file)
	const svgs = root.children.filter((node): node is SvgElement => typeof node !== 'string')
	if (svgs.length !== 1 || svgs[0]!.name !== 'svg') invalid(file, 'must contain exactly one <svg> element')
	const svg = svgs[0]!
	applyStyles(svg, (message) => warn(`icon: ${file}: ${message}`))
	let viewBox = svg.attributes
		.get('viewBox')
		?.trim()
		.split(/[\s,]+/)
		.map(Number)
	if (!viewBox) {
		const width = dimension(svg.attributes.get('width'))
		const height = dimension(svg.attributes.get('height'))
		if (width && height) viewBox = [0, 0, width, height]
	}
	if (!viewBox || viewBox.length !== 4 || viewBox.some((value) => !Number.isFinite(value)) || viewBox[2]! <= 0 || viewBox[3]! <= 0) invalid(file, 'needs a viewBox (or a numeric width and height)')
	const targets = elementsById([svg])
	const { colors, implicitFill } = scanPaints([svg], targets)
	const monochrome = colors.size <= 1
	if (monochrome) fixMaskPaints([svg], targets)
	// The <svg> of the page has fill="currentColor", which these shapes would inherit.
	else if (implicitFill) svg.attributes.set('fill', black)
	const wrapper = new Map<string, string>()
	for (const [name, value] of svg.attributes) if (inherited.has(name)) wrapper.set(name, value)
	const content: SvgElement = wrapper.size ? { attributes: wrapper, children: svg.children, name: 'g' } : { attributes: new Map(), children: svg.children, name: '#fragment' }
	const body = content.name === 'g' ? serialize([content], monochrome) : serialize(content.children, monochrome)
	if (!body) invalid(file, 'has no drawable content after sanitizing')
	return [viewBox.join(' '), body]
}
