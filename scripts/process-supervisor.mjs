import { spawn as nodeSpawn } from 'node:child_process'

const builtinPluginIds = new Set(['groups', 'transit', 'energy', 'premium', 'monitor', 'collection', 'shop', 'cloneproxy'])

export function createProcessSupervisor({
  spawnImpl = nodeSpawn,
  signalTarget = process,
  killTimeoutMs = 15_000,
} = {}) {
  const children = new Set()
  let stopping = false
  let shutdownTimer

  function stop(signal = 'SIGTERM') {
    if (stopping) return
    stopping = true
    terminateChildren(signal)
  }

  function terminateChildren(signal = 'SIGTERM') {
    for (const child of children) child.kill(signal)
    if (children.size && !shutdownTimer) {
      shutdownTimer = setTimeout(() => {
        for (const child of children) child.kill('SIGKILL')
      }, killTimeoutMs)
      shutdownTimer.unref?.()
    }
  }

  const onSigterm = () => stop('SIGTERM')
  const onSigint = () => stop('SIGINT')
  signalTarget.once('SIGTERM', onSigterm)
  signalTarget.once('SIGINT', onSigint)

  function runChild({ label, command = process.execPath, args, env = process.env, ipc = false, onMessage, onSpawn }) {
    if (stopping) return Promise.resolve({ code: 0, signal: null })
    return new Promise(resolve => {
      let child
      let settled = false
      const finish = result => {
        if (settled) return
        settled = true
        if (child) children.delete(child)
        if (!children.size && shutdownTimer) {
          clearTimeout(shutdownTimer)
          shutdownTimer = undefined
        }
        resolve(result)
      }
      try {
        child = spawnImpl(command, args, { env, stdio: ipc ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit' })
        children.add(child)
        onSpawn?.(child)
        if (ipc) child.on('message', onMessage)
        child.once('error', error => {
          console.error(label + ' process failed to start: ' + error.message)
          finish({ code: 1, signal: null })
        })
        child.once('exit', (code, signal) => finish({ code: code ?? 1, signal }))
      } catch (error) {
        console.error(label + ' process failed to start: ' + (error instanceof Error ? error.message : 'unknown error'))
        finish({ code: 1, signal: null })
      }
    })
  }

  async function runGroup(services, { onPluginRuntimeReload } = {}) {
    if (!services.length) return { exitCode: 78, stopping }
    if (typeof onPluginRuntimeReload !== 'function') {
      const exits = services.map(service => runChild(service))
      const firstExit = await Promise.race(exits)
      let exitCode = 0
      if (!stopping) {
        exitCode = firstExit.code === 0 ? 1 : firstExit.code
        stop('SIGTERM')
      }
      await Promise.all(exits)
      return { exitCode, stopping }
    }

    let restartRequested = false
    let resolveRestart
    let restartRequest = new Promise(resolve => { resolveRestart = resolve })
    const requestRestart = message => {
      if (stopping || restartRequested) return
      restartRequested = true
      resolveRestart(message)
    }

    const spawnService = service => {
      const record = { service, child: null, exit: null }
      record.exit = runChild({
        ...service,
        ipc: true,
        onSpawn: child => { record.child = child },
        onMessage: message => {
          if (message?.type === 'tgbotpress:plugin-runtime-reload'
            && builtinPluginIds.has(message.pluginId)
            && typeof message.version === 'string') requestRestart(message)
        },
      })
      return record
    }
    let running = services.map(spawnService)

    while (!stopping) {
      const outcome = await Promise.race([
        Promise.race(running.map(record => record.exit.then(exit => ({ type: 'exit', record, exit })))),
        restartRequest.then(message => ({ type: 'restart', message })),
      ])

      if (outcome.type === 'restart') {
        // Package resolution is cached by Node; stop its consumers before the
        // parent switches the built-in package links, then respawn them in place.
        const reloadable = running.filter(record => record.service.reloadOnPluginUpdate !== false)
        const restartTimer = setTimeout(() => {
          for (const record of reloadable) if (record.child && children.has(record.child)) record.child.kill('SIGKILL')
        }, killTimeoutMs)
        restartTimer.unref?.()
        for (const record of reloadable) record.child?.kill('SIGTERM')
        await Promise.all(reloadable.map(record => record.exit))
        clearTimeout(restartTimer)
        if (stopping) break
        try {
          await onPluginRuntimeReload(outcome.message)
        } catch (error) {
          console.error('Built-in plugin runtime reload preparation failed', error)
        }
        restartRequested = false
        restartRequest = new Promise(resolve => { resolveRestart = resolve })
        running = running.filter(record => !reloadable.includes(record)).concat(reloadable.map(record => spawnService(record.service)))
        continue
      }

      let exitCode = 0
      if (!stopping) {
        exitCode = outcome.exit.code === 0 ? 1 : outcome.exit.code
        stop('SIGTERM')
      }
      await Promise.all(running.map(record => record.exit))
      return { exitCode, stopping }
    }

    return { exitCode: 0, stopping }
  }

  function dispose() {
    signalTarget.removeListener('SIGTERM', onSigterm)
    signalTarget.removeListener('SIGINT', onSigint)
    if (shutdownTimer) clearTimeout(shutdownTimer)
  }

  return { runChild, runGroup, stop, dispose, get stopping() { return stopping } }
}
