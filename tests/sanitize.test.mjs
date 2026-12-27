import assert from 'node:assert/strict'
import test from 'node:test'

import { sanitizeSvg } from '../dist/sanitize.js'

test('dangerous elements and attributes are removed', () => {
	const [viewBox, body] = sanitizeSvg(
		`<?xml version="1.0" encoding="UTF-8"?>
<!-- exported -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="alert(1)" style="color:red" class="x">
	<title>Logo</title>
	<script>alert(1)</script>
	<style>path { fill: red }</style>
	<foreignObject><div>html</div></foreignObject>
	<a href="https://example.com"><path d="M9 9"/></a>
	<image href="https://example.com/x.png"/>
	<animate attributeName="d"/>
	<path d="M0 0h24v24z" onclick="steal()" style="fill:red" data-x="1" fill="#000"/>
	<use href="https://evil.example/s.svg#a"/>
	<use xlink:href="#ok"/>
	<rect id="ok" width="2" height="2" fill="url(https://evil.example/#p)"/>
</svg>`,
		'logo.svg',
	)
	assert.equal(viewBox, '0 0 24 24')
	assert.equal(body, '<path d="M0 0h24v24z" fill="currentColor"/><use/><use xlink:href="#ok"/><rect id="ok" width="2" height="2"/>')
	for (const forbidden of ['script', 'style', 'onload', 'onclick', 'foreignObject', 'image', 'animate', 'title', 'https:', 'class', 'data-x']) assert.ok(!body.includes(forbidden), forbidden)
})

test('monochrome icons take currentColor; multicolor icons keep their colors and internal gradients', () => {
	assert.equal(sanitizeSvg('<svg viewBox="0 0 2 2"><path d="M0 0" fill="#111"/><circle r="1" stroke="#111" fill="none"/></svg>', 'a.svg')[1], '<path d="M0 0" fill="currentColor"/><circle r="1" stroke="currentColor" fill="none"/>')
	const colorful = sanitizeSvg('<svg viewBox="0 0 2 2"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><path d="M0 0" fill="url(#g)"/></svg>', 'b.svg')[1]
	assert.equal(colorful, '<defs><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><path d="M0 0" fill="url(#g)"/>')
})

test('presentation attributes of the root are kept on a group; viewBox may come from width and height', () => {
	const [viewBox, body] = sanitizeSvg('<svg width="16" height="16px" fill="none" stroke="#333" stroke-width="2"><path d="M1 1"/></svg>', 'c.svg')
	assert.equal(viewBox, '0 0 16 16')
	assert.equal(body, '<g fill="none" stroke="currentColor" stroke-width="2"><path d="M1 1"/></g>')
})

