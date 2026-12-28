#!/usr/bin/env node

import { Context } from '@bld/cordis'
import { pathToFileURL } from 'node:url'
import Loader from '@bld/cordis-plugin-loader'

const ctx = new Context()
ctx.baseUrl = pathToFileURL(process.cwd()).href + '/'

await ctx.plugin(Loader)
await ctx.loader.create({
  name: '@bld/cordis-plugin-include',
  config: {
    path: './cordis.yml',
  },
})
