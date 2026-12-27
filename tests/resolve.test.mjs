import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { collectionIcon, installedCollections, loadCollection, loadSources, resolveIcon, scopeIds } from '../dist/collections.js'
import { iconDeclarations } from '../dist/declarations.js'
import { iconView } from '../dist/index.js'
import { resolveOptions } from '../dist/options.js'
import { missingIconMessage } from '../dist/runtime.js'
import { iconModule, iconModuleNames, transformIconTags } from '../dist/transform.js'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

async function project(files) {
	const temporary = join(packageRoot, '.meeko', 'tests')
	await mkdir(temporary, { recursive: true })
	const root = await mkdtemp(join(temporary, 'unit-'))
	for (const [path, contents] of Object.entries(files)) {
		await mkdir(join(root, path, '..'), { recursive: true })
		await writeFile(join(root, path), contents)
	}
	return root
}

test('options are validated with errors that name the option', () => {
	assert.deepEqual(resolveOptions({}), { collections: undefined, componentName: 'UIIcon', include: [], local: undefined, size: '1em' })
	assert.deepEqual(resolveOptions({ collections: ['lucide', 'lucide'], componentName: 'AppIcon', include: ['lucide:x', 'mdi:*'], size: '20px', local: false }), { collections: ['lucide'], componentName: 'AppIcon', include: ['lucide:x', 'mdi:*'], local: false, size: '20px' })
	assert.throws(() => resolveOptions({ colections: ['lucide'] }), /icon: unknown option colections/)
	assert.throws(() => resolveOptions({ componentName: 'app-icon' }), /invalid componentName/)
	assert.throws(() => resolveOptions({ collections: ['Lucide'] }), /collections must be a list of Iconify prefixes/)
	assert.throws(() => resolveOptions({ collections: ['local'] }), /"local" is reserved/)
	assert.throws(() => resolveOptions({ include: ['search'] }), /invalid include entry "search"/)
	assert.throws(() => resolveOptions({ size: '1em; color: red' }), /invalid size/)
})

test('a collection icon resolves with @iconify/utils, aliases included, and unknown names suggest the closest', () => {
	const lucide = loadCollection(packageRoot, 'lucide')
	assert.ok(lucide.names.length > 1500)
	const search = resolveIcon({ collections: new Map([['lucide', lucide]]), locals: new Map(), localFiles: new Map(), localDirectory: undefined }, 'lucide:search')
	assert.equal(search[0], '0 0 24 24')
	assert.match(search[1], /^<g fill="none" stroke="currentColor"/)
	const alias = Object.keys(lucide.data.aliases ?? {})[0]
	assert.ok(collectionIcon(lucide, alias), `alias ${alias}`)
	const sources = { collections: new Map([['lucide', lucide]]), locals: new Map(), localFiles: new Map(), localDirectory: undefined }
	assert.throws(() => resolveIcon(sources, 'lucide:serch'), /unknown icon "lucide:serch"\. Did you mean lucide:search/)
	assert.throws(() => resolveIcon(sources, 'mdi:home'), /"mdi:home" belongs to the collection "mdi", which is not in icon\.collections/)
	assert.throws(() => resolveIcon(sources, 'local:logo'), /needs a folder of local icons/)
})

test('a configured collection that is not installed is a clear error with the install command', async (context) => {
	const root = await project({ 'package.json': '{"private":true}' })
	context.after(() => rm(root, { recursive: true, force: true }))
	assert.throws(() => loadCollection(root, 'no-such-set'), /the collection "no-such-set" of icon\.collections is not installed .*pnpm add -D @iconify-json\/no-such-set/)
})

