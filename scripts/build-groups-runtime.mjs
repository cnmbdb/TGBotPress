import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../',import.meta.url))
const source = join(repo,'packages/plugin-groups/src')
const targets = ['join-runtime','verification-api','group-discovery','group-updates','group-api']
const declarations = await mkdtemp(join(tmpdir(),'groups-runtime-dts-'))
try {
  for(const name of targets) await build({entryPoints:[join(source,name+'.source.ts')],outfile:join(source,name+'.js'),format:'esm',platform:'node',target:'es2022',logLevel:'warning'})
  execFileSync(process.execPath,[join(repo,'node_modules/typescript/bin/tsc'),'--ignoreConfig','--declaration','--emitDeclarationOnly','--skipLibCheck','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--types','node','--outDir',declarations,...targets.map(name=>join(source,name+'.source.ts'))],{cwd:repo,stdio:'inherit'})
  for(const name of targets) await cp(join(declarations,name+'.source.d.ts'),join(source,name+'.d.ts'))
} finally { await rm(declarations,{recursive:true,force:true}) }
