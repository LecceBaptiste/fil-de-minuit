// Seule l'identité publique de la révision circule entre la page et le worker.
function check(worker, {id, revision}) {
  return new Promise(resolve => {
    const {port1, port2} = new MessageChannel()
    const finish = ok => {
      clearTimeout(timer)
      port1.close()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), 35000)
    port1.onmessage = event => finish(event.data === true)
    port1.onmessageerror = () => finish(false)
    try { worker.postMessage({type:'inventory', id, revision}, [port2]) }
    catch { finish(false) }
  })
}

// Les éditions d'essai locales ont leur propre portée sur le même serveur.
// Retirer seulement les copies précédentes de cette collection après contrôle.
async function retireOldPreview(sw, id) {
  if(location.hostname!=='127.0.0.1'||!/^\/collection\/[0-9a-f]{24}\/$/.test(location.pathname))return
  const names=await caches.keys()
  for(const previous of await sw.getRegistrations()){
    const root=previous.scope, path=new URL(root).pathname
    if(path===location.pathname || previous.active?.scriptURL!==root+'sw.js' ||
       !/^\/(?:collection\/(?:[0-9a-f]{24}\/)?)?$/.test(path))continue
    const prefix='shelf-v1|'+root+'|'+id+'|'
    const old=names.filter(name=>name.startsWith(prefix))
    if(old.length && await previous.unregister())await Promise.all(old.map(name=>caches.delete(name)))
  }
}

export function prepareOffline(meta, notify) {
  notify(false)
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return () => {}
  let sw
  try { sw = navigator.serviceWorker } catch { return () => {} }
  if (!sw) return () => {}
  const scope = new URL('./', location.href).href
  const script = new URL('sw.js', scope).href
  let generation = 0, closed = false, migrated = false

  async function verify() {
    const ticket = ++generation
    let ok = false
    try {
      const worker = sw.controller
      if (worker?.scriptURL === script && ['activating','activated'].includes(worker.state)) {
        ok = await check(worker, meta) && sw.controller === worker
      }
    } catch { ok = false } finally {
      if (!closed && ticket === generation) {
        notify(ok)
        if(ok && !migrated){
          migrated=true
          retireOldPreview(sw,meta.id).catch(()=>{})
        }
      }
    }
  }

  async function prepare() {
    if (closed) return
    try {
      // Une visite déjà préparée fonctionne sans interroger le réseau.
      let registration = await sw.getRegistration(scope)
      if (registration?.scope !== scope || registration.active?.scriptURL !== script) {
        registration = await sw.register(script, {scope, updateViaCache:'none'})
      } else if (navigator.onLine && !registration.installing && !registration.waiting) {
        registration.update().catch(() => {})
      }
      if (closed) return
      const worker = registration.installing || registration.active || registration.waiting
      if (worker && worker.state !== 'activated') {
        function changed() {
          if (worker.state !== 'activated' && worker.state !== 'redundant') return
          worker.removeEventListener('statechange', changed)
          if (!closed) verify()
        }
        worker.addEventListener('statechange', changed)
      }
      await verify()
    } catch { if (!closed) notify(false) }
  }

  const resume = () => { if (!document.hidden) verify() }
  sw.addEventListener('controllerchange', verify)
  window.addEventListener('online', prepare)
  window.addEventListener('offline', verify)
  window.addEventListener('pageshow', resume)
  document.addEventListener('visibilitychange', resume)
  prepare()
  return () => {
    closed = true
    sw.removeEventListener('controllerchange', verify)
    window.removeEventListener('online', prepare)
    window.removeEventListener('offline', verify)
    window.removeEventListener('pageshow', resume)
    document.removeEventListener('visibilitychange', resume)
  }
}
