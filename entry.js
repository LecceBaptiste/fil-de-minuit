// Lu avant la feuille de style et les autres modules.
;(() => {
  let queue=Promise.resolve()
  const ready = new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, {once:true}))
  const showError = async () => {
    await ready
    document.getElementById('gate').textContent = 'Accès indisponible. Scanne à nouveau ta carte dans Safari.'
  }
  async function start(token) {
    if(document.querySelector('main')?.hidden===false) return
    if (!window.isSecureContext || !crypto.subtle) throw Error()
    let bytes
    if (token) {
      if (!/^[\w-]{43}$/.test(token)) throw Error()
      const raw = atob(token.replace(/-/g,'+').replace(/_/g,'/')+'=')
      if (btoa(raw).slice(0,-1).replace(/\+/g,'-').replace(/\//g,'_') !== token) throw Error()
      bytes = Uint8Array.from(raw, c => c.charCodeAt(0))
    }
    token = ''
    const [mod] = await Promise.all([import('./app.js?v=plateau6'),ready])
    await mod.launch(bytes)
  }
  function scan() {
    const token = location.hash.slice(1)
    if (location.hash) history.replaceState(history.state, '', location.pathname)
    if (token) document.documentElement.classList.add('auth')
    queue=queue.then(()=>start(token)).catch(showError)
      .finally(()=>document.documentElement.classList.remove('auth'))
  }
  window.addEventListener('hashchange',scan)
  scan()
})()
