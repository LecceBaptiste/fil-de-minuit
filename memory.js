// Le magasin ne contient qu'un état authentifié et, sur demande, une CryptoKey.
const STORE = 'vault'
const FORMAT = 1
const empty = () => ({ order: [], entered: false, presented: false, read: false })
const copy = s => ({ ...s, order: [...s.order] })
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  n => n.toString(16).padStart(2, '0')).join('')
const same = (a, b) => a === b || (a instanceof Uint8Array && b instanceof Uint8Array &&
  a.length === b.length && a.every((v, i) => v === b[i]))

function openStore(id) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vault-' + id, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

// Les requêtes d'une transaction s'enchaînent dans leurs callbacks synchrones.
// En particulier, aucune attente Web Crypto pendant une transaction Safari.
function transaction(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    let result
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error || new Error('Stockage indisponible'))
    run(tx.objectStore(STORE), value => { result = value })
  })
}

function get(db, name) {
  return transaction(db, 'readonly', (store, done) => {
    const read = store.get(name)
    read.onsuccess = () => done(read.result)
  })
}

function commit(db, previous, bytes) {
  return transaction(db, 'readwrite', (store, done) => {
    const read = store.get('state')
    read.onsuccess = () => {
      if (!same(read.result, previous)) return done(false)
      store.put(bytes, 'state')
      done(true)
    }
  })
}

function isKey(key) {
  return key?.algorithm?.name === 'HKDF' && key.type === 'secret' &&
    key.extractable === false && (key.usages.includes('deriveKey') || key.usages.includes('deriveBits'))
}

export async function recall(id) {
  let db
  try {
    db = await openStore(id)
    const key = await get(db, 'access')
    return isKey(key) ? key : null
  } catch {
    return null
  } finally {
    db?.close()
  }
}

