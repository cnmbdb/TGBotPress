import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const modules=['react','react/jsx-runtime','@tanstack/react-query','lucide-react','@/components/admin-shell','@/components/locale-provider','@/components/ui/badge','@/components/ui/button','@/components/ui/checkbox','@/components/ui/dialog','@/components/ui/input','@/components/ui/select','@/components/ui/switch','@/components/ui/table','@/components/ui/tabs','@/components/ui/textarea','@/lib/api','@/lib/i18n']
test('browser bundle exports all energy pages using only the host bridge', async () => {
  const stub = new Proxy({}, { get: () => () => null })
  globalThis.__TGBOTPRESS_PLUGIN_UI_V1__ = Object.fromEntries(modules.map(name => [name, stub]))
  try {
    const pages = await import('../src/admin-ui.js')
    for (const page of ['energy_ai_bishu','energy_ai_trusteeship','energy_bindasendn','energy_orders','energy_packages','energy_platform_bots','energy_platforms','energy_quick_orders','energy_trades']) assert.equal(typeof pages[page], 'function', page)
    const css = await readFile(new URL('../src/admin-ui.css', import.meta.url), 'utf8')
    assert.match(css, /\.break-all/)
  } finally { delete globalThis.__TGBOTPRESS_PLUGIN_UI_V1__ }
})