test('invalid files fail with the file name', () => {
	assert.throws(() => sanitizeSvg('<svg><path d="M0 0"/></svg>', 'd.svg'), /icon: d\.svg: needs a viewBox/)
	assert.throws(() => sanitizeSvg('<div></div>', 'e.svg'), /exactly one <svg> element/)
	assert.throws(() => sanitizeSvg('<svg viewBox="0 0 1 1"><path></svg>', 'f.svg'), /unexpected <\/svg>/)
	assert.throws(() => sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', 'g.svg'), /internal subset/)
	assert.throws(() => sanitizeSvg('<svg viewBox="0 0 1 1"><script>x</script></svg>', 'h.svg'), /no drawable content/)
})

test('entities in text and attributes are decoded and escaped again', () => {
	assert.equal(sanitizeSvg('<svg viewBox="0 0 9 9"><text x="1" font-family="A &amp; B">a &lt; b</text></svg>', 'i.svg')[1], '<text x="1" font-family="A &amp; B">a &lt; b</text>')
})

const drawing = (content, root = '') => sanitizeSvg(`<svg viewBox="0 0 9 9"${root}>${content}</svg>`, 'x.svg')[1]

for (const [name, value] of [
	['image-set', "image-set('https://evil.example/x.png' 1x)"],
	['a vendor image-set', "-webkit-image-set('https://evil.example/x.png' 1x)"],
	['src', "src('https://evil.example/x.svg')"],
	['an escaped url', 'u\\72l(https://evil.example/m.svg#a)'],
	['an unclosed url', 'url(https://evil.example/m.svg#a'],
	['an external url after an internal one', 'url(#a), url(https://evil.example/m.svg#a)'],
	['an entity in the scheme', 'url(&#104;ttps://evil.example/m.svg#a)'],
])
	test(`a reference outside the icon is removed: ${name}`, () => {
		assert.equal(drawing(`<path mask="${value}" d="M1 1"/>`), '<path d="M1 1"/>')
		assert.equal(drawing(`<path style="mask:${value}" d="M1 1"/>`), '<path d="M1 1"/>')
		assert.equal(drawing(`<style>path{mask:${value}}</style><path d="M1 1"/>`), '<path d="M1 1"/>')
	})

test('transforms, color functions and internal references are kept', () => {
	const body = '<g transform="translate(1 2) rotate(45)"><path fill="rgb(1, 2, 3)" d="M1 1"/><path fill="hsl(10 20% 30%)" mask="url(#m)" d="M2 2"/></g>'
	assert.equal(drawing(body), body)
})

for (const [name, content, expected] of [
	['a white mask keeps its luminance', '<mask id="m"><rect fill="white"/></mask><path mask="url(#m)" fill="#111" d="M1 1"/>', '<mask id="m"><rect fill="white"/></mask><path mask="url(#m)" fill="currentColor" d="M1 1"/>'],
	['a white clip path does not count as a color', '<path clip-path="url(#c)" fill="#111" d="M1 1"/><clipPath id="c"><rect fill="white"/></clipPath>', '<path clip-path="url(#c)" fill="currentColor" d="M1 1"/><clipPath id="c"><rect fill="white"/></clipPath>'],
	['the default black counts next to another color', '<path d="M1 1"/><path fill="red" d="M2 2"/>', '<g fill="#000"><path d="M1 1"/><path fill="red" d="M2 2"/></g>'],
	['a mask keeps the paint that it inherits', '<g fill="#fff"><mask id="m"><path d="M1 1"/></mask><path mask="url(#m)" d="M2 2"/></g>', '<g fill="currentColor"><mask id="m" fill="#fff"><path d="M1 1"/></mask><path mask="url(#m)" d="M2 2"/></g>'],
	['a mask keeps the default black', '<mask id="m"><path fill="#fff" d="M1 1"/><path d="M2 2"/></mask><path mask="url(#m)" d="M3 3"/>', '<mask id="m" fill="#000"><path fill="#fff" d="M1 1"/><path d="M2 2"/></mask><path mask="url(#m)" d="M3 3"/>'],
	['a shape of <defs> takes the color of its <use>', '<defs><path id="a" d="M1 1"/></defs><use href="#a" fill="red"/>', '<defs><path id="a" d="M1 1"/></defs><use href="#a" fill="currentColor"/>'],
	['a <use> without a color is black next to another color', '<defs><path id="a" d="M1 1"/></defs><use href="#a"/><path fill="red" d="M2 2"/>', '<g fill="#000"><defs><path id="a" d="M1 1"/></defs><use href="#a"/><path fill="red" d="M2 2"/></g>'],
	['one color written in several ways is one color', '<path fill="#000" d="M1 1"/><path fill="black" d="M2 2"/><path fill="rgb(0, 0, 0)" d="M3 3"/><path d="M4 4"/>', '<path fill="currentColor" d="M1 1"/><path fill="currentColor" d="M2 2"/><path fill="currentColor" d="M3 3"/><path d="M4 4"/>'],
	['a line drawing without fill="none" is monochrome', '<path stroke="#333" d="M1 1"/>', '<path stroke="currentColor" d="M1 1"/>'],
	['the rules of <style> become attributes', '<style>/* x */ .a, .b { fill: red } .b { fill: blue !important; behavior: url(x) } @media (prefers-color-scheme: dark) { .a { fill: white } }</style><path class="a" d="M1 1"/><path class="b" d="M2 2"/>', '<path d="M1 1" fill="red"/><path d="M2 2" fill="blue"/>'],
	['a <style> in CDATA works too', '<style><![CDATA[#a{fill:red}]]></style><path id="a" d="M1 1"/><path fill="blue" d="M2 2"/>', '<path id="a" d="M1 1" fill="red"/><path fill="blue" d="M2 2"/>'],
	['style wins over <style>, and <style> over attributes', '<style>path{fill:blue;stroke:blue}</style><path fill="green" style="fill:red" d="M1 1"/>', '<path fill="red" d="M1 1" stroke="blue"/>'],
])
	test(`colors: ${name}`, () => assert.equal(drawing(content), expected))

for (const [name, css, content, expected] of [
	['descendants', '.a .b{fill:red}', '<g class="a"><g><path class="b" d="M1 1"/></g></g><path class="b" fill="blue" d="M2 2"/>', '<g><g><path d="M1 1" fill="red"/></g></g><path fill="blue" d="M2 2"/>'],
	['children', '.a>path{fill:red}', '<g class="a"><path d="M1 1"/><g><path fill="blue" d="M2 2"/></g></g>', '<g><path d="M1 1" fill="red"/><g><path fill="blue" d="M2 2"/></g></g>'],
	['a tag with classes', 'path.a.b{fill:red}', '<path class="b a" d="M1 1"/><path class="a" fill="blue" d="M2 2"/>', '<path d="M1 1" fill="red"/><path fill="blue" d="M2 2"/>'],
	['the most specific rule wins, not the last', '#x{fill:red}g .a{fill:blue}.a{fill:green}', '<g><path id="x" class="a" d="M1 1"/><path class="a" d="M2 2"/></g>', '<g><path id="x" d="M1 1" fill="red"/><path d="M2 2" fill="blue"/></g>'],
	['!important wins over a more specific rule and over style', 'path{fill:red!important}.a{fill:blue}', '<path class="a" style="fill:green" d="M1 1"/><path fill="blue" d="M2 2" class="b"/><circle fill="blue" r="1"/>', '<path d="M1 1" fill="red"/><path fill="red" d="M2 2"/><circle fill="blue" r="1"/>'],
])
	test(`selectors of <style>: ${name}`, () => {
		const warnings = []
		assert.equal(sanitizeSvg(`<svg viewBox="0 0 9 9"><style>${css}</style>${content}</svg>`, 'x.svg', (message) => warnings.push(message))[1], expected)
		assert.deepEqual(warnings, [])
	})

test('a rule of <style> that cannot become attributes gives a warning with its file and its selector', () => {
	const warnings = []
	const css = '@charset "utf-8"; @media (prefers-color-scheme: dark) { path { fill: white } } path:hover, .a + .b { fill: red } .c:hover { cursor: pointer }'
	assert.equal(sanitizeSvg(`<svg viewBox="0 0 9 9"><style>${css}</style><path d="M1 1"/></svg>`, 'x.svg', (message) => warnings.push(message))[1], '<path d="M1 1"/>')
	assert.deepEqual(
		warnings.map((warning) => /^icon: x\.svg: "(.*)" of <style> is ignored/.exec(warning)?.[1]),
		['@media (prefers-color-scheme: dark)', 'path:hover', '.a + .b'],
	)
})
