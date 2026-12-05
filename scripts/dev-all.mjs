import { createProcessSupervisor } from './process-supervisor.mjs'
import { activateBuiltinPackageOverrides } from './builtin-plugin-overrides.mjs'

const supervisor = createProcessSupervisor()

try {
  await activateBuiltinPackageOverrides()
  const services = [
    { label: 'web', args: ['./node_modules/vite/bin/vite.js', '--host', '0.0.0.0'], env: { ...process.env, PLATFORM_PROCESS_MODE: 'all' } },
    { label: 'worker', args: ['./node_modules/tsx/dist/cli.mjs', 'watch', 'src/worker/platform-worker.ts'], env: { ...process.env, PLATFORM_WORKER_ENABLED: '1' } },
  ]

  if (process.env.PLATFORM_MONITOR_WALLET_ENABLED === 'true') {
    services.push({ label: 'monitor-wallet-worker', args: ['./node_modules/tsx/dist/cli.mjs', 'watch', 'src/worker/monitor-wallet-worker.ts'], env: { ...process.env, PLATFORM_MONITOR_WALLET_WORKER_ENABLED: '1' } })
  }

  const result = await supervisor.runGroup(services, { onPluginRuntimeReload: activateBuiltinPackageOverrides })
  if (result.exitCode) process.exitCode = result.exitCode
} finally {
  supervisor.dispose()
}
