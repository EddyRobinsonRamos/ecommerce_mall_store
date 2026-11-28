import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

export const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })
export const formatDate = value => new Date(value).toLocaleString('es-PE', {
  dateStyle: 'medium', timeStyle: 'short',
})
export const shortTicket = order => order.ticket
  ? String(order.ticket).slice(0, 8).toUpperCase()
  : String(order.id)

export const ORDER_STATES = {
  pendiente: { label: 'Pendiente', icon: 'clock' },
  pagado: { label: 'Pagado', icon: 'card' },
  entregado: { label: 'Entregado', icon: 'check' },
}

/** Nombre legible de un cliente: nombre completo o usuario, con el ID como respaldo. */
export function clientName(client) {
  const full = [client.first_name, client.last_name].filter(Boolean).join(' ')
  return full || client.username || 'Cliente #' + client.id
}

/** Cliente de un pedido según los campos que devuelve la API. */
export const orderClient = order => order.cliente_nombre || order.cliente_username || 'Cliente #' + order.cliente

/** Desde cuántas unidades se avisa que quedan pocas. */
export const LOW_STOCK = 5

/** Unidades disponibles de un producto; si la API no lo informa, no se limita. */
export const stockOf = product => Number.isFinite(product?.stock) ? product.stock : Infinity

export const KARDEX_TYPES = {
  entrada: { label: 'Entrada', sign: '+' },
  salida: { label: 'Salida', sign: '−' },
  venta: { label: 'Venta', sign: '−' },
  devolucion: { label: 'Devolución', sign: '+' },
}

export const PAYMENT_TYPES = ['efectivo', 'tarjeta', 'yape', 'plin', 'transferencia']

/** Carga un recurso GET de la API, cancelando la petición anterior al cambiar la ruta. */
export function useResource(path, reload) {
  const [state, setState] = useState({ path: null, loading: true })
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    setState(previous => ({ path, loading: true, data: previous.data }))
    api(path, { signal: controller.signal })
      .then(data => setState({ path, data }))
      .catch(error => {
        if (!controller.signal.aborted) setState({ path, error: error.message })
      })
    return () => controller.abort()
  }, [path, reload])
  return state.path === path ? state : { loading: true, data: state.data }
}

export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** Estado sincronizado con localStorage bajo una clave (p. ej. el carrito de cada usuario). */
export function useStoredState(key, initial) {
  const read = () => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initial } catch { return initial }
  }
  const [state, setState] = useState(read)
  const keyRef = useRef(key)
  if (keyRef.current !== key) {
    keyRef.current = key
    setState(read())
  }
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(state))
  }, [key, state])
  return [state, setState]
}

/** Enrutado mínimo basado en el hash: #/catalogo, #/pedidos/12, #/pedidos?cliente=3, etc. */
export function useHashRoute(fallback = 'catalogo') {
  const parse = () => {
    const [path, search = ''] = window.location.hash.replace(/^#\/?/, '').split('?')
    const [name, param] = path.split('/')
    return { name: name || fallback, param, query: new URLSearchParams(search) }
  }
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const update = () => setRoute(parse())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const navigate = useCallback(path => {
    if (window.location.hash === '#/' + path) setRoute(parse())
    else window.location.hash = '/' + path
  }, [])
  return [route, navigate]
}
