/** Bases de los web services, definidas en el .env (ver vite.config.js). */
const withSlash = url => (url.endsWith('/') ? url : url + '/')
const API_URL = withSlash(import.meta.env.VITE_API_URL)
const MS_API_URL = withSlash(import.meta.env.VITE_MS_API_URL)

const sessionKey = 'mall-store-session'
let session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null')
let refreshTask

export function getSession() {
  return session
}

function saveSession(value) {
  session = value
  if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value))
  else sessionStorage.removeItem(sessionKey)
}

function errorMessage(data) {
  if (typeof data === 'string') return data
  if (!data || typeof data !== 'object') return ''
  if (typeof data.detail === 'string') return data.detail
  if (typeof data.error === 'string') return data.error // formato del microservicio Node
  return Object.values(data).map(errorMessage).filter(Boolean).join(' ')
}

async function request(path, { method, body, token, signal, base = API_URL } = {}) {
  const isForm = body instanceof FormData
  const response = await fetch(base + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: body === undefined || isForm ? body : JSON.stringify(body),
    signal,
  }).catch(error => {
    if (error.name === 'AbortError') throw error
    throw new Error('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.')
  })
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const fallback = response.status >= 500
      ? 'El servidor tuvo un problema. Inténtalo en unos minutos.'
      : 'La solicitud no se pudo completar (' + response.status + ').'
    throw Object.assign(new Error(errorMessage(data) || fallback), {
      status: response.status,
      fields: data && typeof data === 'object' && !data.detail && !data.error ? data : null,
    })
  }
  return data
}

/** Detecta el rol consultando un recurso exclusivo del administrador. */
async function detectRole() {
  try {
    await api('reportes/pedidos-por-estado/')
    return 'administrador'
  } catch (error) {
    if (error.status === 403) return 'cliente'
    throw error
  }
}

export async function ensureRole() {
  if (!session || session.role) return session
  const current = session
  const role = await detectRole()
  if (session?.username === current.username) saveSession({ ...session, role })
  return session
}

export async function authenticate({ username, password, ...profile }, register) {
  if (register) {
    const extra = Object.fromEntries(Object.entries(profile).filter(([, value]) => value))
    await request('auth/registro/', { body: { username, password, ...extra } })
  }
  const tokens = await request('auth/login/', { body: { username, password } })
  saveSession({ ...tokens, username })
  return ensureRole().catch(() => session)
}

function refresh(current) {
  if (refreshTask?.current === current) return refreshTask.promise
  const promise = request('auth/refresh/', { body: { refresh: current.refresh } })
    .then(tokens => {
      if (session === current) saveSession({ ...current, ...tokens })
    })
    .catch(error => {
      if (session === current && [400, 401, 403].includes(error.status)) {
        saveSession(null)
        window.dispatchEvent(new Event('mall-session-expired'))
      }
      throw error
    })
    .finally(() => {
      if (refreshTask?.promise === promise) refreshTask = undefined
    })
  refreshTask = { current, promise }
  return promise
}

/** true si el JWT de acceso vence en menos de `margin` segundos (o no se puede leer). */
function isExpiring(token, margin = 30) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return !payload.exp || payload.exp * 1000 - Date.now() < margin * 1000
  } catch {
    return false
  }
}

/** Sesión actual con un token de acceso vigente (lo renueva si está por vencer). */
async function freshSession() {
  const current = session
  if (!current) throw new Error('Inicia sesión para continuar.')
  // Renueva antes de enviar si el token ya venció: el servidor responde 401 sin leer el cuerpo
  // y corta la conexión, lo que en subidas (FormData) provoca "write ECONNABORTED" en el proxy de Vite.
  if (current.access && current.refresh && isExpiring(current.access)) {
    await refresh(current).catch(() => {})
    if (!session || session.username !== current.username) throw new Error('Tu sesión expiró. Inicia sesión de nuevo.')
    return session
  }
  return current
}

export async function api(path, options = {}) {
  const current = await freshSession()
  try {
    return await request(path, { ...options, token: current.access })
  } catch (error) {
    if (error.status !== 401 || !session || session.username !== current.username) throw error
    if (session === current) await refresh(current)
    if (!session || session.username !== current.username) throw error
    return request(path, { ...options, token: session.access })
  }
}

