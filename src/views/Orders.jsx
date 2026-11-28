import { useEffect, useState } from 'react'
import { api, forgetProducts, getProduct, rememberProducts } from '../api'
import { formatDate, money, orderClient, ORDER_STATES, PAYMENT_TYPES, shortTicket, stockOf, useDebounced, useResource } from '../lib'
import { EmptyState, ErrorState, Icon, Modal, Pagination, QuantityControl, StatusBadge, useToast } from '../components/ui'

const FILTERS = [['', 'Todos'], ...Object.entries(ORDER_STATES).map(([key, value]) => [key, value.label])]

export function Orders({ isAdmin, goShopping, client, clearClient }) {
  const [estado, setEstado] = useState('')
  const filterKey = estado + '|' + (client || '')
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 })
  const page = pageState.key === filterKey ? pageState.page : 1
  const setPage = value => setPageState({ key: filterKey, page: value })
  const [reload, setReload] = useState(0)
  const params = new URLSearchParams({ page })
  if (estado) params.set('estado', estado)
  if (client) params.set('cliente', client)
  const orders = useResource('pedidos/?' + params, reload)
  const items = orders.data?.results ?? []

  return <>
    <div className="segmented" role="tablist" aria-label="Filtrar por estado">
      {FILTERS.map(([key, label]) => <button key={key} role="tab" aria-selected={estado === key}
        className={estado === key ? 'active' : ''} onClick={() => setEstado(key)}>{label}</button>)}
    </div>
    {client && <div className="active-filters" aria-label="Filtros activos">
      <button className="chip chip-removable" onClick={clearClient} aria-label={'Quitar filtro cliente #' + client}>
        Cliente #{client}<Icon name="close" size={14} />
      </button>
    </div>}

    {orders.error ? <ErrorState message={orders.error} onRetry={() => setReload(value => value + 1)} />
      : orders.loading && !orders.data ? <div className="card"><div className="list-skeleton">
        {[1, 2, 3, 4].map(key => <div key={key} className="skeleton skeleton-row" />)}
      </div></div>
        : !items.length ? <EmptyState icon="orders" title={estado ? 'No hay pedidos en este estado' : 'Aún no tienes pedidos'}
          action={!estado && !isAdmin && <button className="btn btn-primary" onClick={goShopping}>Empezar a comprar</button>}>
          {estado ? 'Prueba con otro filtro.' : 'Cuando confirmes un pedido, podrás seguir su estado aquí.'}
        </EmptyState>
          : <ul className={'order-list card' + (orders.loading ? ' is-loading' : '')} aria-busy={orders.loading}>
            {items.map(order => {
              const units = order.detalles.reduce((sum, line) => sum + line.cantidad, 0)
              return <li key={order.id}>
                <a className="order-row" href={'#/pedidos/' + order.id}>
                  <div className="order-main">
                    <strong>Pedido #{shortTicket(order)}</strong>
                    <small className="muted">{formatDate(order.fecha)} · {units} {units === 1 ? 'unidad' : 'unidades'}
                      {isAdmin && ' · ' + orderClient(order)}</small>
                  </div>
                  <StatusBadge estado={order.estado} />
                  <strong className="order-total">{money.format(order.subtotal)}</strong>
                  <Icon name="chevronRight" size={18} className="order-chevron" />
                </a>
              </li>
            })}
          </ul>}

    <Pagination count={orders.data?.count} page={page} onChange={value => { setPage(value); window.scrollTo({ top: 0 }) }} />
  </>
}

function Timeline({ estado }) {
  const steps = Object.keys(ORDER_STATES)
  const current = steps.indexOf(estado)
  return <ol className="timeline" aria-label="Progreso del pedido">
    {steps.map((step, index) => <li key={step} className={index <= current ? 'done' : ''}
      aria-current={index === current ? 'step' : undefined}>
      <span className="timeline-dot"><Icon name={index < current ? 'check' : ORDER_STATES[step].icon} size={16} /></span>
      <span>{ORDER_STATES[step].label}</span>
    </li>)}
  </ol>
}