test('local SVG files become local:<name>; unknown local names suggest the closest; installed collections come from package.json', async (context) => {
	const root = await project({
		'package.json': JSON.stringify({ devDependencies: { '@iconify-json/lucide': '*', '@iconify-json/mdi': '*', other: '*' } }),
		'app/icons/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><path d="M0 0h20v10z" fill="#123456"/></svg>',
	})
	context.after(() => rm(root, { recursive: true, force: true }))
	assert.deepEqual(installedCollections(root), ['lucide', 'mdi'])
	const sources = loadSources(root, resolveOptions({ collections: ['lucide'] }))
	assert.deepEqual(sources.locals.get('local:logo'), ['0 0 20 10', '<path d="M0 0h20v10z" fill="currentColor"/>'])
	assert.throws(() => resolveIcon(sources, 'local:lgo'), /no lgo\.svg in .*Did you mean local:logo/)
	const declarations = iconDeclarations(sources, installedCollections(root))
	assert.deepEqual([...declarations.keys()], ['names-lucide.d.ts', 'names-local.d.ts', 'collections.d.ts'])
	assert.match(declarations.get('names-local.d.ts'), /"local:logo": true/)
	assert.match(declarations.get('names-lucide.d.ts'), /declare module '@meekojs\/icon' \{\n\tinterface GeneratedIconNames \{\n\t\t"lucide:a-arrow-down": true/)
	assert.match(declarations.get('collections.d.ts'), /"lucide": true\n\t\t"mdi": true/)
	await writeFile(join(root, 'app/icons/Bad Name.svg'), '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>')
	assert.throws(() => loadSources(root, resolveOptions({})), /rename it in kebab-case/)
	assert.throws(() => loadSources(root, resolveOptions({ local: 'missing' })), /icon\.local names a folder that does not exist/)
})

test('without icon.collections, the ones that package.json declares are used, and a missing one only gives a warning', async (context) => {
	const root = await project({ 'package.json': JSON.stringify({ devDependencies: { '@iconify-json/lucide': '*', '@iconify-json/no-such-set': '*' } }) })
	context.after(() => rm(root, { recursive: true, force: true }))
	const warnings = []
	const load = (options) => [...loadSources(root, resolveOptions(options), { onWarning: (message) => warnings.push(message) }).collections.keys()]
	assert.deepEqual(load({}), ['lucide'])
	assert.equal(warnings.length, 1)
	assert.match(warnings[0], /@iconify-json\/no-such-set, but it is not installed/)
	assert.deepEqual(load({ collections: [] }), [])
	assert.throws(() => load({ collections: ['no-such-set'] }), /is not installed/)
})

test('an SVG of a subfolder carries its folders in the name, and two files with the same name are an error', async (context) => {
	const svg = '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'
	const root = await project({ 'app/icons/logo.svg': svg, 'app/icons/brands/x.svg': svg, 'app/icons/brands/social/chat.svg': svg, 'app/icons/brands/notes.txt': '' })
	context.after(() => rm(root, { recursive: true, force: true }))
	const sources = loadSources(root, resolveOptions({}))
	assert.deepEqual([...sources.locals.keys()].sort(), ['local:brands-social-chat', 'local:brands-x', 'local:logo'])
	assert.equal(sources.localFiles.get('local:brands-x'), join(root, 'app/icons/brands/x.svg'))
	assert.throws(() => resolveIcon(sources, 'local:chat'), /Did you mean local:brands-social-chat\?/)
	await writeFile(join(root, 'app/icons/brands-x.svg'), svg)
	assert.throws(() => loadSources(root, resolveOptions({})), /brands-x\.svg.* are both local:brands-x; rename one of them/)
})

test('a link to a folder outside the project is not followed', async (context) => {
	const svg = '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'
	const outside = await project({ 'secret.svg': svg })
	const root = await project({ 'app/icons/logo.svg': svg })
	context.after(() => Promise.all([outside, root].map((folder) => rm(folder, { recursive: true, force: true }))))
	await symlink(outside, join(root, 'app/icons/linked'), 'junction')
	assert.deepEqual([...loadSources(root, resolveOptions({})).locals.keys()], ['local:logo'])
})

test('ids are scoped per icon, deterministically, with their references', () => {
	const body = '<defs><linearGradient id="a"><stop offset="0"/></linearGradient></defs><path fill="url(#a)" href="#a" d="M0 0"/>'
	const scoped = scopeIds(body, 'logos-x')
	assert.equal(scoped, '<defs><linearGradient id="meeko_icon_logos_x_a"><stop offset="0"/></linearGradient></defs><path fill="url(#meeko_icon_logos_x_a)" href="#meeko_icon_logos_x_a" d="M0 0"/>')
	assert.equal(scopeIds(body, 'logos-x'), scoped)
})

test('a chained animation keeps following the scoped ids', () => {
	const body = '<animate id="a" begin="0;b.end-0.1s"/><animate id="b" begin="a.begin+0.2s; a.end" end="ab.end"/>'
	assert.equal(scopeIds(body, 'spin-x'), '<animate id="meeko_icon_spin_x_a" begin="0;meeko_icon_spin_x_b.end-0.1s"/><animate id="meeko_icon_spin_x_b" begin="meeko_icon_spin_x_a.begin+0.2s;meeko_icon_spin_x_a.end" end="ab.end"/>')
})

test('an invalid local SVG throws, or is reported and left out when the caller asks for it', async (context) => {
	const root = await project({ 'app/icons/logo.svg': '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', 'app/icons/Bad Name.svg': '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', 'app/icons/broken.svg': '<svg' })
	context.after(() => rm(root, { recursive: true, force: true }))
	const errors = []
	const sources = loadSources(root, resolveOptions({}), { onInvalid: (error) => errors.push(error.message) })
	assert.deepEqual([...sources.locals.keys()], ['local:logo'])
	assert.equal(errors.length, 2)
	assert.match(errors.join('\n'), /Bad Name\.svg: rename it in kebab-case[\s\S]*broken\.svg/)
})

for (const [form, tag] of [
	['an unquoted name', '<UIIcon name=lucide:x />'],
	['an unquoted name before the end of the tag', '<UIIcon name=lucide:x/>'],
	['double quotes inside a single-quoted bind:name', `<UIIcon bind:name='open.value ? "lucide:x" : other.value' />`],
])
	test(`the transform resolves ${form}`, () => {
		assert.deepEqual(transformIconTags(`<template>${tag}</template>`, () => true)?.names, ['lucide:x'])
	})

test('the transform imports literal names and the literals of bind:name, and nothing in scripts or comments', () => {
	const icons = new Set(['lucide:search', 'lucide:x', 'lucide:menu'])
	const resolve = (name) => {
		if (!icons.has(name)) throw new Error(`icon: unknown icon "${name}"`)
		return true
	}
	const source = `<script lang="ts" generic="T extends Record<string, string>">const s = '<UIIcon name="lucide:search" />'</script>
<template>
	<!-- <UIIcon name="lucide:nope" /> -->
	<UIIcon name="lucide:search" label="Buscar" />
	<UIIcon
		bind:name="open.value ? 'lucide:x' : 'lucide:menu'"
	/>
	<UIIcon name="lucide:search" />
	<UIIcon bind:name="name.value" />
	<UIIconic name="lucide:search" />
</template>
<style>.a::after { content: '<UIIcon name="lucide:nope">' }</style>
`
	const result = transformIconTags(source, resolve)
	assert.deepEqual(result.names.sort(), ['lucide:menu', 'lucide:search', 'lucide:x'])
	assert.equal(result.code.match(/bind:resolved=/g).length, 3)
	assert.ok(result.code.startsWith(`<script lang="ts" generic="T extends Record<string, string>">import { i0 as __meekoIcon2, i1 as __meekoIcon0, i2 as __meekoIcon1 } from 'virtual:meeko-icon/lucide:menu,lucide:search,lucide:x';const s = `), result.code)
	assert.equal(result.code.split(`<UIIcon bind:resolved="{'lucide:search':__meekoIcon0}" name="lucide:search"`).length, 3)
	assert.ok(result.code.includes(`<UIIcon bind:resolved="{'lucide:x':__meekoIcon1,'lucide:menu':__meekoIcon2}"`))
	assert.equal(result.code.split('\n').length, source.split('\n').length, 'every tag keeps its line')
	assert.equal(transformIconTags('<template><p>none</p></template>', resolve), undefined)
	const custom = transformIconTags('<template><Glyph name="lucide:search" /><UIIcon name="lucide:x" /></template>', resolve, 'Glyph')
	assert.equal(custom.code.match(/bind:resolved=/g).length, 1)
	assert.match(custom.code, /<Glyph bind:resolved=.* name="lucide:search"/)
	assert.match(custom.code, /<UIIcon name="lucide:x"/)
	assert.throws(
		() => transformIconTags('<template>\n\t<UIIcon name="lucide:serch" />\n</template>', resolve),
		(error) => {
			assert.match(error.message, /unknown icon "lucide:serch"/)
			assert.equal(error.offset, 12)
			return true
		},
	)
})

test('the imports go to the client script, or to a new one', () => {
	const imported = `import { i0 as __meekoIcon0 } from 'virtual:meeko-icon/lucide:x';`
	const template = '<template><UIIcon name="lucide:x" /></template>'
	const code = (source) => transformIconTags(source, () => true).code
	assert.ok(code(template).startsWith(`<script lang="ts">${imported}</script><template>`))
	const server = '<!-- <script lang="ts"> --><script server lang="ts">const a = 1</script>'
	assert.ok(code(`${server}${template}`).startsWith(`<script lang="ts">${imported}</script>${server}`))
	assert.ok(code(`${server}<script lang="ts">const b = 2</script>${template}`).startsWith(`${server}<script lang="ts">${imported}const b = 2</script>`))
})

test('an icon that the registry of icon.include has is checked, not imported again', () => {
	assert.equal(
		transformIconTags('<template><UIIcon name="lucide:x" /></template>', () => false),
		undefined,
	)
})

test('the module of a component exports its icons in the order of its id', () => {
	assert.equal(
		iconModule(iconModuleNames('lucide:a,local:b'), (name) => ['0 0 1 1', name]),
		'export const i0 = ["0 0 1 1","lucide:a"];\nexport const i1 = ["0 0 1 1","local:b"];\n',
	)
})

test('missingIconMessage gives the icon.include line that makes a dynamic name available', () => {
	const message = missingIconMessage('lucide:nope')
	assert.match(message, /"lucide:nope" is not available/)
	assert.match(message, /Add "lucide:nope" to icon\.include in meeko\.config\.ts: include: \['lucide:nope'\]/)
	assert.match(missingIconMessage('nope'), /Use a "collection:name" entry in icon\.include in meeko\.config\.ts/)
})

test('iconView: decorative by default, accessible with a label, proportional width and an empty fallback', () => {
	const registry = { 'lucide:check': ['0 0 24 24', '<path d="M1 1"/>'], 'local:wide': ['0 0 20 10', '<path d="M2 2"/>'] }
	assert.deepEqual(iconView('lucide:check', undefined, registry, '1em', undefined), { body: '<path d="M1 1"/>', height: '1em', hidden: 'true', label: undefined, missing: false, role: undefined, viewBox: '0 0 24 24', width: '1em' })
	const labelled = iconView('lucide:check', undefined, registry, '1em', 'Hecho')
	assert.deepEqual([labelled.hidden, labelled.role, labelled.label], [undefined, 'img', 'Hecho'])
	assert.equal(iconView('local:wide', undefined, registry, '1.5em', undefined).width, '3em')
	assert.equal(iconView('local:wide', undefined, registry, 'calc(1em + 2px)', undefined).width, undefined)
	assert.equal(iconView('lucide:x', { 'lucide:x': ['0 0 24 24', '<path d="M9 9"/>'] }, registry, '1em', undefined).body, '<path d="M9 9"/>')
	const missing = iconView('lucide:nope', undefined, registry, '1em', '  ')
	assert.deepEqual([missing.missing, missing.body, missing.viewBox, missing.hidden], [true, '', undefined, 'true'])
})