export async function logout() {
  try {
    if (session) await api('auth/logout/', { body: { refresh: session.refresh } })
  } finally {
    saveSession(null)
  }
}

export async function listAll(resource, signal) {
  const items = []
  const separator = resource.includes('?') ? '&' : '?'
  for (let page = 1; ; page += 1) {
    const result = await api(resource + separator + 'page=' + page, { signal })
    if (Array.isArray(result)) return result
    items.push(...result.results)
    if (!result.next) return items
  }
}

const productCache = new Map()

/** Obtiene un producto por ID una sola vez por sesión de página. */
export function getProduct(id) {
  if (!productCache.has(id)) {
    const task = api('productos/' + id + '/').catch(error => {
      productCache.delete(id)
      throw error
    })
    productCache.set(id, task)
  }
  return productCache.get(id)
}

export function rememberProducts(products) {
  for (const product of products) productCache.set(product.id, Promise.resolve(product))
}

/** Descarta los productos guardados (p. ej. tras una compra, porque su stock cambió). */
export function forgetProducts(ids) {
  if (!ids) productCache.clear()
  else for (const id of ids) productCache.delete(id)
}

/** Registra un usuario cliente sin tocar la sesión actual (lo usa el administrador). */
export function registerUser(data) {
  const body = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== ''))
  return request('auth/registro/', { body })
}

/* ===== Microservicio Node (imágenes y notificaciones) =====
 * Usa el mismo JWT de Django (firmado con la clave compartida) y la misma renovación automática.
 * Su URL se configura en el .env (VITE_MS_API_URL / MS_API_URL; ver vite.config.js). */

export function ms(path, options = {}) {
  return api(path, { ...options, base: MS_API_URL })
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024

/** Sube una imagen (solo administrador). Devuelve { id, url }. */
export function uploadImage(file) {
  const form = new FormData()
  form.append('image', file)
  return ms('images', { body: form })
}

/** Id de GridFS dentro de una URL devuelta por el microservicio, o null si la URL es de otro origen. */
export function imageIdFromUrl(url) {
  return /\/api\/images\/([a-f0-9]{24})$/i.exec(url || '')?.[1] || null
}

/** Borra una imagen del microservicio. Si falla no interrumpe nada: solo queda un archivo huérfano. */
export async function deleteImage(url) {
  const id = imageIdFromUrl(url)
  if (!id) return
  try { await ms('images/' + id, { method: 'DELETE' }) } catch { /* sin efecto para el usuario */ }
}

export const listNotifications = signal => ms('notifications', { signal })
/**
 * Escucha las notificaciones en tiempo real (Server-Sent Events del microservicio).
 * Cliente: solo las suyas; administrador: las de todos. Llama a `onNotification` por cada nueva.
 * Se resuelve cuando el servidor cierra la conexión (p. ej. al vencer el token) y falla si no se pudo
 * conectar: quien la llama decide cuándo reconectar. Se usa fetch y no EventSource porque este
 * último no permite enviar el header Authorization.
 */
export async function streamNotifications({ onNotification, onOpen, signal }) {
  const current = await freshSession()
  const response = await fetch(MS_API_URL + 'notifications/stream', {
    headers: { Accept: 'text/event-stream', Authorization: 'Bearer ' + current.access },
    signal,
  })
  if (response.status === 401 && session === current && current.refresh) {
    await refresh(current) // el siguiente intento usará el token renovado
  }
  if (!response.ok || !response.body) {
    throw Object.assign(new Error('No se pudo abrir el canal de notificaciones (' + response.status + ').'),
      { status: response.status })
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  signal?.addEventListener('abort', () => reader.cancel().catch(() => {}), { once: true })
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    buffer = (buffer + value).replace(/\r\n?/g, '\n')
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop()
    for (const block of blocks) {
      let event = 'message'
      const data = []
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
      if (event === 'ready') onOpen?.()
      else if (event === 'notification' && data.length) {
        let notification
        try { notification = JSON.parse(data.join('\n')) } catch { continue } // evento mal formado
        onNotification(notification)
      }
    }
  }
}

export const markNotificationRead = id =>ms('notifications/' + encodeURIComponent(id) + '/read', { method: 'PATCH' })
