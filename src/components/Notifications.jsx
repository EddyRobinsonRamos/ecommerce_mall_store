import { useCallback, useEffect, useRef, useState } from 'react'
import { listNotifications, markNotificationRead, streamNotifications } from '../api'
import { Icon } from './ui'
import { useStoredState } from '../lib'

const POLL_MS = 30000
/** Tiempo máximo que un aviso en vivo queda en pantalla (también se puede cerrar con la X). */
const LIVE_MS = 40000
/** Avisos en vivo visibles a la vez: los más antiguos se descartan. */
const LIVE_MAX = 4
const relative = new Intl.RelativeTimeFormat('es-PE', { numeric: 'auto' })

function timeAgo(value) {
  if (!value) return 'Ahora'
  const seconds = (new Date(value) - Date.now()) / 1000
  const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [Infinity, 'week']]
  let amount = seconds
  for (const [size, unit] of steps) {
    if (Math.abs(amount) < size) return relative.format(Math.round(amount), unit)
    amount /= size
  }
  return ''
}

/** El pedido al que apunta una notificación (Django envía type "pedido:<id>"). */
const orderOf = notification => /^pedido:(\d+)$/.exec(notification.type || '')?.[1] || null

/**
 * Campana de notificaciones del microservicio (Firestore).
 * Se actualiza cada 30 s con la pestaña visible, al abrirla y cuando cambia `refreshKey`.
 * Además escucha en tiempo real: cada notificación nueva aparece como aviso emergente
 * (el cliente ve las suyas; el administrador, las de todos) que se cierra con la X o a los 40 s.
 */
