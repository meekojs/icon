import { defineMeekoConfig } from '@meekojs/meeko/framework'

export default defineMeekoConfig({
	modules: ['@meekojs/ui', '@meekojs/icon'],
	// include: the icons the theme toggle alternates with bind:name.
	icon: { collections: ['lucide'], include: ['lucide:sun', 'lucide:moon'] },
})
