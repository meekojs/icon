import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { meekoCli as cli } from '../scripts/meeko-package.mjs'
import { startDevServer } from '../scripts/test-support/dev-server.ts'
import { createFixture } from '../scripts/test-support/fixture.ts'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

/** A consumer project with @meekojs/icon linked and Lucide as a dependency (resolved from this package). */
async function consumer(context) {
	const temporary = join(packageRoot, '.meeko', 'tests')
	const { root, setStop, write: put } = await createFixture(context, temporary, 'consumer-', { links: { '@meekojs/icon': packageRoot } })
	const run = (command) => promisify(execFile)(process.execPath, [cli, command, root], { cwd: packageRoot, windowsHide: true, maxBuffer: 1 << 26, env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=8192' } })
	await put('package.json', JSON.stringify({ type: 'module', private: true, devDependencies: { '@iconify-json/lucide': '*', '@meekojs/icon': '*' } }))
	return { put, root, run, setStop }
}

const config = (icon, extra = '') => `import { defineMeekoConfig } from '@meekojs/meeko/framework'\n\nexport default defineMeekoConfig({\n\tmodules: ['@meekojs/icon'],\n\ticon: ${icon},${extra}\n})\n`

/** The type error of a name outside the union. TypeScript 7.0 adds a suggestion (TS2820) that 7.1 omits for unions as large as a collection (TS2322). */
const unknownName = (name, type) => `TS(?:2820|2322): Type '"${name}"' is not assignable to type '${type}'\\.`

/** Every file of a folder, recursively. */
async function files(directory) {
	const entries = await readdir(directory, { withFileTypes: true })
	return (await Promise.all(entries.map((entry) => (entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)])))).flat()
}

test('meeko check types icon names in templates and in icon.include, and reports a missing collection', { timeout: 240_000 }, async (context) => {
	const { put, root, run } = await consumer(context)
	await put('meeko.config.ts', config(`{ collections: ['lucide'], include: ['lucide:check'] }`))
	await put('app/icons/logo.svg', '<svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>')
	await put('app/pages/index.meeko', '<template><p><UIIcon name="lucide:search" /><UIIcon name="local:logo" label="Meeko" /></p></template>\n')
	await run('check')
	const generated = join(root, '.meeko', 'types', 'modules', '%40meekojs%2Ficon')
	assert.match(await readFile(join(generated, 'names-lucide.d.ts'), 'utf8'), /"lucide:search": true/)
	assert.match(await readFile(join(generated, 'names-local.d.ts'), 'utf8'), /"local:logo": true/)
	assert.match(await readFile(join(generated, 'collections.d.ts'), 'utf8'), /"lucide": true/)
	// A name outside the union is a type error of the template.
	await put('app/pages/index.meeko', '<template><p><UIIcon name="lucide:serch" /></p></template>\n')
	await assert.rejects(run('check'), new RegExp(`index\\.meeko:1:\\d+ ${unknownName('lucide:serch', 'keyof GeneratedIconNames')}`))
	await put('app/pages/index.meeko', '<template><p><UIIcon name="lucide:search" /></p></template>\n')
	// icon.include is typed with the generated names in meeko.config.ts.
	await put('meeko.config.ts', config(`{ collections: ['lucide'], include: ['lucide:chek'] }`))
	await assert.rejects(run('check'), new RegExp(`meeko\\.config\\.ts:5:\\d+ ${unknownName('lucide:chek', 'IconInclude')}.*\\n.*unknown icon "lucide:chek"`))
	// A configured collection that is not installed.
	await put('meeko.config.ts', config(`{ collections: ['lucide', 'no-such-set'] }`))
	await assert.rejects(run('check'), /the collection "no-such-set" of icon\.collections is not installed .*pnpm add -D @iconify-json\/no-such-set/s)
	// Without the module, its declarations are removed.
	await put('meeko.config.ts', "import { defineMeekoConfig } from '@meekojs/meeko/framework'\n\nexport default defineMeekoConfig({})\n")
	await put('app/pages/index.meeko', '<template><p>Sin iconos</p></template>\n')
	await run('check')
	await assert.rejects(readFile(join(generated, 'names-lucide.d.ts')), { code: 'ENOENT' })
})

