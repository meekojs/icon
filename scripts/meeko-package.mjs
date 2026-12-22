import { fileURLToPath } from 'node:url'

/** The `meeko` CLI of the installed `@meekojs/meeko`: the only place that knows where its files are. */
export const meekoCli = fileURLToPath(new URL('./cli.js', import.meta.resolve('@meekojs/meeko')))
