// The rules of the Meeko monorepo that apply to this package, including .meeko scripts and templates.
import { defineEslint } from '@meekojs/eslint-plugin'
import globals from 'globals'

export default defineEslint(
	{
		unusedImports: true,
		rules: {
			'meeko/order-macros': 'error',
			'meeko/padding-line-between-macros': 'error',
			'meeko/order-sections': 'error',
			'meeko/prefer-static-bindings': 'error',
			'meeko/attributes-order': 'error',
			'meeko/html-self-closing': 'error',
			'meeko/button-has-type': 'error',
			// Only imports are kept in order: without the option defineEslint sorts them and nothing else.
			'perfectionist/sort-imports': 'error',
			'perfectionist/sort-named-imports': 'error',
			'@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'separate-type-imports' }],
		},
		ignores: ['**/dist/**', '**/.meeko/**', '.claude/**', '.codex/**', '.worktrees/**', '.serena/**', '.pnpm-store/**', '**/*.generated.ts', '**/*.d.meeko.ts'],
	},

	{
		name: 'meeko/defaults',
		linterOptions: {
			// Stale eslint-disable comments fail, so every exception stays justified.
			reportUnusedDisableDirectives: 'error',
		},
		rules: {
			// Unused bindings are errors, but a leading underscore marks a deliberately ignored one.
			'unused-imports/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					destructuredArrayIgnorePattern: '^_',
					ignoreRestSiblings: true,
				},
			],
			// Tests declare `let child` before the cleanup callback that closes it and assign it later.
			'prefer-const': ['error', { ignoreReadBeforeAssign: true }],
			// Sanitizers and validators match control characters on purpose.
			'no-control-regex': 'off',
		},
	},
	{
		// typescript-eslint only registers its plugin for these files, so its rules cannot go above.
		name: 'meeko/typescript',
		files: ['**/*.{ts,tsx,mts,cts,meeko}'],
		rules: { '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'always' }] },
	},
	{
		name: 'meeko/source-imports',
		files: ['src/**/*.{ts,meeko}'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: ['./*.js', './**/*.js', '../*.js', '../**/*.js'],
							message: 'Use extensionless relative imports in TypeScript source; the build adds ESM extensions.',
						},
					],
				},
			],
		},
	},
	{
		name: 'meeko/tests',
		files: ['tests/**'],
		// Tests create synthetic component contexts inside node:test callbacks.
		rules: { 'meeko/rules-of-composables': 'off' },
	},
	// Runtime globals. Only JavaScript files need them: typescript-eslint turns `no-undef` off for
	// TypeScript and .meeko, where the compiler already resolves every name.
	{
		name: 'meeko/node',
		files: ['**/*.{cjs,mjs}', 'scripts/**', 'tests/**'],
		languageOptions: { globals: { ...globals.node } },
	},
)