test('meeko check types the icons of the installed collections and of the subfolders without any option', { timeout: 240_000 }, async (context) => {
	const { put, run } = await consumer(context)
	await put('meeko.config.ts', config('{}'))
	await put('app/icons/brands/acme.svg', '<svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>')
	await put('app/pages/index.meeko', '<template><p><UIIcon name="lucide:search" /><UIIcon name="local:brands-acme" /></p></template>\n')
	await run('check')
	await put('app/pages/index.meeko', '<template><UIIcon name="local:acme" /></template>\n')
	await assert.rejects(run('check'), new RegExp(`index\\.meeko:1:\\d+ ${unknownName('local:acme', 'keyof GeneratedIconNames')}`))
})

test('icon.componentName changes the autoimported component name', { timeout: 240_000 }, async (context) => {
	const { put, run } = await consumer(context)
	await put('meeko.config.ts', config(`{ collections: ['lucide'], componentName: 'Glyph' }`))
	await put('app/pages/index.meeko', '<template><Glyph name="lucide:search" /></template>\n')
	await run('check')
	await put('app/pages/index.meeko', '<template><UIIcon name="lucide:search" /></template>\n')
	await assert.rejects(run('check'), /TS2304: Cannot find name 'UIIcon'/)
})

test('meeko build embeds the SVG at build time, accessible and without inline styles, and bundles only the icons used', { timeout: 240_000 }, async (context) => {
	const { put, root, run } = await consumer(context)
	await put('meeko.config.ts', config(`{ collections: ['lucide'], include: ['lucide:check'] }`, "\n\tserver: { adapter: 'static' },"))
	await put('app/icons/logo.svg', '<svg viewBox="0 0 20 10" onload="alert(1)"><script>alert(1)</script><path d="M0 0h20v10z" fill="#ff0000" style="opacity:.5"/></svg>')
	await put(
		'app/pages/index.meeko',
		`<script server lang="ts">
export const route = definePage({ render: 'prerender' })
</script>
<script lang="ts">
const open = signal(false)
const dynamic = signal<'lucide:check' | 'lucide:search'>('lucide:check')
</script>
<template>
	<main>
		<h1><UIIcon name="lucide:search" /> Buscar</h1>
		<button type="button"><UIIcon name="lucide:trash-2" label="Eliminar" size="20px" /></button>
		<UIIcon bind:name="open.value ? 'lucide:x' : 'lucide:menu'" />
		<UIIcon bind:name="dynamic.value" />
		<UIIcon name="local:logo" />
		<UIIcon name="lucide:trash-2" />
		<UIIcon name="lucide:check" />
	</main>
</template>
`,
	)
	await run('build')
	const output = join(root, '.meeko', 'output', 'static')
	const all = await files(output)
	const html = await readFile(
		all.find((file) => file.endsWith('index.html')),
		'utf8',
	)
	const svgs = html.match(/<svg\b[^>]*>/g)
	assert.equal(svgs.length, 7, html)
	const search = svgs.find((tag) => tag.includes('data-icon="lucide:search"'))
	for (const attribute of ['aria-hidden="true"', 'focusable="false"', 'fill="currentColor"', 'width="1em"', 'height="1em"', 'class="meeko-icon"']) assert.ok(search.includes(attribute), `${attribute} in ${search}`)
	assert.match(search, /viewBox="0 0 24 24"/)
	const trash = svgs.find((tag) => tag.includes('data-icon="lucide:trash-2"'))
	assert.match(trash, /role="img"/)
	assert.match(trash, /aria-label="Eliminar"/)
	assert.doesNotMatch(trash, /aria-hidden/)
	assert.match(trash, /width="20px"/)
	assert.match(
		svgs.find((tag) => tag.includes('data-icon="local:logo"')),
		/width="2em" height="1em"/,
	)
	assert.ok(svgs.some((tag) => tag.includes('data-icon="lucide:menu"')))
	assert.ok(svgs.some((tag) => tag.includes('data-icon="lucide:check"')))
	// No inline style, no script from the local file, the monochrome local icon in currentColor.
	const main = /<main[\s\S]*<\/main>/.exec(html)[0]
	assert.doesNotMatch(main, /style=|<script|onload|#ff0000/)
	assert.match(main, /<path d="M0 0h20v10z" fill="currentColor" opacity="\.5"\/>/)
	assert.match(main, /<path fill="none" stroke="currentColor"[^>]*d="M4 5h16M4 12h16M4 19h16"/)
	// The client bundle has the icons used (and those of include), never the rest of the collection.
	const scripts = (await Promise.all(all.filter((file) => file.endsWith('.js')).map((file) => readFile(file, 'utf8')))).join('\n')
	for (const used of ['lucide:search', 'lucide:trash-2', 'lucide:x', 'lucide:menu', 'lucide:check', 'local:logo']) assert.ok(scripts.includes(used), used)
	for (const unused of ['lucide:zap', 'lucide:house', 'lucide:a-arrow-down']) assert.ok(!scripts.includes(unused), unused)
	// One copy of each drawing, however many times the page uses it and also if icon.include has it.
	for (const drawing of ['M10 11v6m4-6v6m5-11v14', 'M20 6L9 17l-5-5']) assert.equal(scripts.split(drawing).length - 1, 1, drawing)
	assert.doesNotMatch(scripts, /api\.iconify\.design|fetch\(['"`]https/)
	assert.ok(scripts.length < 200_000, `client JavaScript is ${scripts.length} bytes`)
})

test('an unknown literal name fails meeko build with its file and position', { timeout: 240_000 }, async (context) => {
	const { put, run } = await consumer(context)
	await put('meeko.config.mjs', "export default { modules: ['@meekojs/icon'], icon: { collections: ['lucide'] } }\n")
	await put('app/pages/index.meeko', '<template>\n\t<p><UIIcon name="lucide:serch" /></p>\n</template>\n')
	// The type check of meeko build reports it first; the build transform (meeko dev) fails the same way, by position.
	await assert.rejects(run('build'), new RegExp(`index\\.meeko:2:13 ${unknownName('lucide:serch', 'keyof GeneratedIconNames')}`))
})

test('meeko dev picks up new local SVG files and an invalid one only leaves itself out', { timeout: 240_000 }, async (context) => {
	const { put, root, setStop } = await consumer(context)
	const svg = (path) => `<svg viewBox="0 0 10 10"><path d="${path}"/></svg>`
	const page = (name) => `<script lang="ts">\nconst name = signal<string>('${name}')\n</script>\n<template><main><UIIcon bind:name="name.value as 'local:logo'" /></main></template>\n`
	await put('meeko.config.ts', config(`{ include: ['local:*'] }`))
	await put('app/icons/logo.svg', svg('M1 1h1'))
	await put('app/pages/index.meeko', page('local:logo'))
	const { logs, origin, stop } = await startDevServer({ root, cli })
	setStop(stop)
	/** Waits until the page has `expected`: the watcher of `meeko dev` has no event to wait for from here. */
	const shows = async (expected) => {
		let html = ''
		for (const limit = Date.now() + 30_000; Date.now() < limit; await new Promise((done) => setTimeout(done, 200))) {
			html = await fetch(origin).then((response) => response.text())
			if (html.includes(expected)) return
		}
		assert.fail(`${expected} is not in the page:\n${html}\n${logs()}`)
	}
	await shows('d="M1 1h1"')
	await put('app/icons/Bad Name.svg', svg('M9 9'))
	await put('app/icons/themed.svg', '<svg viewBox="0 0 1 1"><style>@media print { path { fill: red } }</style><path d="M0 0"/></svg>')
	await put('app/icons/fresh.svg', svg('M2 2h2'))
	await put('app/pages/index.meeko', page('local:fresh'))
	await shows('d="M2 2h2"')
	assert.match(await readFile(join(root, '.meeko', 'types', 'modules', '%40meekojs%2Ficon', 'names-local.d.ts'), 'utf8'), /"local:fresh": true/)
	await put('app/icons/fresh.svg', svg('M3 3h3'))
	await shows('d="M3 3h3"')
	await put('app/icons/brands/acme.svg', svg('M4 4h4'))
	await put('app/pages/index.meeko', page('local:brands-acme'))
	await shows('d="M4 4h4"')
	assert.match(logs(), /Bad Name\.svg: rename it in kebab-case/)
	assert.match(logs(), /themed\.svg: "@media print" of <style> is ignored/)
})
