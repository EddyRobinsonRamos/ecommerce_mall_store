import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ensureRole, forgetProducts, getSession, logout } from './api'
import { stockOf, useDebounced, useHashRoute, useStoredState } from './lib'
import { Icon, ToastProvider, useToast } from './components/ui'
import Notifications from './components/Notifications'
import Auth from './views/Auth'
import Catalog from './views/Catalog'
import Cart from './views/Cart'
import { OrderDetail, Orders } from './views/Orders'
import Admin from './views/Admin'
import Manage from './views/Manage'
import './style.css'

/** `store`: secciones de la tienda; el administrador solo las ve al activar "Ver tienda". */
const SECTIONS = {
  admin: { label: 'Dashboard', icon: 'chart', subtitle: 'Resumen de pedidos y ventas.', admin: true },
  catalogo: { label: 'Catálogo', icon: 'box', subtitle: 'Encuentra lo que buscas y agrégalo a tu carrito.', store: true },
  carrito: { label: 'Carrito', icon: 'cart', subtitle: 'Revisa tus productos antes de confirmar el pedido.', store: true },
  pedidos: { label: 'Pedidos', icon: 'orders', subtitle: 'Consulta el estado de tus compras.', adminSubtitle: 'Revisa, cobra y entrega los pedidos de los clientes.' },
  gestion: { label: 'Gestión', icon: 'settings', subtitle: 'Crea y edita productos, categorías y clientes.', admin: true },
}
const NAV = {
  client: ['catalogo', 'carrito', 'pedidos'],
  panel: ['admin', 'pedidos', 'gestion'],
  store: ['catalogo', 'carrito'],
}

