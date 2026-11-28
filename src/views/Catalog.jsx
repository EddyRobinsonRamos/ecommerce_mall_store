import { useEffect, useState } from 'react'
import { listAll, rememberProducts } from '../api'
import { money, stockOf, useResource } from '../lib'
import { EmptyState, ErrorState, Icon, Modal, Pagination, ProductImage, QuantityControl, StockBadge } from '../components/ui'

const TINTS = 6
const PAGE_SIZE = 25

function ProductArt({ product, category, large }) {
  return <div className={'product-art tint-' + (product.clasificacion % TINTS) + (large ? ' large' : '')
    + (product.imagen_url ? ' has-image' : '')}>
    <ProductImage src={product.imagen_url} iconSize={large ? 64 : 44} />
    {category && <span className="product-art-label">{category}</span>}
  </div>
}

function ProductCard({ product, category, quantity, onAdd, onQuantity, onOpen }) {
  const stock = stockOf(product)
  return <article className={'product-card' + (stock <= 0 ? ' is-out' : '')}>
    <button className="product-open" onClick={onOpen} aria-label={'Ver detalles de ' + product.descripcion}>
      <ProductArt product={product} category={category} />
    </button>
    <div className="product-body">
      <span className="product-sku">SKU {product.sku}</span>
      <h3 className="product-title">
        <button className="link-plain" onClick={onOpen}>{product.descripcion}</button>
      </h3>
      <StockBadge stock={product.stock} />
      <div className="product-footer">
        <strong className="price">{money.format(product.precio)}</strong>
        {quantity
          ? <QuantityControl compact value={quantity} min={0} max={Math.max(quantity, Math.min(999, stock))}
            label={product.descripcion} onChange={onQuantity} />
          : <button className="btn btn-primary btn-sm" onClick={() => onAdd(1)} disabled={stock <= 0}
            aria-label={stock <= 0 ? product.descripcion + ' agotado' : 'Agregar ' + product.descripcion + ' al carrito'}>
            {stock <= 0 ? 'Agotado' : <><Icon name="plus" size={16} />Agregar</>}
          </button>}
      </div>
    </div>
  </article>
}

function ProductDialog({ product, category, quantity, onClose, onAdd }) {
  const [amount, setAmount] = useState(1)
  useEffect(() => setAmount(1), [product?.id])
  const room = product ? Math.max(0, Math.min(999, stockOf(product) - (quantity || 0))) : 0
  return <Modal open={Boolean(product)} onClose={onClose} title="Detalle del producto" className="modal-lg">
    {product && <div className="product-detail">
      <ProductArt product={product} category={category} large />
      <div className="product-detail-info">
        {category && <span className="chip">{category}</span>}
        <h3>{product.descripcion}</h3>
        <strong className="price price-lg">{money.format(product.precio)}</strong>
        <dl className="specs">
          <div><dt>SKU</dt><dd>{product.sku}</dd></div>
          {product.sku_padre && <div><dt>SKU padre</dt><dd>{product.sku_padre}</dd></div>}
          {product.descripcion_sku_padre && <div><dt>Línea</dt><dd>{product.descripcion_sku_padre}</dd></div>}
          {Number.isFinite(product.stock) && <div><dt>Stock</dt><dd><StockBadge stock={product.stock} /></dd></div>}
        </dl>
        {quantity > 0 && <p className="hint"><Icon name="cart" size={16} /> Ya tienes {quantity} en tu carrito.</p>}
        {room > 0 ? <div className="product-detail-actions">
          <QuantityControl value={Math.min(amount, room)} max={room} onChange={setAmount} label={product.descripcion} />
          <button className="btn btn-primary btn-lg" onClick={() => { onAdd(Math.min(amount, room)); onClose() }}>
            <Icon name="cart" size={18} />Agregar · {money.format(product.precio * Math.min(amount, room))}
          </button>
        </div> : <p className="alert alert-info"><Icon name="info" size={18} />
          {stockOf(product) <= 0 ? 'Este producto está agotado por ahora.' : 'Ya tienes en tu carrito todo el stock disponible.'}</p>}
      </div>
    </div>}
  </Modal>
}

