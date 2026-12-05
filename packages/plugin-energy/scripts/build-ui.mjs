import { build } from 'esbuild'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { compile } from '@tailwindcss/node'
import { Scanner } from '@tailwindcss/oxide'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'), src=resolve(root,'ui-src')
const exportsByModule=new Map()
for(const file of await readdir(src)) {
 if(!file.endsWith('.tsx')) continue
 const source=await readFile(resolve(src,file),'utf8')
 for(const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
  const names=exportsByModule.get(match[2])||new Set()
  for(const part of match[1].split(',')){const name=part.trim();if(name&&!name.startsWith('type ')) names.add(name.split(/\s+as\s+/)[0])}
  exportsByModule.set(match[2],names)
 }
}
exportsByModule.set('react/jsx-runtime',new Set(['jsx','jsxs','Fragment']))
await build({entryPoints:[resolve(src,'index.ts')],outfile:resolve(root,'src/admin-ui.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',jsx:'automatic',minify:true,plugins:[{name:'host-bridge',setup(build){
 build.onResolve({filter:/.*/},args=>exportsByModule.has(args.path)?{path:args.path,namespace:'host-bridge'}:undefined)
 build.onLoad({filter:/.*/,namespace:'host-bridge'},args=>({contents:[...exportsByModule.get(args.path)].map(name=>`export const ${name}=globalThis.__TGBOTPRESS_PLUGIN_UI_V1__[${JSON.stringify(args.path)}].${name};`).join('\n'),loader:'js'}))
}}]})
const css = `@import "tailwindcss/theme.css"; @custom-variant dark (&:is(.dark *));
@theme inline {
 --color-background:var(--background); --color-foreground:var(--foreground); --color-card:var(--card); --color-card-foreground:var(--card-foreground);
 --color-popover:var(--popover); --color-popover-foreground:var(--popover-foreground); --color-primary:var(--primary); --color-primary-foreground:var(--primary-foreground);
 --color-secondary:var(--secondary); --color-secondary-foreground:var(--secondary-foreground); --color-muted:var(--muted); --color-muted-foreground:var(--muted-foreground);
 --color-accent:var(--accent); --color-accent-foreground:var(--accent-foreground); --color-destructive:var(--destructive); --color-border:var(--border); --color-input:var(--input); --color-ring:var(--ring);
 --radius-sm:calc(var(--radius) - 4px); --radius-md:calc(var(--radius) - 2px); --radius-lg:var(--radius); --radius-xl:calc(var(--radius) + 4px);
} @tailwind utilities;`
const compiled=await compile(css,{base:root,onDependency(){}})
const candidates=new Scanner({sources:[{base:src,pattern:'**/*.tsx',negated:false}]}).scan()
await writeFile(resolve(root,'src/admin-ui.css'),compiled.build(candidates))
