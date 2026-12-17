(() => {
  const control = document.getElementById('telegram-proof')
  if (!control) return
  // The original game calls this only after the correct toy reaches the tray.
  // Managed mode displays a check only if Cloudflare requires interaction.
  window.telegramClawVerificationProof = () => new Promise((resolve, reject) => {
    const api = window.turnstile
    if (!api) {
      reject(new Error('验证服务未加载，请重新打开验证链接。'))
      return
    }
    let widget
    let done = false
    const finish = (token) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (widget !== undefined) api.remove(widget)
      if (typeof token === 'string' && token) resolve(token)
      else reject(new Error('验证暂未通过，请重新开始。'))
    }
    const timer = setTimeout(() => finish(null), 60000)
    try {
      widget = api.render(control, {
        sitekey: control.dataset.siteKey,
        action: 'telegram_verify',
        cData: control.dataset.cdata,
        execution: 'execute',
        appearance: 'interaction-only',
        callback: finish,
        'error-callback': () => { finish(null); return true },
        'expired-callback': () => finish(null),
        'timeout-callback': () => finish(null),
      })
      api.execute(control)
    } catch { finish(null) }
  })
})()