export function OrderDetail({ id, isAdmin, onReorder, back }) {
  const notify = useToast()
  const [reload, setReload] = useState(0)
  const order = useResource('pedidos/' + id + '/', reload)
  const [products, setProducts] = useState({})
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [editing, setEditing] = useState(false)
  const [payment, setPayment] = useState(PAYMENT_TYPES[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const data = order.data
  useEffect(() => {
    if (!data) return
    let alive = true
    for (const line of data.detalles) {
      getProduct(line.producto)
        .then(product => alive && setProducts(map => ({ ...map, [line.producto]: product })))
        .catch(() => alive && setProducts(map => ({ ...map, [line.producto]: null })))
    }
    return () => { alive = false }
  }, [data])

  async function run(task, success) {
    setBusy(true)
    setError('')
    try {
      await task()
      notify(success)
      return true
    } catch (failure) {
      setError(failure.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (await run(() => api('pedidos/' + id + '/', { method: 'DELETE' }), 'Pedido cancelado. Las unidades vuelven al stock.')) {
      forgetProducts(data.detalles.map(line => line.producto))
      back()
    }
    setConfirmCancel(false)
  }
  const advance = next => run(
    () => api('pedidos/' + id + '/estado/', { body: { estado: next, ...(next === 'pagado' && { tipo_pago: payment }) } }),
    next === 'pagado' ? 'Pago registrado.' : 'Pedido marcado como entregado.',
  ).then(ok => ok && setReload(value => value + 1))

  function reorder() {
    let partial = 0
    const added = data.detalles.filter(line => {
      const product = products[line.producto]
      if (!product || product.activo === false) return false
      const units = onReorder(product, line.cantidad)
      if (units > 0 && units < line.cantidad) partial += 1
      return units > 0
    })
    const missing = data.detalles.length - added.length
    const notes = [missing && `${missing} sin stock o no disponibles`, partial && `${partial} con menos unidades por el stock`].filter(Boolean)
    notify(notes.length ? `Se agregaron ${added.length} productos (${notes.join('; ')}).` : 'Productos agregados al carrito.',
      { tone: notes.length ? 'info' : 'success' })
  }

  const backLink = <button className="btn btn-ghost back-btn" onClick={back}><Icon name="arrowLeft" size={18} />{isAdmin ? 'Pedidos' : 'Mis pedidos'}</button>
  if (order.error) return <>{backLink}<ErrorState message={order.error} onRetry={() => setReload(value => value + 1)} /></>
  if (!data) return <>{backLink}<div className="card"><div className="list-skeleton">
    {[1, 2, 3].map(key => <div key={key} className="skeleton skeleton-row" />)}</div></div></>

  const pending = data.estado === 'pendiente'
  return <>
    {backLink}
    <div className="order-detail">
      <section className="card">
        <div className="card-header wrap">
          <div>
            <h2>Pedido #{shortTicket(data)}</h2>
            <small className="muted">{formatDate(data.fecha)}{isAdmin && ' · ' + orderClient(data)}</small>
          </div>
          <StatusBadge estado={data.estado} />
        </div>
        <Timeline estado={data.estado} />
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Productos del pedido</caption>
            <thead><tr><th scope="col">Producto</th><th scope="col" className="num">Cant.</th>
              <th scope="col" className="num">Precio</th><th scope="col" className="num">Importe</th></tr></thead>
            <tbody>
              {data.detalles.map(line => {
                const product = products[line.producto]
                return <tr key={line.producto}>
                  <td data-label="Producto">
                    {product === undefined ? <span className="skeleton skeleton-line inline" />
                      : <><strong>{product?.descripcion || 'Producto #' + line.producto}</strong>
                        {product && <small className="muted block">SKU {product.sku}</small>}</>}
                  </td>
                  <td data-label="Cantidad" className="num">{line.cantidad}</td>
                  <td data-label="Precio" className="num">{money.format(line.precio)}</td>
                  <td data-label="Importe" className="num"><strong>{money.format(line.precio * line.cantidad)}</strong></td>
                </tr>
              })}
            </tbody>
          </table>
        </div>
      </section>

      <aside className="card order-side">
        <h2>Resumen</h2>
        <dl className="totals">
          <div><dt>Ticket</dt><dd className="mono" title={data.ticket}>{shortTicket(data)}</dd></div>
          <div><dt>IGV aplicable</dt><dd>{Number(data.igv)}%</dd></div>
          {data.tipo_pago && <div><dt>Forma de pago</dt><dd className="capitalize">{data.tipo_pago}</dd></div>}
          <div className="totals-grand"><dt>Total</dt><dd>{money.format(data.subtotal)}</dd></div>
        </dl>
        {error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} />{error}</div>}

        {isAdmin && pending && <div className="field">
          <label htmlFor="tipo-pago">Forma de pago</label>
          <select id="tipo-pago" value={payment} onChange={event => setPayment(event.target.value)}>
            {PAYMENT_TYPES.map(type => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
          </select>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => advance('pagado')}>
            <Icon name="card" size={18} />Registrar pago
          </button>
        </div>}
        {isAdmin && data.estado === 'pagado' && <button className="btn btn-primary btn-block" disabled={busy}
          onClick={() => advance('entregado')}><Icon name="check" size={18} />Marcar como entregado</button>}

        {!isAdmin && <button className="btn btn-block" disabled={busy} onClick={reorder}>
          <Icon name="repeat" size={18} />Volver a pedir
        </button>}
        {pending && <button className="btn btn-block" disabled={busy} onClick={() => setEditing(true)}>
          <Icon name="edit" size={18} />Editar productos
        </button>}
        {pending && <button className="btn btn-danger-ghost btn-block" disabled={busy} onClick={() => setConfirmCancel(true)}>
          <Icon name="trash" size={18} />Cancelar pedido
        </button>}
        {pending && !isAdmin && <p className="hint"><Icon name="info" size={16} />Acércate a caja para registrar el pago.</p>}
      </aside>
    </div>

    {editing && <OrderEditor order={data} products={products} onClose={() => setEditing(false)}
      onSaved={() => {
        forgetProducts()
        setProducts({})
        setEditing(false)
        notify('Pedido actualizado.')
        setReload(value => value + 1)
      }} />}

    <Modal open={confirmCancel} onClose={() => !busy && setConfirmCancel(false)} title="¿Cancelar este pedido?">
      <p>El pedido #{shortTicket(data)} se eliminará de forma permanente. Esta acción no se puede deshacer.</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={() => setConfirmCancel(false)}>Mantener pedido</button>
        <button className="btn btn-danger" disabled={busy} onClick={cancel}>
          {busy ? 'Cancelando…' : 'Sí, cancelar'}
        </button>
      </div>
    </Modal>
  </>
}

/** Edita las líneas de un pedido pendiente: cantidades, quitar y agregar productos. */
function OrderEditor({ order, products, onClose, onSaved }) {
  // Lo que ya está en el pedido está reservado: puede mantenerse aunque el stock actual sea menor.
  const reserved = Object.fromEntries(order.detalles.map(line => [line.producto, line.cantidad]))
  const limit = (id, product) => Math.min(999, stockOf(product) + (reserved[id] || 0))
  const [lines, setLines] = useState(() => order.detalles.map(line => ({
    producto: line.producto, cantidad: line.cantidad, precio: Number(line.precio),
    nombre: products[line.producto]?.descripcion || 'Producto #' + line.producto, sku: products[line.producto]?.sku,
    max: limit(line.producto, products[line.producto]),
  })))
  const [draft, setDraft] = useState('')
  const term = useDebounced(draft.trim())
  const results = useResource(term ? 'productos/?activo=true&search=' + encodeURIComponent(term) : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (results.data?.results) rememberProducts(results.data.results) }, [results.data])

  const setQuantity = (id, cantidad) => setLines(items => items.map(line => line.producto === id ? { ...line, cantidad } : line))
  const remove = id => setLines(items => items.filter(line => line.producto !== id))
  const add = product => setLines(items => items.some(line => line.producto === product.id)
    ? items.map(line => line.producto === product.id ? { ...line, cantidad: Math.min(line.cantidad + 1, line.max) } : line)
    : [...items, {
      producto: product.id, cantidad: 1, precio: Number(product.precio), nombre: product.descripcion, sku: product.sku,
      max: limit(product.id, product),
    }])
  const canAdd = product => {
    const line = lines.find(item => item.producto === product.id)
    return line ? line.cantidad < line.max : limit(product.id, product) > 0
  }
  const total = lines.reduce((sum, line) => sum + line.precio * line.cantidad, 0)

  async function save() {
    setBusy(true)
    setError('')
    try {
      await api('pedidos/' + order.id + '/', {
        method: 'PATCH', body: { detalles: lines.map(({ producto, cantidad }) => ({ producto, cantidad })) },
      })
      onSaved()
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  const found = results.data?.results ?? []
  return <Modal open onClose={() => !busy && onClose()} title={'Editar pedido #' + shortTicket(order)} className="modal-lg">
    {error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} />{error}</div>}
    {lines.length ? <ul className="line-items editor-lines">
      {lines.map(line => <li key={line.producto} className="line-item">
        <div className="line-thumb" aria-hidden="true"><Icon name="box" size={24} /></div>
        <div className="line-info">
          <strong>{line.nombre}</strong>
          <small className="muted">{line.sku && 'SKU ' + line.sku + ' · '}{money.format(line.precio)} c/u</small>
          {Number.isFinite(line.max) && <small className={line.cantidad >= line.max ? 'text-danger' : 'muted'}>
            Máximo {line.max} {line.max === 1 ? 'unidad' : 'unidades'} según el stock.</small>}
        </div>
        <QuantityControl compact value={line.cantidad} label={line.nombre} disabled={busy}
          max={Math.max(line.cantidad, line.max)}
          onChange={value => setQuantity(line.producto, value)} />
        <strong className="line-total">{money.format(line.precio * line.cantidad)}</strong>
        <button className="icon-btn danger" disabled={busy} aria-label={'Quitar ' + line.nombre}
          onClick={() => remove(line.producto)}><Icon name="trash" size={18} /></button>
      </li>)}
    </ul> : <p className="alert alert-info"><Icon name="info" size={18} />El pedido debe tener al menos un producto. Si ya no lo necesitas, cancélalo.</p>}

    <div className="field">
      <label htmlFor="agregar-producto">Agregar producto</label>
      <div className="toolbar-search">
        <Icon name="search" size={18} className="search-icon" />
        <input id="agregar-producto" type="search" placeholder="Buscar por descripción o SKU…" value={draft}
          disabled={busy} onChange={event => setDraft(event.target.value)} />
      </div>
      {term && (results.error ? <small className="field-error">{results.error}</small>
        : !results.data || results.loading ? <small className="muted">Buscando…</small>
          : !found.length ? <small className="muted">No hay productos activos que coincidan.</small>
            : <ul className="picker">
              {found.slice(0, 6).map(product => <li key={product.id}>
                <span><strong>{product.descripcion}</strong>
                  <small className="muted block">SKU {product.sku} · {money.format(product.precio)}
                    {Number.isFinite(product.stock) && ' · ' + (product.stock > 0 ? product.stock + ' en stock' : 'Agotado')}</small></span>
                <button type="button" className="btn btn-sm" disabled={busy || !canAdd(product)} onClick={() => add(product)}
                  aria-label={'Agregar ' + product.descripcion}><Icon name="plus" size={16} />Agregar</button>
              </li>)}
            </ul>)}
    </div>

    <dl className="totals">
      <div className="totals-grand"><dt>Total estimado</dt><dd>{money.format(total)}</dd></div>
    </dl>
    <p className="hint"><Icon name="info" size={16} /><span>Los productos que ya estaban en el pedido conservan su precio original.</span></p>
    <div className="modal-actions">
      <button className="btn" disabled={busy} onClick={onClose}>Cancelar</button>
      <button className="btn btn-primary" disabled={busy || !lines.length} onClick={save}>
        {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Guardando…</> : 'Guardar cambios'}
      </button>
    </div>
  </Modal>
}
