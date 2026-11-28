import { useEffect, useState } from 'react'
import { api, listAll, rememberProducts } from '../api'
import { clientName, LOW_STOCK, money, stockOf } from '../lib'
import { EmptyState, Icon, ProductImage, QuantityControl } from '../components/ui'

export default function Cart({ cart, isAdmin, onQuantity, onRemove, onClear, onOrdered, onStock, goShopping }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [clients, setClients] = useState([])
  const [client, setClient] = useState('')
  const [stockCheck, setStockCheck] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    const controller = new AbortController()
    listAll('clientes/?estado=true', controller.signal).then(setClients).catch(() => {})
    return () => controller.abort()
  }, [isAdmin])

  // El carrito se guarda en el navegador: al abrirlo se consulta el stock actual de cada producto.
  const ids = cart.map(item => item.id).join(',')
  useEffect(() => {
    if (!ids) return
    const controller = new AbortController()
    Promise.all(ids.split(',').map(id => api('productos/' + id + '/', { signal: controller.signal })
      .then(product => { rememberProducts([product]); return [id, product.activo ? product.stock : 0] })
      .catch(error => error.status === 404 ? [id, 0] : null)))
      .then(rows => { if (!controller.signal.aborted) onStock(Object.fromEntries(rows.filter(Boolean))) })
    return () => controller.abort()
    // Solo se vuelve a consultar cuando cambian los productos del carrito, no sus cantidades.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, stockCheck])

  const shortage = cart.filter(item => item.quantity > stockOf(item))
  const units = cart.reduce((sum, item) => sum + item.quantity, 0)
  const total = cart.reduce((sum, item) => sum + Number(item.precio) * item.quantity, 0)

  async function checkout() {
    if (shortage.length) {
      setError('Ajusta las cantidades marcadas: superan el stock disponible.')
      return
    }
    if (isAdmin && !client) {
      setError('Selecciona el cliente para el que registras el pedido.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const detalles = cart.map(({ id, quantity }) => ({ producto: id, cantidad: quantity }))
      const order = await api('pedidos/', { body: { detalles, ...(isAdmin && { cliente: Number(client) }) } })
      onOrdered(order)
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
      setStockCheck(value => value + 1)
    }
  }

  if (!cart.length) return <EmptyState icon="cart" title="Tu carrito está vacío"
    action={<button className="btn btn-primary" onClick={goShopping}>Explorar el catálogo</button>}>
    Agrega productos desde el catálogo y aparecerán aquí.
  </EmptyState>

  return <div className="cart-layout">
    <section className="card cart-items" aria-label="Productos en el carrito">
      <div className="card-header">
        <h2>{units} {units === 1 ? 'artículo' : 'artículos'}</h2>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={onClear}>
          <Icon name="trash" size={16} />Vaciar
        </button>
      </div>
      <ul className="line-items">
        {cart.map(item => <li key={item.id} className="line-item">
          <div className="line-thumb" aria-hidden="true"><ProductImage src={item.imagen_url} iconSize={24} /></div>
          <div className="line-info">
            <strong>{item.descripcion}</strong>
            <small className="muted">SKU {item.sku} · {money.format(item.precio)} c/u</small>
            {item.stock === 0 ? <small className="text-danger">Agotado: quítalo para continuar.</small>
              : item.quantity > stockOf(item) ? <small className="text-danger">Solo hay {item.stock} disponibles.</small>
                : item.stock <= LOW_STOCK && <small className="muted">Quedan {item.stock} en stock.</small>}
          </div>
          <QuantityControl compact value={item.quantity} label={item.descripcion} disabled={busy || item.stock === 0}
            max={Math.max(item.quantity, Math.min(999, stockOf(item)))}
            onChange={value => onQuantity(item.id, value)} />
          <strong className="line-total">{money.format(Number(item.precio) * item.quantity)}</strong>
          <button className="icon-btn danger" disabled={busy} aria-label={'Quitar ' + item.descripcion}
            onClick={() => onRemove(item)}><Icon name="trash" size={18} /></button>
        </li>)}
      </ul>
    </section>

    <aside className="card cart-summary" aria-label="Resumen del pedido">
      <h2>Resumen</h2>
      {isAdmin && <div className="field">
        <label htmlFor="cliente">Cliente<span className="req" aria-hidden="true"> *</span></label>
        <select id="cliente" value={client} onChange={event => { setClient(event.target.value); setError('') }}>
          <option value="">Selecciona un cliente</option>
          {clients.map(item => <option key={item.id} value={item.id}>
            {clientName(item)} (@{item.username}){item.documento_identidad ? ' · ' + item.documento_identidad : ''}
          </option>)}
        </select>
      </div>}
      <dl className="totals">
        <div><dt>Productos ({units})</dt><dd>{money.format(total)}</dd></div>
        <div className="totals-grand"><dt>Total</dt><dd>{money.format(total)}</dd></div>
      </dl>
      {shortage.length > 0 && !error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} />
        <span>{shortage.length === 1 ? 'Un producto supera' : shortage.length + ' productos superan'} el stock disponible. Ajusta las cantidades para confirmar.</span></div>}
      {error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} />{error}</div>}
      <button className="btn btn-primary btn-block btn-lg" disabled={busy || shortage.length > 0} onClick={checkout}>
        {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Registrando…</> : 'Confirmar pedido'}
      </button>
      <p className="hint"><Icon name="info" size={16} /><span>El pedido queda <strong>pendiente</strong> hasta que se registre el pago en caja. Puedes cancelarlo mientras esté pendiente.</span></p>
      <button className="link" onClick={goShopping}>Seguir comprando</button>
    </aside>
  </div>
}