export default function Notifications({ refreshKey, onOpenOrder, isAdmin, username }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [live, setLive] = useState([])
  /** Interruptor de la campana: mostrar o no los avisos emergentes (se recuerda por usuario). */
  const [popups, setPopups] = useStoredState('mall-store-popups:' + username, true)
  const popupsRef = useRef(popups)
  popupsRef.current = popups
  const ref = useRef(null)
  const liveTimers = useRef(new Map())

  const load = useCallback(signal => listNotifications(signal)
    .then(data => { setItems(data); setError('') })
    .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) }), [])

  const dismissLive = useCallback(id => {
    clearTimeout(liveTimers.current.get(id))
    liveTimers.current.delete(id)
    setLive(current => current.filter(item => item.id !== id))
  }, [])

  // Canal en tiempo real; si se corta, reintenta con espera creciente (máx. 30 s)
  const adminRef = useRef(isAdmin)
  adminRef.current = isAdmin
  useEffect(() => {
    const controller = new AbortController()
    const timers = liveTimers.current
    let attempt = 0
    let connectedBefore = false
    let retry

    const onNotification = notification => {
      if (!notification?.id) return
      if (popupsRef.current) {
        setLive(current => current.some(item => item.id === notification.id)
          ? current : [...current, notification].slice(-LIVE_MAX))
        clearTimeout(timers.get(notification.id))
        timers.set(notification.id, setTimeout(() => dismissLive(notification.id), LIVE_MS))
      }
      // La campana muestra solo las propias: el cliente la agrega al instante; el admin vuelve a consultar
      if (adminRef.current) load()
      else setItems(current => !current || current.some(item => item.id === notification.id)
        ? current : [notification, ...current])
    }
    const onOpen = () => {
      attempt = 0
      if (connectedBefore) load() // recupera lo que llegó mientras estuvo desconectado
      connectedBefore = true
    }
    const connect = async () => {
      try {
        await streamNotifications({ onNotification, onOpen, signal: controller.signal })
      } catch { /* sin conexión, servicio caído o sesión vencida: se reintenta */ }
      if (controller.signal.aborted) return
      attempt += 1
      retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)))
    }
    connect()
    return () => {
      controller.abort()
      clearTimeout(retry)
      timers.forEach(clearTimeout)
      timers.clear()
    }
  }, [load, dismissLive])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(controller.signal) }, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && load(controller.signal)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, refreshKey])

  useEffect(() => {
    if (!open) return
    const close = event => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const unread = items?.filter(item => !item.read) ?? []

  function markRead(ids) {
    setItems(current => current.map(item => ids.includes(item.id) ? { ...item, read: true } : item))
    return Promise.allSettled(ids.map(markNotificationRead)).then(results => {
      if (results.some(result => result.status === 'rejected')) load()
    })
  }

  function select(item) {
    if (!item.read) markRead([item.id])
    const order = orderOf(item)
    if (order) {
      setOpen(false)
      onOpenOrder(order)
    }
  }

  function openLive(item) {
    dismissLive(item.id)
    // El admin recibe también las de otros usuarios: esas no puede marcarlas como leídas
    if (!isAdmin && items?.some(own => own.id === item.id && !own.read)) markRead([item.id])
    onOpenOrder(orderOf(item))
  }

  const label = 'Notificaciones' + (unread.length ? ', ' + unread.length + ' sin leer' : '')
  return <>
  <div className="live-notifs" role="region" aria-label="Notificaciones en vivo" aria-live="polite">
    {live.map(item => <div key={item.id} className="live-notif">
      <span className="live-notif-icon" aria-hidden="true"><Icon name="bell" size={18} /></span>
      <div className="live-notif-text">
        <strong>{item.title}</strong>
        <span>{item.message}</span>
        <small className="muted">{isAdmin && item.userId ? 'Cliente #' + item.userId + ' · ' : ''}{timeAgo(item.createdAt)}</small>
        {orderOf(item) && <button className="link" onClick={() => openLive(item)}>Ver pedido</button>}
      </div>
      <button className="icon-btn" aria-label={'Cerrar aviso: ' + item.title} onClick={() => dismissLive(item.id)}>
        <Icon name="close" size={16} />
      </button>
      <span className="live-notif-timer" aria-hidden="true" style={{ animationDuration: LIVE_MS + 'ms' }} />
    </div>)}
  </div>
  <div className="user-menu" ref={ref}>
    <button className="icon-btn cart-btn" aria-haspopup="true" aria-expanded={open} aria-label={label}
      onClick={() => { if (!open) load(); setOpen(!open) }}>
      <Icon name="bell" />
      {unread.length > 0 && <span className="badge-count" aria-hidden="true">{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
    {open && <div className="menu notif-menu" role="region" aria-label="Notificaciones">
      <div className="notif-head">
        <strong>Notificaciones</strong>
        {unread.length > 0 && <button className="link" onClick={() => markRead(unread.map(item => item.id))}>
          Marcar todas como leídas</button>}
      </div>
      <label className="notif-switch">
        <span>
          <strong>Avisos emergentes</strong>
          <small className="muted">{popups ? 'Las nuevas aparecen en pantalla al instante.' : 'Solo se guardan en la campana.'}</small>
        </span>
        <input type="checkbox" role="switch" checked={popups} onChange={event => {
          setPopups(event.target.checked)
          if (!event.target.checked) live.forEach(item => dismissLive(item.id))
        }} />
      </label>
      {error && !items ? <p className="notif-empty text-danger" role="alert">
        No se pudieron cargar las notificaciones. <button className="link" onClick={() => load()}>Reintentar</button></p>
        : !items ? <p className="notif-empty muted">Cargando…</p>
          : !items.length ? <p className="notif-empty muted">No tienes notificaciones.</p>
            : <ul className="notif-list">
              {items.map(item => <li key={item.id}>
                <button className={'notif-item' + (item.read ? '' : ' unread')} onClick={() => select(item)}>
                  <span className="notif-dot" aria-hidden="true" />
                  <span className="notif-text">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small className="muted">{timeAgo(item.createdAt)}{!item.read && <span className="sr-only"> · sin leer</span>}</small>
                  </span>
                  {orderOf(item) && <Icon name="chevronRight" size={16} className="notif-go" />}
                </button>
              </li>)}
            </ul>}
    </div>}
  </div>
  </>
}