function SkeletonGrid() {
  return <div className="product-grid" aria-hidden="true">
    {Array.from({ length: 8 }, (_, index) => <div className="product-card skeleton-card" key={index}>
      <div className="skeleton skeleton-art" />
      <div className="product-body">
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line half" />
      </div>
    </div>)}
  </div>
}

export default function Catalog({ search, clearSearch, cart, onAdd, onQuantity }) {
  const [categories, setCategories] = useState([])
  const [categoryState, setCategoryState] = useState({ loading: true })
  const [category, setCategory] = useState('')
  const [price, setPrice] = useState({ min: '', max: '' })
  const [inStock, setInStock] = useState(false)
  const [priceDraft, setPriceDraft] = useState({ min: '', max: '' })
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState(null)

  const filterKey = [search, category, price.min, price.max, inStock].join('|')
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 })
  const page = pageState.key === filterKey ? pageState.page : 1
  const setPage = value => {
    setPageState({ key: filterKey, page: value })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    const controller = new AbortController()
    setCategoryState({ loading: true })
    listAll('clasificaciones/', controller.signal)
      .then(items => { setCategories(items); setCategoryState({}) })
      .catch(error => { if (!controller.signal.aborted) setCategoryState({ error: error.message }) })
    return () => controller.abort()
  }, [reload])

  useEffect(() => {
    if (!filtersOpen) return
    const onKey = event => event.key === 'Escape' && setFiltersOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtersOpen])

  const params = new URLSearchParams({ activo: 'true', page })
  if (search) params.set('search', search)
  if (category) params.set('clasificacion', category)
  if (price.min) params.set('precio_min', price.min)
  if (price.max) params.set('precio_max', price.max)
  if (inStock) params.set('con_stock', 'true')
  const products = useResource('productos/?' + params, reload)
  const items = products.data?.results ?? []
  useEffect(() => { if (products.data?.results) rememberProducts(products.data.results) }, [products.data])

  const names = new Map(categories.map(item => [item.id, item.nombre]))
  const quantities = new Map(cart.map(item => [item.id, item.quantity]))
  const retry = () => setReload(value => value + 1)
  const priceInvalid = priceDraft.min && priceDraft.max && Number(priceDraft.min) > Number(priceDraft.max)

  const activeFilters = [
    search && { label: '“' + search + '”', clear: clearSearch },
    category && { label: names.get(Number(category)) || 'Categoría', clear: () => setCategory('') },
    (price.min || price.max) && {
      label: (price.min ? money.format(price.min) : 'S/ 0') + ' – ' + (price.max ? money.format(price.max) : 'más'),
      clear: () => { setPrice({ min: '', max: '' }); setPriceDraft({ min: '', max: '' }) },
    },
    inStock && { label: 'Con stock', clear: () => setInStock(false) },
  ].filter(Boolean)
  const clearAll = () => activeFilters.forEach(filter => filter.clear())

  function applyPrice(event) {
    event.preventDefault()
    if (priceInvalid) return
    setPrice(priceDraft)
    setFiltersOpen(false)
  }

  const selectedProduct = items.find(item => item.id === selected) || null

  return <div className="catalog">
    <div className={'filters-backdrop' + (filtersOpen ? ' open' : '')} onClick={() => setFiltersOpen(false)} />
    <aside id="filtros" className={'filters' + (filtersOpen ? ' open' : '')} aria-label="Filtros">
      <div className="filters-header">
        <h2>Filtros</h2>
        <button className="icon-btn show-mobile" aria-label="Cerrar filtros" onClick={() => setFiltersOpen(false)}>
          <Icon name="close" />
        </button>
      </div>

      <fieldset className="filter-group">
        <legend>Categoría</legend>
        {categoryState.error && <p className="field-error">{categoryState.error}{' '}
          <button className="link" onClick={retry}>Reintentar</button></p>}
        {categoryState.loading && <div className="skeleton skeleton-line" />}
        <div className="radio-list">
          {[{ id: '', nombre: 'Todas las categorías' }, ...categories].map(item => <label key={item.id}
            className={'radio-item' + (String(item.id) === category ? ' checked' : '')}>
            <input type="radio" name="categoria" value={item.id} checked={String(item.id) === category}
              onChange={() => { setCategory(String(item.id)); setFiltersOpen(false) }} />
            {item.nombre}
          </label>)}
        </div>
      </fieldset>

      <fieldset className="filter-group">
        <legend>Disponibilidad</legend>
        <label className="check-inline">
          <input type="checkbox" checked={inStock} onChange={event => setInStock(event.target.checked)} />
          Solo productos con stock
        </label>
      </fieldset>

      <form className="filter-group" onSubmit={applyPrice}>
        <fieldset>
          <legend>Precio (S/)</legend>
          <div className="field-row tight">
            <label className="field"><span className="sr-only">Precio mínimo</span>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Mín."
                value={priceDraft.min} onChange={event => setPriceDraft({ ...priceDraft, min: event.target.value })} />
            </label>
            <label className="field"><span className="sr-only">Precio máximo</span>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Máx."
                aria-invalid={Boolean(priceInvalid)}
                value={priceDraft.max} onChange={event => setPriceDraft({ ...priceDraft, max: event.target.value })} />
            </label>
          </div>
          {priceInvalid && <small className="field-error" role="alert">El mínimo no puede superar al máximo.</small>}
          <button className="btn btn-block" disabled={Boolean(priceInvalid)}>Aplicar precio</button>
        </fieldset>
      </form>
    </aside>

    <section className="catalog-results" aria-labelledby="titulo-pagina">
      <div className="results-bar">
        <p className="results-count" aria-live="polite">
          {products.data ? <><strong>{products.data.count}</strong> {products.data.count === 1 ? 'producto' : 'productos'}</>
            : 'Buscando productos…'}
        </p>
        <button className="btn show-mobile" aria-expanded={filtersOpen} aria-controls="filtros"
          onClick={() => setFiltersOpen(true)}>
          <Icon name="filter" size={18} />Filtros{activeFilters.length > 0 && <span className="pill">{activeFilters.length}</span>}
        </button>
      </div>

      {activeFilters.length > 0 && <div className="active-filters" aria-label="Filtros activos">
        {activeFilters.map(filter => <button key={filter.label} className="chip chip-removable" onClick={filter.clear}
          aria-label={'Quitar filtro ' + filter.label}>
          {filter.label}<Icon name="close" size={14} />
        </button>)}
        {activeFilters.length > 1 && <button className="link" onClick={clearAll}>Limpiar todo</button>}
      </div>}

      {products.error ? <ErrorState message={products.error} onRetry={retry} />
        : products.loading && !products.data ? <SkeletonGrid />
          : !items.length ? <EmptyState icon="search" title="No encontramos productos"
            action={activeFilters.length > 0 && <button className="btn" onClick={clearAll}>Limpiar filtros</button>}>
            {activeFilters.length ? 'Prueba con otros términos o quita algunos filtros.' : 'Aún no hay productos disponibles.'}
          </EmptyState>
            : <div className={'product-grid' + (products.loading ? ' is-loading' : '')} aria-busy={products.loading}>
              {items.map(product => <ProductCard key={product.id} product={product}
                category={names.get(product.clasificacion)} quantity={quantities.get(product.id)}
                onOpen={() => setSelected(product.id)}
                onAdd={amount => onAdd(product, amount)}
                onQuantity={value => onQuantity(product.id, value)} />)}
            </div>}

      <Pagination count={products.data?.count} page={page} pageSize={PAGE_SIZE} onChange={setPage} />
    </section>

    <ProductDialog product={selectedProduct} category={selectedProduct && names.get(selectedProduct.clasificacion)}
      quantity={selectedProduct ? quantities.get(selectedProduct.id) : 0}
      onClose={() => setSelected(null)}
      onAdd={amount => onAdd(selectedProduct, amount)} />
  </div>
}