function UserMenu({ session, onSignOut, busy }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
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
  const isAdmin = session.role === 'administrador'
  return <div className="user-menu" ref={ref}>
    <button className="avatar-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}
      aria-label={'Cuenta de ' + session.username}>
      <span className="avatar" aria-hidden="true">{session.username.slice(0, 1).toUpperCase()}</span>
      <span className="hide-md">{session.username}</span>
    </button>
    {open && <div className="menu">
      <div className="menu-head">
        <strong>{session.username}</strong>
        <span className="chip chip-sm">{isAdmin ? 'Administrador' : 'Cliente'}</span>
      </div>
      <button className="menu-item" disabled={busy} onClick={onSignOut}>
        <Icon name="logout" size={18} />{busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
    </div>}
  </div>
}

function Shop() {
  const notify = useToast()
  const [session, setSession] = useState(getSession)
  const [authNotice, setAuthNotice] = useState('')
  const [route, navigate] = useHashRoute('')
  const [draft, setDraft] = useState('')
  const search = useDebounced(draft.trim())
  const [cart, setCart] = useStoredState('mall-store-cart:' + (session?.username || ''), [])
  const [signingOut, setSigningOut] = useState(false)
  const [notificationsKey, setNotificationsKey] = useState(0)
  const headingRef = useRef(null)
  const isAdmin = session?.role === 'administrador'

  useEffect(() => {
    const expired = () => {
      setSession(null)
      setAuthNotice('Tu sesión venció. Ingresa de nuevo para continuar.')
    }
    window.addEventListener('mall-session-expired', expired)
    return () => window.removeEventListener('mall-session-expired', expired)
  }, [])

  useEffect(() => {
    if (session && !session.role) ensureRole().then(value => value && setSession(value)).catch(() => {})
  }, [session])

  // Vista inicial: el administrador entra a su panel (Dashboard); el cliente, al catálogo
  const home = isAdmin ? 'admin' : 'catalogo'
  const sectionKey = SECTIONS[route.name] && (!SECTIONS[route.name].admin || isAdmin) ? route.name : home
  const section = SECTIONS[sectionKey]
  const storeView = !isAdmin || Boolean(section.store)
  const orderId = sectionKey === 'pedidos' && /^\d+$/.test(route.param || '') ? route.param : null

  useEffect(() => {
    document.title = (orderId ? 'Pedido' : section.label) + ' · Mall Store'
    if (headingRef.current && document.activeElement?.tagName !== 'INPUT') headingRef.current.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [sectionKey, orderId, section.label])

  if (!session) return <Auth notice={authNotice} onLogin={value => {
    setSession(value)
    setAuthNotice('')
    navigate('') // cada sesión empieza en su vista inicial
  }} />

  /** Agrega sin superar el stock disponible; devuelve cuántas unidades se agregaron. */
  function addToCart(product, amount) {
    const inCart = cart.find(item => item.id === product.id)?.quantity || 0
    const added = Math.max(0, Math.min(amount, stockOf(product) - inCart))
    if (!added) return 0
    const stock = Number.isFinite(product.stock) ? product.stock : undefined
    setCart(items => items.some(item => item.id === product.id)
      ? items.map(item => item.id === product.id ? { ...item, stock, imagen_url: product.imagen_url, quantity: item.quantity + added } : item)
      : [...items, {
        id: product.id, sku: product.sku, descripcion: product.descripcion, precio: product.precio, imagen_url: product.imagen_url, stock, quantity: added,
      }])
    return added
  }
  function add(product, amount = 1) {
    const added = addToCart(product, amount)
    if (!added) {
      notify('No hay más unidades disponibles de ' + product.descripcion + '.', { tone: 'error' })
      return
    }
    const action = sectionKey !== 'carrito' && { label: 'Ver carrito', onClick: () => navigate('carrito') }
    if (added < amount) notify('Solo se agregaron ' + added + ' de ' + product.descripcion + ' por el stock disponible.', { tone: 'info', action })
    else notify(product.descripcion + ' agregado al carrito.', { action })
  }
  function setQuantity(id, quantity) {
    setCart(items => items.map(item => item.id === id ? { ...item, quantity: Math.min(quantity, stockOf(item)) } : item)
      .filter(item => item.quantity > 0))
  }
  /** Actualiza el stock guardado en el carrito con el valor actual de la API. */
  function syncStock(stocks) {
    setCart(items => items.map(item => item.id in stocks ? { ...item, stock: stocks[item.id] } : item))
  }
  function remove(product) {
    const snapshot = cart
    setQuantity(product.id, 0)
    notify(product.descripcion + ' se quitó del carrito.', {
      tone: 'info', action: { label: 'Deshacer', onClick: () => setCart(snapshot) },
    })
  }
  function clearCart() {
    const snapshot = cart
    setCart([])
    notify('Carrito vaciado.', { tone: 'info', action: { label: 'Deshacer', onClick: () => setCart(snapshot) } })
  }
  async function signOut() {
    setSigningOut(true)
    try { await logout() } catch { /* La sesión local se cierra igualmente. */ }
    setSigningOut(false)
    setSession(null)
    setDraft('')
    navigate('')
  }

  const units = cart.reduce((total, item) => total + item.quantity, 0)
  const navItems = NAV[!isAdmin ? 'client' : storeView ? 'store' : 'panel'].map(key => [key, SECTIONS[key]])
  const subtitle = isAdmin && section.adminSubtitle || section.subtitle
  const navLink = ([key, item], className) => <a key={key} href={'#/' + key} className={className}
    aria-current={sectionKey === key ? 'page' : undefined}>
    <span className="nav-icon"><Icon name={item.icon} />
      {key === 'carrito' && units > 0 && <span className="badge-count" aria-hidden="true">{units > 99 ? '99+' : units}</span>}
    </span>
    <span>{item.label}{key === 'carrito' && units > 0 && <span className="sr-only"> ({units} artículos)</span>}</span>
  </a>

  return <>
    <a className="skip-link" href="#contenido" onClick={event => {
      event.preventDefault()
      headingRef.current?.focus()
    }}>Saltar al contenido</a>
    <header className="site-header">
      <div className="container header-row">
        <a className="brand" href={'#/' + (storeView ? 'catalogo' : 'admin')}><span className="brand-mark"><Icon name="bag" /></span>
          <span>Mall Store</span>{isAdmin && !storeView && <span className="chip chip-sm hide-md">Panel</span>}</a>
        {storeView && <form className="search" role="search" onSubmit={event => {
          event.preventDefault()
          if (sectionKey !== 'catalogo') navigate('catalogo')
        }}>
          <Icon name="search" size={18} className="search-icon" />
          <input type="search" aria-label="Buscar productos" placeholder="Buscar por nombre o SKU…"
            value={draft} enterKeyHint="search" onChange={event => {
              setDraft(event.target.value)
              if (sectionKey !== 'catalogo') navigate('catalogo')
            }} />
        </form>}
        <div className="header-actions">
          {isAdmin && <a className="btn btn-sm view-toggle" href={storeView ? '#/admin' : '#/catalogo'}
            aria-label={storeView ? 'Volver al panel de administración' : 'Ver la tienda'}>
            <Icon name={storeView ? 'chart' : 'bag'} size={18} />
            <span className="hide-md">{storeView ? 'Volver al panel' : 'Ver tienda'}</span>
          </a>}
          <Notifications key={session.username} username={session.username} refreshKey={notificationsKey}
            isAdmin={isAdmin} onOpenOrder={id => navigate('pedidos/' + id)} />
          {storeView && <a className="icon-btn cart-btn" href="#/carrito" aria-label={'Carrito, ' + units + ' artículos'}>
            <Icon name="cart" />
            {units > 0 && <span className="badge-count" aria-hidden="true">{units > 99 ? '99+' : units}</span>}
          </a>}
          <UserMenu session={session} busy={signingOut} onSignOut={signOut} />
        </div>
      </div>
      <nav className="container desktop-nav" aria-label="Secciones">
        {navItems.map(item => navLink(item, 'tab'))}
      </nav>
    </header>

    <main id="contenido" className="container page">
      {!orderId && <div className="page-heading">
        <h1 ref={headingRef} tabIndex={-1}>{section.label}</h1>
        <p className="muted">{subtitle}</p>
      </div>}
      {orderId && <h1 ref={headingRef} tabIndex={-1} className="sr-only">Detalle del pedido</h1>}

      {sectionKey === 'catalogo' && <Catalog search={search} clearSearch={() => setDraft('')}
        cart={cart} onAdd={add} onQuantity={setQuantity} />}
      {sectionKey === 'carrito' && <Cart cart={cart} isAdmin={isAdmin} onQuantity={setQuantity} onRemove={remove}
        onClear={clearCart} goShopping={() => navigate('catalogo')} onStock={syncStock}
        onOrdered={order => {
          forgetProducts()
          setCart([])
          setNotificationsKey(value => value + 1)
          notify('¡Pedido registrado! Te mostramos el detalle.')
          navigate('pedidos/' + order.id)
        }} />}
      {sectionKey === 'pedidos' && !orderId && <Orders isAdmin={isAdmin} goShopping={() => navigate('catalogo')}
        client={isAdmin ? route.query.get('cliente') : null} clearClient={() => navigate('pedidos')} />}
      {orderId && <OrderDetail key={orderId} id={orderId} isAdmin={isAdmin}
        onReorder={addToCart}
        back={() => navigate('pedidos')} />}
      {sectionKey === 'admin' && <Admin />}
      {sectionKey === 'gestion' && <Manage tab={route.param} onTab={tab => navigate('gestion/' + tab)} />}
    </main>

    <nav className="bottom-nav" aria-label="Secciones">
      {navItems.map(item => navLink(item, 'bottom-tab'))}
    </nav>
  </>
}

createRoot(document.getElementById('root')).render(<StrictMode>
  <ToastProvider><Shop /></ToastProvider>
</StrictMode>)
