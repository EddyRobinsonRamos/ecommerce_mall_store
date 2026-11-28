import { useState } from 'react'
import { money, ORDER_STATES, useResource } from '../lib'
import { EmptyState, ErrorState, Icon } from '../components/ui'

const LIMA_OFFSET = '-05:00'

export default function Admin() {
  const [range, setRange] = useState({ desde: '', hasta: '' })
  const [reload, setReload] = useState(0)
  const invalid = range.desde && range.hasta && range.desde > range.hasta
  const params = new URLSearchParams()
  if (range.desde) params.set('fecha_desde', range.desde + 'T00:00:00' + LIMA_OFFSET)
  if (range.hasta && !invalid) params.set('fecha_hasta', range.hasta + 'T23:59:59' + LIMA_OFFSET)
  const query = params.toString() ? '?' + params : ''
  const states = useResource('reportes/pedidos-por-estado/' + query, reload)
  const sold = useResource('reportes/productos-vendidos/' + query, reload)
  const retry = () => setReload(value => value + 1)

  const totalOrders = (states.data || []).reduce((sum, row) => sum + row.cantidad, 0)
  const revenue = (sold.data || []).reduce((sum, row) => sum + Number(row.importe), 0)
  const maxUnits = Math.max(1, ...(sold.data || []).map(row => row.unidades))

  return <div className="admin">
    <form className="card date-filter" onSubmit={event => event.preventDefault()} aria-label="Rango de fechas">
      <div className="field">
        <label htmlFor="desde">Desde</label>
        <input id="desde" type="date" value={range.desde} max={range.hasta || undefined}
          onChange={event => setRange({ ...range, desde: event.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="hasta">Hasta</label>
        <input id="hasta" type="date" value={range.hasta} min={range.desde || undefined}
          aria-invalid={Boolean(invalid)} onChange={event => setRange({ ...range, hasta: event.target.value })} />
      </div>
      {(range.desde || range.hasta) && <button type="button" className="btn btn-ghost"
        onClick={() => setRange({ desde: '', hasta: '' })}>Todo el periodo</button>}
      {invalid && <small className="field-error" role="alert">La fecha inicial debe ser anterior a la final.</small>}
    </form>

    <section aria-labelledby="kpi-title">
      <h2 id="kpi-title" className="section-title">Pedidos por estado</h2>
      {states.error ? <ErrorState message={states.error} onRetry={retry} />
        : <div className="kpis">
          <div className="kpi">
            <span className="kpi-label"><Icon name="orders" size={16} />Total de pedidos</span>
            <strong className="kpi-value">{states.data ? totalOrders : '—'}</strong>
          </div>
          {Object.entries(ORDER_STATES).map(([key, state]) => {
            const row = states.data?.find(item => item.estado === key)
            return <a key={key} className={'kpi kpi-' + key} href="#/pedidos">
              <span className="kpi-label"><Icon name={state.icon} size={16} />{state.label}</span>
              <strong className="kpi-value">{row ? row.cantidad : '—'}</strong>
            </a>
          })}
          <div className="kpi">
            <span className="kpi-label"><Icon name="chart" size={16} />Ventas cobradas</span>
            <strong className="kpi-value">{sold.data ? money.format(revenue) : '—'}</strong>
          </div>
        </div>}
    </section>

    <section className="card" aria-labelledby="sold-title">
      <div className="card-header">
        <div>
          <h2 id="sold-title">Productos vendidos</h2>
          <small className="muted">Pedidos pagados y entregados, ordenados por unidades.</small>
        </div>
      </div>
      {sold.error ? <ErrorState message={sold.error} onRetry={retry} />
        : !sold.data ? <div className="list-skeleton">{[1, 2, 3].map(key => <div key={key} className="skeleton skeleton-row" />)}</div>
          : !sold.data.length ? <EmptyState icon="chart" title="Sin ventas en este periodo">
            Las ventas aparecen cuando un pedido se marca como pagado.
          </EmptyState>
            : <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Unidades e importes vendidos por producto</caption>
                <thead><tr><th scope="col">Producto</th><th scope="col" className="bar-col">Unidades</th>
                  <th scope="col" className="num">Importe</th></tr></thead>
                <tbody>
                  {sold.data.map(row => <tr key={row.producto_id}>
                    <td data-label="Producto"><strong>{row.descripcion || 'Producto #' + row.producto_id}</strong>
                      <small className="muted block">SKU {row.sku}</small></td>
                    <td data-label="Unidades" className="bar-col">
                      <div className="meter-cell">
                        <div className="meter" title={row.unidades + ' unidades'}>
                          <span className="meter-fill" style={{ width: (row.unidades / maxUnits * 100) + '%' }} />
                        </div>
                        <span className="meter-value">{row.unidades}</span>
                      </div>
                    </td>
                    <td data-label="Importe" className="num"><strong>{money.format(row.importe)}</strong></td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
    </section>
  </div>
}
