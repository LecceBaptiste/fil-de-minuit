const utf = new TextEncoder()
const text = new TextDecoder('utf-8', { fatal: true })
export const read = bytes => JSON.parse(text.decode(bytes))
export const encode = data => utf.encode(JSON.stringify(data))
export const importKey = raw => crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey'])

// L'identité ne change pas lors d'une révision éditoriale. État et export
// ont leur propre format stable, indépendant de la version des pièces.
export function box(base, { id, revision }) {
  async function transform(mode, part, data, version) {
    const binding = encode(['v1', id, version, part])
    const key = await crypto.subtle.deriveKey({
      name:'HKDF', hash:'SHA-256', salt:utf.encode(id), info:binding
    }, base, { name:'AES-GCM', length:256 }, false, [mode])
    const open = mode === 'decrypt'
    if (open && data.length < 28) throw Error('Bloc incomplet')
    const iv = open ? data.slice(0,12) : crypto.getRandomValues(new Uint8Array(12))
    const result = await crypto.subtle[mode]({
      name:'AES-GCM', iv, additionalData:binding, tagLength:128
    }, key, open ? data.subarray(12) : data)
    if (open) return new Uint8Array(result)
    const bytes = new Uint8Array(12 + result.byteLength)
    bytes.set(iv)
    bytes.set(new Uint8Array(result), 12)
    return bytes
  }
  return {
    lock: (part, bytes) => transform('encrypt', part, bytes, revision),
    open: (part, bytes) => transform('decrypt', part, bytes, revision),
    seal: (purpose, data) => transform('encrypt', purpose, encode(data), 1),
    unseal: async (purpose, bytes) => read(await transform('decrypt', purpose, bytes, 1))
  }
}