// Contrôle de relecture sans export de la clé ni persistance de la preuve.
async function proof(key, salt) {
  const params = { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('vault-check') }
  if (key.usages.includes('deriveBits')) {
    return new Uint8Array(await crypto.subtle.deriveBits(params, key, 256))
  }
  const test = await crypto.subtle.deriveKey(params, key,
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', test, salt))
}

export async function createMemory({ id, ids, seal, unseal, onExternal, onVolatile, onForgotten }) {
  if (!id || ids.length !== 4 || new Set(ids).size !== 4 ||
    !ids.every(k => typeof k === 'string' && k)) throw new Error('Collection invalide')

  function unpack(record, local) {
    const { version, collection, order, entered, presented, read, generation } = record
    if (version !== FORMAT || collection !== id || Object.keys(record).length !== (local ? 7 : 6) ||
      !Array.isArray(order) || order.length > 4 || new Set(order).size !== order.length ||
      !order.every(k => ids.includes(k)) || [entered, presented, read].some(b => typeof b !== 'boolean') ||
      (!entered && order.length) || (presented && order.length !== 4) || (read && !presented) ||
      (local && (typeof generation !== 'string' || (generation && !/^[a-f0-9]{32}$/.test(generation))))) {
      throw new Error('Progression invalide')
    }
    return { order: [...order], entered, presented, read }
  }

  const pack = state => ({ version: FORMAT, collection: id, ...copy(state) })
  let current = empty()
  let generation = ''
  let persistent = true
  let closed = false
  let db, channel
  let queue = Promise.resolve()
  function serial(action) {
    const task = queue.then(() => {
      if (closed) throw new Error('Session fermée')
      return action()
    })
    queue = task.catch(() => {})
    return task
  }

  function volatile() {
    if (!persistent) return
    persistent = false
    onVolatile?.()
  }

  async function load() {
    const bytes = await get(db, 'state')
    if (bytes === undefined) return { state: empty(), generation: '', bytes }
    const data = await unseal('state', bytes)
    return { state: unpack(data, true), generation: data.generation, bytes }
  }

  function notify(message) {
    try { channel?.postMessage(message) } catch { /* Relecture au retour au premier plan. */ }
  }

  // La génération change à chaque remise à zéro. Un onglet suspendu ne peut
  // donc pas remettre son ancien ordre lors de sa prochaine écriture.
  async function update(expected, change, reset = false) {
    if (expected !== generation) return copy(current)
    if (persistent) {
      try {
        for (;;) {
          const remote = await load()
          const restarted = remote.generation !== generation
          const changed = JSON.stringify(remote.state) !== JSON.stringify(current)
          generation = remote.generation
          current = remote.state
          if (restarted || !change) {
            if (!closed && (restarted || changed)) onExternal?.(copy(current), restarted)
            return copy(current)
          }
          const next = change(copy(current))
          if (!reset && JSON.stringify(next) === JSON.stringify(current)) return copy(current)
          const epoch = reset ? token() : generation
          const bytes = await seal('state', { ...pack(next), generation: epoch })
          // Si un autre onglet nous a devancés, repartir de sa version validée.
          if (closed) return copy(current)
          if (!await commit(db, remote.bytes, bytes)) continue
          generation = epoch
          current = next
          notify('refresh')
          return copy(current)
        }
      } catch {
        volatile()
      }
    }
    if (change) {
      current = change(copy(current))
      if (reset) generation = token()
    }
    return copy(current)
  }

  function mutate(change, reset) {
    const expected = generation
    return serial(() => update(expected, change, reset))
  }
  function refresh() {
    if (!closed && persistent && !globalThis.document?.hidden) {
      serial(() => update(generation)).catch(() => {})
    }
  }

  try {
    channel = new BroadcastChannel('vault-' + id)
    channel.onmessage = ({ data }) => {
      if (data === 'forgotten') onForgotten?.()
      else refresh()
    }
  } catch { /* La lecture avant chaque écriture reste active. */ }
  await serial(async () => {
    try {
      db = await openStore(id)
      const saved = await load()
      generation = saved.generation
      current = saved.state
    } catch { volatile() }
  })
  globalThis.addEventListener?.('pageshow', refresh)
  globalThis.addEventListener?.('focus', refresh)
  globalThis.document?.addEventListener('visibilitychange', refresh)

  return {
    get state() { return copy(current) },
    get persistent() { return persistent },
    enter: () => mutate(s => ({ ...s, entered: true })),
    async discover(key) {
      if (!ids.includes(key)) throw new Error('Carte inconnue')
      return mutate(s => {
        if (!s.order.includes(key)) s.order.push(key)
        s.entered = true
        return s
      })
    },
    async present() {
      if (current.order.length !== 4) throw new Error('Collection incomplète')
      return mutate(s => ({ ...s, presented: true }))
    },
    async read() {
      if (current.order.length !== 4) throw new Error('Collection incomplète')
      return mutate(s => ({ ...s, presented: true, read: true }))
    },
    reset: () => mutate(empty, true),
    backup: () => serial(async () => seal('backup', pack(await update(generation)))),
    async restore(bytes) {
      const expected = generation
      if (!(bytes instanceof Uint8Array) || bytes.length > 65536) throw new Error('Fichier invalide')
      const saved = unpack(await unseal('backup', bytes), false)
      return serial(() => update(expected, s => ({
        order: [...new Set([...s.order, ...saved.order])],
        entered: s.entered || saved.entered,
        presented: s.presented || saved.presented,
        read: s.read || saved.read
      })))
    },
    recall: () => recall(id),
    async remember(key) {
      if (!db || closed || !isKey(key)) return false
      let written = false
      try {
        const salt = crypto.getRandomValues(new Uint8Array(32))
        const expected = await proof(key, salt)
        const prior = await get(db, 'access')
        if (isKey(prior)) return same(expected, await proof(prior, salt))
        await transaction(db, 'readwrite', store => store.add(key, 'access'))
        written = true
        const saved = await get(db, 'access')
        if (isKey(saved) && same(expected, await proof(saved, salt))) return true
      } catch { /* Stockage de CryptoKey non pris en charge. */ }
      if (written) {
        try { await transaction(db, 'readwrite', store => store.delete('access')) } catch {}
      }
      return false
    },
    async forget() {
      if (!db || closed) return false
      try {
        await transaction(db, 'readwrite', store => store.delete('access'))
        notify('forgotten')
        return true
      } catch { return false }
    },
    close() {
      closed = true
      globalThis.removeEventListener?.('pageshow', refresh)
      globalThis.removeEventListener?.('focus', refresh)
      globalThis.document?.removeEventListener('visibilitychange', refresh)
      channel?.close()
      db?.close()
      current = empty()
    }
  }
}
