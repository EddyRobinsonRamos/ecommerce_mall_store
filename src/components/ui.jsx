import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { LOW_STOCK, ORDER_STATES } from '../lib'

const paths = {
  bag: 'M5 8h14l1 13H4L5 8z M9 9V6a3 3 0 0 1 6 0v3',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4V7z M3 7l9 4 9-4 M12 11v10',
  search: 'M21 21l-4.3-4.3 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  cart: 'M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6 M9 21h.01 M18 21h.01',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3z M9 8h6 M9 12h6 M9 16h3',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21a8 8 0 0 1 16 0',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M10 17l-5-5 5-5 M5 12h11',
  filter: 'M3 5h18 M6 12h12 M10 19h4',
  close: 'M18 6L6 18 M6 6l12 12',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M5 7l1 13h12l1-13 M9 7V4h6v3',
  check: 'M20 6L9 17l-5-5',
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  card: 'M3 6h18v12H3z M3 10h18 M7 15h3',
  alert: 'M12 8v5 M12 16h.01 M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  info: 'M12 11v6 M12 7h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  eyeOff: 'M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4 M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  arrowLeft: 'M19 12H5 M12 19l-7-7 7-7',
  chevronLeft: 'M15 18l-6-6 6-6',
  chevronRight: 'M9 18l6-6-6-6',
  repeat: 'M17 2l4 4-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 0 1-3 3H3',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4 M21 3v6h-6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4',
  settings: 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M16 4v4 M10 10v4 M18 16v4',
  tag: 'M3 12V4h8l10 10-8 8L3 12z M7.5 7.5h.01',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21a7 7 0 0 1 14 0 M16 3.1a4 4 0 0 1 0 7.8 M22 21a7 7 0 0 0-4-6.3',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.9 1.9 0 0 0 3.4 0',
  image: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15.5 9.5h.01',
  upload: 'M12 15V4 M7 9l5-5 5 5 M4 15v5h16v-5',
}

/** Imagen de producto con respaldo: si no hay URL o no carga, muestra el ícono. */
export function ProductImage({ src, alt = '', iconSize = 44 }) {
  const [failed, setFailed] = useState(null)
  if (!src || failed === src) return <Icon name="box" size={iconSize} />
  return <img className="product-img" src={src} alt={alt} loading="lazy" decoding="async"
    onError={() => setFailed(src)} />
}

export function Icon({ name, size = 20, className }) {
  return <svg aria-hidden="true" focusable="false" className={className} width={size} height={size}
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

export function Spinner({ label = 'Cargando' }) {
  return <span className="spinner" role="status" aria-label={label} />
}

export function StatusBadge({ estado }) {
  const state = ORDER_STATES[estado] || { label: estado, icon: 'info' }
  return <span className={'badge badge-' + estado}><Icon name={state.icon} size={14} />{state.label}</span>
}

export function StockBadge({ stock }) {
  if (!Number.isFinite(stock)) return null
  const tone = stock <= 0 ? 'out' : stock <= LOW_STOCK ? 'low' : 'on'
  return <span className={'badge badge-' + tone}>
    <Icon name={stock <= 0 ? 'close' : 'box'} size={14} />
    {stock <= 0 ? 'Agotado' : stock <= LOW_STOCK ? 'Quedan ' + stock : stock + ' disponibles'}
  </span>
}

export function EmptyState({ icon = 'box', title, children, action }) {
  return <div className="empty-state">
    <span className="empty-icon"><Icon name={icon} size={28} /></span>
    <h2>{title}</h2>
    {children && <p className="muted">{children}</p>}
    {action}
  </div>
}

export function ErrorState({ message, onRetry }) {
  return <div className="empty-state" role="alert">
    <span className="empty-icon danger"><Icon name="alert" size={28} /></span>
    <h2>No pudimos cargar la información</h2>
    <p className="muted">{message}</p>
    {onRetry && <button className="btn" onClick={onRetry}><Icon name="refresh" size={18} />Reintentar</button>}
  </div>
}

export function Pagination({ count, page, pageSize = 25, onChange }) {
  const pages = Math.ceil((count || 0) / pageSize)
  if (pages <= 1) return null
  const visible = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter(value => value >= 1 && value <= pages).sort((a, b) => a - b)
  return <nav className="pagination" aria-label="Paginación">
    <button className="btn btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
      <Icon name="chevronLeft" size={18} /><span className="hide-sm">Anterior</span>
    </button>
    <ol>
      {visible.map((value, index) => <li key={value}>
        {index > 0 && value - visible[index - 1] > 1 && <span className="ellipsis" aria-hidden="true">…</span>}
        <button className={'page-btn' + (value === page ? ' active' : '')}
          aria-current={value === page ? 'page' : undefined}
          aria-label={'Página ' + value} onClick={() => onChange(value)}>{value}</button>
      </li>)}
    </ol>
    <button className="btn btn-ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
      <span className="hide-sm">Siguiente</span><Icon name="chevronRight" size={18} />
    </button>
  </nav>
}

/** Diálogo modal nativo: gestiona foco, Escape y fondo inerte. */
export function Modal({ open, onClose, title, children, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return <dialog ref={ref} className={'modal ' + className} aria-labelledby="modal-title"
    onClose={onClose} onClick={event => { if (event.target === ref.current) onClose() }}>
    {open && <div className="modal-body">
      <header className="modal-header">
        <h2 id="modal-title">{title}</h2>
        <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
      </header>
      {children}
    </div>}
  </dialog>
}

const ToastContext = createContext(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const dismiss = useCallback(id => setToasts(items => items.filter(item => item.id !== id)), [])
  const notify = useCallback((message, { tone = 'success', action, duration = 4500 } = {}) => {
    const id = Date.now() + Math.random()
    setToasts(items => [...items.slice(-2), { id, message, tone, action }])
    setTimeout(() => dismiss(id), duration)
  }, [dismiss])
  return <ToastContext.Provider value={notify}>
    {children}
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map(toast => <div key={toast.id} className={'toast toast-' + toast.tone}>
        <Icon name={toast.tone === 'error' ? 'alert' : toast.tone === 'info' ? 'info' : 'check'} size={18} />
        <span>{toast.message}</span>
        {toast.action && <button className="toast-action" onClick={() => {
          toast.action.onClick()
          dismiss(toast.id)
        }}>{toast.action.label}</button>}
        <button className="icon-btn" aria-label="Cerrar aviso" onClick={() => dismiss(toast.id)}>
          <Icon name="close" size={16} />
        </button>
      </div>)}
    </div>
  </ToastContext.Provider>
}

export function QuantityControl({ value, onChange, min = 1, max = 999, label, disabled, compact }) {
  return <div className={'qty' + (compact ? ' qty-compact' : '')} role="group" aria-label={'Cantidad de ' + label}>
    <button type="button" className="icon-btn" disabled={disabled || value <= min}
      aria-label={'Reducir cantidad de ' + label} onClick={() => onChange(value - 1)}>
      <Icon name="minus" size={16} />
    </button>
    <input type="number" inputMode="numeric" min={min} max={max} value={value} disabled={disabled}
      aria-label={'Cantidad de ' + label}
      onChange={event => {
        const next = Math.round(Number(event.target.value))
        if (Number.isFinite(next) && next >= min && next <= max) onChange(next)
      }} />
    <button type="button" className="icon-btn" disabled={disabled || value >= max}
      aria-label={'Aumentar cantidad de ' + label} onClick={() => onChange(value + 1)}>
      <Icon name="plus" size={16} />
    </button>
  </div>
}
