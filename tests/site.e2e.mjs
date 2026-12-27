import assert from 'node:assert/strict'
import { cp, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

import { meekoCli as cli } from '../scripts/meeko-package.mjs'
import { startDevServer } from '../scripts/test-support/dev-server.ts'
import { createFixture } from '../scripts/test-support/fixture.ts'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const site = fileURLToPath(new URL('./fixtures/site/', import.meta.url))
const output = join(packageRoot, '.meeko', 'screenshots')

/** `meeko dev` of a copy of tests/fixtures/site with this package linked, and a browser to open it. */
async function startSite(context) {
	const fixture = await createFixture(context, join(packageRoot, '.meeko', 'tests'), 'site-', { links: { '@meekojs/icon': packageRoot } })
	await cp(site, fixture.root, { recursive: true })
	await fixture.write('package.json', JSON.stringify({ type: 'module', private: true, devDependencies: { '@iconify-json/lucide': '*', '@meekojs/icon': '*', '@meekojs/ui': '*' } }))
	const { origin, stop } = await startDevServer({ root: fixture.root, cli, startupTimeout: 75_000 })
	fixture.setStop(stop)
	const browser = await chromium.launch(process.env.MEEKO_CHROME_PATH ? { executablePath: process.env.MEEKO_CHROME_PATH } : {})
	context.after(() => browser.close())
	return { browser, origin }
}

/** What the browser paints for each icon of the page. */
function icons(page) {
	return page.evaluate(() =>
		[...globalThis.document.querySelectorAll('main svg.meeko-icon')].map((svg) => {
			const box = svg.getBoundingClientRect()
			const shape = svg.querySelector('path, circle, ellipse, rect, line, polyline, polygon')
			const paint = shape ? globalThis.getComputedStyle(shape) : undefined
			return {
				name: svg.dataset.icon,
				hiddenByApp: svg.classList.contains('fixture-hidden'),
				width: box.width,
				height: box.height,
				color: globalThis.getComputedStyle(svg).color,
				paint: paint && (paint.stroke !== 'none' ? paint.stroke : paint.fill),
				hidden: svg.getAttribute('aria-hidden'),
				role: svg.getAttribute('role'),
				label: svg.getAttribute('aria-label'),
				style: svg.hasAttribute('style'),
				viewBox: svg.viewBox.baseVal ? `${svg.viewBox.baseVal.width}x${svg.viewBox.baseVal.height}` : null,
			}
		}),
	)
}

test('UIIcon in an application: visible in light and dark, accessible label, client navigation and no CSP violations', { timeout: 180_000 }, async (context) => {
	const { browser, origin } = await startSite(context)
	await mkdir(output, { recursive: true })
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
	const problems = []
	page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
	page.on('console', (message) => {
		if (message.type() === 'error' || /Content Security Policy|\[@meekojs\/icon\]/i.test(message.text())) problems.push(`${message.type()}: ${message.text()}`)
	})
	await page.addInitScript(() => {
		globalThis.addEventListener('securitypolicyviolation', (event) => console.error(`Content Security Policy violation: ${event.violatedDirective} ${event.blockedURI}`))
	})

	// SSR: the icons are in the HTML, without inline styles.
	const html = await (await fetch(`${origin}/icons`)).text()
	const main = /<main[\s\S]*<\/main>/.exec(html)[0]
	assert.match(main, /<svg[^>]*data-icon="lucide:search"[^>]*>/)
	assert.match(main, /<svg[^>]*role="img"[^>]*aria-label="Delete"[^>]*data-icon="lucide:trash-2"/)
	assert.doesNotMatch(main.match(/<svg\b[^>]*class="meeko-icon[^>]*>/g).join(''), /style=/)

	// Client navigation from another page keeps the icons and their attributes.
	await page.goto(origin, { waitUntil: 'networkidle' })
	await page.evaluate(() => {
		globalThis.iconNavigationMarker = 'kept'
	})
	await page.getByRole('link', { name: 'Icons', exact: true }).click()
	await page.getByRole('heading', { name: 'Icon', exact: true, level: 1 }).waitFor()
	assert.equal(await page.evaluate(() => globalThis.iconNavigationMarker), 'kept', 'the page opens with client navigation')

	const colors = {}
	for (const theme of ['light', 'dark']) {
		await page.evaluate((value) => {
			globalThis.document.documentElement.dataset.theme = value
		}, theme)
		// After the view transition of the navigation and the color transitions of the theme.
		await page.evaluate(() => Promise.all(globalThis.document.getAnimations().map((animation) => animation.finished.catch(() => {}))))
		const painted = await icons(page)
		assert.ok(painted.length >= 8, JSON.stringify(painted))
		for (const icon of painted.filter(({ hiddenByApp }) => !hiddenByApp)) {
			assert.ok(icon.width > 0 && icon.height > 0, `${icon.name} is visible in ${theme}`)
			assert.equal(icon.paint, icon.color, `${icon.name} paints with currentColor in ${theme}`)
			assert.equal(icon.style, false)
			assert.ok(icon.viewBox && icon.viewBox !== '0x0', `${icon.name} keeps its viewBox`)
		}
		colors[theme] = painted.find((icon) => icon.name === 'lucide:search').color
		await page.screenshot({ path: join(output, `icons-${theme}.png`) })
	}
	assert.notEqual(colors.light, colors.dark, 'the icon follows the text color of each theme')

	// Accessibility: decorative by default, named with label.
	const painted = await icons(page)
	const search = painted.find((icon) => icon.name === 'lucide:search')
	assert.deepEqual([search.hidden, search.role, search.label], ['true', null, null])
	assert.equal(await page.getByRole('img', { name: 'Delete', exact: true }).count(), 1)
	assert.equal(await page.getByRole('img', { name: 'Meeko', exact: true }).count(), 1)

	// Dynamic names: literals of the expression and icons of icon.include.
	const menu = page.getByRole('button', { name: 'Open menu', exact: true })
	assert.equal(await menu.locator('svg').getAttribute('data-icon'), 'lucide:menu')
	await menu.click()
	const close = page.getByRole('button', { name: 'Close menu', exact: true })
	await close.waitFor()
	assert.equal(await close.locator('svg').getAttribute('data-icon'), 'lucide:x')
	assert.ok((await close.locator('svg path').count()) > 0)
	const mode = page.getByRole('button', { name: 'Light mode', exact: true })
	await mode.click()
	const dark = page.getByRole('button', { name: 'Dark mode', exact: true })
	await dark.waitFor()
	assert.equal(await dark.locator('svg').getAttribute('data-icon'), 'lucide:moon')
	assert.ok((await dark.locator('svg path').count()) > 0, 'an icon of icon.include renders after a change')

	assert.deepEqual(problems, [])
})

test('UIIcon gives way to the spinner of a busy UIButton, in an icon-only button too', { timeout: 120_000 }, async (context) => {
	const { browser, origin } = await startSite(context)
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
	await page.goto(`${origin}/icons`, { waitUntil: 'networkidle' })
	// The icon-only <UIButton>: its <UIIcon> is a direct child.
	const button = page.locator('button[aria-label="Remove"]:has(> svg.meeko-icon)')
	const paint = () =>
		button.evaluate((element) => ({
			icon: globalThis.getComputedStyle(element.querySelector('svg.meeko-icon')).display,
			spinner: globalThis.getComputedStyle(element, '::before').animationName,
		}))
	const idle = await paint()
	assert.notEqual(idle.icon, 'none', 'the icon shows while the button is idle')
	assert.equal(idle.spinner, 'none')
	// <UIButton loading> sets aria-busy; the spinner takes the place of the icon instead of sitting next to it.
	await button.evaluate((element) => element.setAttribute('aria-busy', 'true'))
	const busy = await paint()
	assert.equal(busy.icon, 'none')
	assert.notEqual(busy.spinner, 'none')
})

test('a layered rule of the application hides an icon, and a busy button without a spinner keeps its own', { timeout: 120_000 }, async (context) => {
	const { browser, origin } = await startSite(context)
	const page = await browser.newPage()
	await page.goto(`${origin}/icons`, { waitUntil: 'networkidle' })
	const display = (selector) => page.locator(selector).evaluate((element) => globalThis.getComputedStyle(element).display)
	assert.equal(await display('.fixture-hidden'), 'none')
	assert.equal(await display('button[aria-label="Refresh"] > svg'), 'inline-block')
})

test('the icon stays above the resets and under the application, whatever sheet comes first', { timeout: 60_000 }, async (context) => {
	const browser = await chromium.launch(process.env.MEEKO_CHROME_PATH ? { executablePath: process.env.MEEKO_CHROME_PATH } : {})
	context.after(() => browser.close())
	const page = await browser.newPage()
	const icon = await readFile(join(packageRoot, 'src/app/styles/icon.css'), 'utf8')
	const preflight = await readFile(join(packageRoot, 'node_modules/tailwindcss/preflight.css'), 'utf8')
	const reset = 'svg { display: block; vertical-align: middle }'
	const sheets = {
		tailwind: `@layer theme, base, components, utilities; @layer base { ${preflight} }`,
		// The order that @meekojs/ui 3 declares in its layers.css.
		ui: `@layer ui-reset, theme, base, ui, components, utilities; @layer ui-reset { ${reset} }`,
		'own reset': `@layer reset, base, components; @layer reset { ${reset} }`,
	}
	const app = '@layer components { .app { display: none } }'
	for (const [name, sheet] of Object.entries(sheets)) {
		for (const order of [
			[icon, sheet, app],
			[sheet, icon, app],
		]) {
			await page.setContent(`${order.map((css) => `<style>${css}</style>`).join('')}<svg class="meeko-icon"></svg><svg class="meeko-icon app"></svg><button class="ui-button" aria-busy="true"><svg class="meeko-icon"></svg></button>`)
			const [plain, hidden, busy] = await page.locator('svg').evaluateAll((icons) => icons.map((element) => globalThis.getComputedStyle(element)).map(({ display, verticalAlign }) => ({ display, verticalAlign })))
			const label = `${name}, ${order[0] === icon ? 'icon first' : 'icon after'}`
			assert.equal(plain.display, 'inline-block', label)
			assert.notEqual(plain.verticalAlign, 'middle', label)
			assert.equal(hidden.display, 'none', label)
			assert.equal(busy.display, 'none', `${label}, busy button of @meekojs/ui 3`)
		}
	}
})
