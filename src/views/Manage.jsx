import { useEffect, useMemo, useRef, useState } from 'react'
import {
  api, deleteImage, IMAGE_MAX_BYTES, IMAGE_TYPES, listAll, registerUser, rememberProducts, uploadImage,
} from '../api'
import { clientName, formatDate, KARDEX_TYPES, money, useDebounced, useResource } from '../lib'
import { EmptyState, ErrorState, Icon, Modal, Pagination, ProductImage, StockBadge, useToast } from '../components/ui'

const TABS = {
  productos: { label: 'Productos', icon: 'box' },
  categorias: { label: 'Categorías', icon: 'tag' },
  clientes: { label: 'Clientes', icon: 'users' },
}

/* ===== Piezas comunes ===== */

function ActiveBadge({ active, on = 'Activo', off = 'Inactivo' }) {
  return <span className={'badge ' + (active ? 'badge-on' : 'badge-off')}>
    <Icon name={active ? 'check' : 'close'} size={14} />{active ? on : off}
  </span>
}

/** Selector de imagen: el valor es la URL guardada, un File nuevo (se sube al guardar) o '' (sin imagen). */
function ImageField({ field, value, error, onChange }) {
  const id = 'f-' + field.name
  const inputRef = useRef(null)
  const [localError, setLocalError] = useState('')
  const preview = useMemo(() => value instanceof File ? URL.createObjectURL(value) : value, [value])
  useEffect(() => () => { if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])
  const message = localError || error

  function pick(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return setLocalError('Usa una imagen JPG, PNG o WEBP.')
    if (file.size > IMAGE_MAX_BYTES) return setLocalError('La imagen no puede pesar más de 5 MB.')
    setLocalError('')
    onChange(file)
  }

  return <div className="field full">
    <span className="field-label" id={id + '-label'}>{field.label}</span>
    <div className="image-field">
      <div className="image-preview" aria-hidden="true"><ProductImage src={preview} iconSize={32} /></div>
      <div className="image-field-actions">
        <input ref={inputRef} id={id} type="file" accept={IMAGE_TYPES.join(',')} className="sr-only" onChange={pick}
          aria-labelledby={id + '-label'} aria-describedby={message ? id + '-error' : id + '-hint'} />
        <button type="button" className="btn btn-sm" onClick={() => inputRef.current.click()}>
          <Icon name="upload" size={16} />{value ? 'Cambiar imagen' : 'Elegir imagen'}
        </button>
        {value && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setLocalError(''); onChange('') }}>
          <Icon name="trash" size={16} />Quitar
        </button>}
        {message ? <small id={id + '-error'} className="field-error" role="alert">{message}</small>
          : <small id={id + '-hint'} className="hint">
            {value instanceof File ? value.name + ' · se subirá al guardar.' : field.hint}
          </small>}
      </div>
    </div>
  </div>
}

function FormField({ field, value, error, onChange }) {
  const id = 'f-' + field.name
  if (field.type === 'image') return <ImageField field={field} value={value} error={error} onChange={onChange} />
  if (field.type === 'checkbox') return <label className="check full" htmlFor={id}>
    <input type="checkbox" id={id} name={field.name} checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />
    <span><strong>{field.label}</strong>{field.hint && <small className="muted block">{field.hint}</small>}</span>
  </label>

  const describedBy = error ? id + '-error' : field.hint ? id + '-hint' : undefined
  const props = {
    id, name: field.name, value: value ?? '', required: field.required, 'aria-invalid': Boolean(error),
    'aria-describedby': describedBy, onChange: event => onChange(event.target.value), ...field.input,
  }
  return <div className={'field' + (field.full ? ' full' : '')}>
    <label htmlFor={id}>{field.label}{field.required && <span className="req" aria-hidden="true"> *</span>}</label>
    {field.type === 'select' ? <select {...props}>
      <option value="">{field.placeholder || 'Selecciona…'}</option>
      {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
      : field.type === 'textarea' ? <textarea rows={3} {...props} />
        : <input type={field.type || 'text'} {...props} />}
    {field.hint && !error && <small id={id + '-hint'} className="hint">{field.hint}</small>}
    {error && <small id={id + '-error'} className="field-error">{error}</small>}
  </div>
}

/** Formulario en un diálogo: muestra los errores de la API junto a cada campo. */
function FormModal({ title, fields, initial, submitLabel, onSubmit, onClose }) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setErrors({})
    try {
      await onSubmit(values)
    } catch (failure) {
      const names = fields.map(field => field.name)
      const entries = Object.entries(failure.fields || {}).map(([key, value]) => [key, [value].flat(Infinity).join(' ')])
      const known = Object.fromEntries(entries.filter(([key]) => names.includes(key)))
      const other = entries.filter(([key]) => !names.includes(key)).map(([, value]) => value).join(' ')
      setErrors(known)
      setError(other || (Object.keys(known).length ? '' : failure.message))
      setBusy(false)
    }
  }

  return <Modal open onClose={() => !busy && onClose()} title={title} className="modal-lg">
    <form className="form-grid" onSubmit={submit}>
      {error && <div className="alert alert-error full" role="alert"><Icon name="alert" size={18} />{error}</div>}
      {fields.map(field => <FormField key={field.name} field={field} value={values[field.name]} error={errors[field.name]}
        onChange={value => setValues(current => ({ ...current, [field.name]: value }))} />)}
      <div className="modal-actions full">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Guardando…</> : submitLabel}
        </button>
      </div>
    </form>
  </Modal>
}

function TableSkeleton() {
  return <div className="list-skeleton">{[1, 2, 3, 4].map(key => <div key={key} className="skeleton skeleton-row" />)}</div>
}

function SearchBox({ value, onChange, label, placeholder }) {
  return <label className="toolbar-search">
    <span className="sr-only">{label}</span>
    <Icon name="search" size={18} className="search-icon" />
    <input type="search" value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)} />
  </label>
}

/** Mantiene la página actual mientras los filtros no cambien. */
function usePage(filterKey) {
  const [state, setState] = useState({ key: filterKey, page: 1 })
  const page = state.key === filterKey ? state.page : 1
  return [page, value => setState({ key: filterKey, page: value })]
}

/* ===== Productos ===== */

function productFields(categories, isNew) {
  return [
    { name: 'descripcion', label: 'Descripción', required: true, full: true, input: { maxLength: 255 } },
    { name: 'sku', label: 'SKU', required: true, input: { maxLength: 100, autoCapitalize: 'characters' } },
    {
      name: 'precio', label: 'Precio (S/)', type: 'number', required: true,
      input: { min: '0.01', step: '0.01', inputMode: 'decimal' },
    },
    {
      name: 'clasificacion', label: 'Categoría', type: 'select', required: true, full: true,
      placeholder: 'Selecciona una categoría', options: categories.map(item => ({ value: item.id, label: item.nombre })),
    },
    { name: 'sku_padre', label: 'SKU padre', input: { maxLength: 100 } },
    { name: 'descripcion_sku_padre', label: 'Línea (descripción del SKU padre)', input: { maxLength: 255 } },
    isNew && {
      name: 'stock_inicial', label: 'Stock inicial', type: 'number',
      hint: 'Unidades con las que empieza. Después se ajusta con el botón Stock.', input: { min: '0', step: '1', inputMode: 'numeric' },
    },
    { name: 'imagen_url', label: 'Imagen', type: 'image', hint: 'JPG, PNG o WEBP de hasta 5 MB. Se muestra en el catálogo.' },
    { name: 'activo', label: 'Disponible en el catálogo', type: 'checkbox', hint: 'Los productos inactivos no se muestran a los clientes ni se pueden pedir.' },
  ].filter(Boolean)
}

const EMPTY_PRODUCT = { descripcion: '', sku: '', precio: '', clasificacion: '', sku_padre: '', descripcion_sku_padre: '', imagen_url: '', activo: true, stock_inicial: '0' }

/* ===== Stock (solo administrador) ===== */

const MOVEMENT_FIELDS = [
  {
    name: 'tipo', label: 'Movimiento', type: 'select', required: true, placeholder: 'Selecciona…',
    options: [{ value: 'entrada', label: 'Entrada (compra, reposición)' }, { value: 'salida', label: 'Salida (merma, ajuste)' }],
  },
  { name: 'cantidad', label: 'Cantidad', type: 'number', required: true, input: { min: '1', step: '1', inputMode: 'numeric' } },
  {
    name: 'precio', label: 'Costo unitario (S/)', type: 'number', hint: 'Opcional; si lo dejas vacío se usa el precio de venta.',
    input: { min: '0', step: '0.01', inputMode: 'decimal' },
  },
  { name: 'referencia', label: 'Referencia', hint: 'P. ej. OC-15 o motivo del ajuste.', input: { maxLength: 100 } },
]
const EMPTY_MOVEMENT = { tipo: 'entrada', cantidad: '', precio: '', referencia: '' }

/** Registra entradas y salidas manuales y muestra el kardex del producto. */
function StockModal({ product, onClose, onChanged }) {
  const notify = useToast()
  const [stock, setStock] = useState(product.stock)
  const [values, setValues] = useState(EMPTY_MOVEMENT)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const kardex = useResource('productos/' + product.id + '/kardex/?page=' + page, reload)
  const rows = kardex.data?.results ?? []

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setErrors({})
    try {
      const body = { tipo: values.tipo, cantidad: Number(values.cantidad), referencia: values.referencia.trim() }
      if (values.precio !== '') body.precio = values.precio
      const movement = await api('productos/' + product.id + '/stock/', { body })
      setStock(movement.saldo)
      setValues(current => ({ ...EMPTY_MOVEMENT, tipo: current.tipo }))
      notify((body.tipo === 'entrada' ? 'Entrada' : 'Salida') + ' registrada. Stock actual: ' + movement.saldo + '.')
      setPage(1)
      setReload(value => value + 1)
      onChanged({ ...product, stock: movement.saldo })
    } catch (failure) {
      const fields = Object.fromEntries(Object.entries(failure.fields || {}).map(([key, value]) => [key, [value].flat().join(' ')]))
      const known = Object.fromEntries(Object.entries(fields).filter(([key]) => key in EMPTY_MOVEMENT))
      setErrors(known)
      setError(Object.keys(known).length ? '' : failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <Modal open onClose={() => !busy && onClose()} title={'Stock de ' + product.descripcion} className="modal-lg">
    <div className="stock-now">
      <span className="muted">SKU {product.sku}</span>
      <span>Disponible: <strong>{stock}</strong> <StockBadge stock={stock} /></span>
    </div>
    <form className="form-grid" onSubmit={submit}>
      {error && <div className="alert alert-error full" role="alert"><Icon name="alert" size={18} />{error}</div>}
      {MOVEMENT_FIELDS.map(field => <FormField key={field.name} field={field} value={values[field.name]} error={errors[field.name]}
        onChange={value => setValues(current => ({ ...current, [field.name]: value }))} />)}
      <div className="modal-actions full">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cerrar</button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Registrando…</> : 'Registrar movimiento'}
        </button>
      </div>
    </form>

    <h3 className="section-title">Kardex</h3>
    {kardex.error ? <ErrorState message={kardex.error} onRetry={() => setReload(value => value + 1)} />
      : !kardex.data ? <TableSkeleton />
        : !rows.length ? <p className="muted">Aún no hay movimientos.</p>
          : <div className={'table-wrap' + (kardex.loading ? ' is-loading' : '')}>
            <table className="table">
              <caption className="sr-only">Movimientos de stock</caption>
              <thead><tr><th scope="col">Fecha</th><th scope="col">Movimiento</th><th scope="col" className="num">Cant.</th>
                <th scope="col" className="num">Precio</th><th scope="col" className="num">Saldo</th></tr></thead>
              <tbody>
                {rows.map(row => {
                  const type = KARDEX_TYPES[row.tipo_movimiento] || { label: row.tipo_movimiento, sign: '' }
                  return <tr key={row.id}>
                    <td data-label="Fecha">{formatDate(row.fecha_movimiento)}</td>
                    <td data-label="Movimiento"><strong>{type.label}</strong>
                      {row.referencia && <small className="muted block">{row.referencia}</small>}</td>
                    <td data-label="Cantidad" className={'num ' + (type.sign === '+' ? 'text-success' : 'text-danger')}>
                      {type.sign}{row.cantidad}</td>
                    <td data-label="Precio" className="num">{money.format(row.precio_movimiento)}</td>
                    <td data-label="Saldo" className="num"><strong>{row.saldo}</strong></td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>}
    <Pagination count={kardex.data?.count} page={page} onChange={setPage} />
  </Modal>
}

function ProductsTab({ categories, onNeedCategories }) {
  const notify = useToast()
  const [draft, setDraft] = useState('')
  const search = useDebounced(draft.trim())
  const [estado, setEstado] = useState('')
  const [category, setCategory] = useState('')
  const [conStock, setConStock] = useState('')
  const [page, setPage] = usePage([search, estado, category, conStock].join('|'))
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState(null)
  const [stocking, setStocking] = useState(null)
  const [toggling, setToggling] = useState(null)

  const params = new URLSearchParams({ page })
  if (search) params.set('search', search)
  if (estado) params.set('activo', estado)
  if (category) params.set('clasificacion', category)
  if (conStock) params.set('con_stock', conStock)
  const products = useResource('productos/?' + params, reload)
  const items = products.data?.results ?? []
  const names = new Map(categories.map(item => [item.id, item.nombre]))

  async function save(values) {
    // Solo se envían los campos del formulario; el stock de un producto existente se cambia con movimientos.
    const names = productFields(categories, !editing.id).map(field => field.name)
    const body = { ...Object.fromEntries(names.map(name => [name, values[name]])), clasificacion: Number(values.clasificacion) }
    if (!editing.id) body.stock_inicial = Number(values.stock_inicial || 0)

    // La imagen se sube primero al microservicio; Django solo guarda la URL que este devuelve.
    let uploaded = null
    if (values.imagen_url instanceof File) {
      try {
        uploaded = (await uploadImage(values.imagen_url)).url
      } catch (failure) {
        throw Object.assign(new Error(failure.message), { fields: { imagen_url: 'No se pudo subir la imagen: ' + failure.message } })
      }
      body.imagen_url = uploaded
    } else {
      body.imagen_url = values.imagen_url || ''
    }

    let saved
    try {
      saved = editing.id
        ? await api('productos/' + editing.id + '/', { method: 'PATCH', body })
        : await api('productos/', { body })
    } catch (failure) {
      if (uploaded) deleteImage(uploaded) // no dejar la imagen recién subida sin producto
      throw failure
    }
    if (editing.imagen_url && editing.imagen_url !== saved.imagen_url) deleteImage(editing.imagen_url)
    rememberProducts([saved])
    notify(editing.id ? 'Producto actualizado.' : 'Producto creado.')
    setEditing(null)
    setReload(value => value + 1)
  }

  async function toggle(product) {
    setToggling(product.id)
    try {
      const path = 'productos/' + product.id + '/'
      if (product.activo) await api(path, { method: 'DELETE' })
      const saved = product.activo
        ? { ...product, activo: false }
        : await api(path, { method: 'PATCH', body: { activo: true } })
      if (estado && items.length === 1) setPage(1)
      rememberProducts([saved])
      notify(saved.descripcion + (saved.activo ? ' vuelve a estar disponible.' : ' ya no se muestra en el catálogo.'),
        { tone: 'info' })
      setReload(value => value + 1)
    } catch (failure) {
      notify(failure.message, { tone: 'error' })
    } finally {
      setToggling(null)
    }
  }

  function openNew() {
    if (!categories.length) {
      notify('Primero crea una categoría para clasificar el producto.', { tone: 'info', action: { label: 'Ir a categorías', onClick: onNeedCategories } })
      return
    }
    setEditing(EMPTY_PRODUCT)
  }

  return <section className="card" aria-labelledby="productos-title">
    <div className="card-header wrap">
      <div>
        <h2 id="productos-title">Productos</h2>
        <small className="muted">{products.data ? products.data.count + ' en total' : 'Cargando…'}</small>
      </div>
      <button className="btn btn-primary" onClick={openNew}><Icon name="plus" size={18} />Nuevo producto</button>
    </div>
    <div className="toolbar">
      <SearchBox value={draft} onChange={setDraft} label="Buscar productos" placeholder="Buscar por descripción o SKU…" />
      <select aria-label="Filtrar por categoría" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Todas las categorías</option>
        {categories.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
      <select aria-label="Filtrar por estado" value={estado} onChange={event => setEstado(event.target.value)}>
        <option value="">Todos los estados</option>
        <option value="true">Activos</option>
        <option value="false">Inactivos</option>
      </select>
      <select aria-label="Filtrar por stock" value={conStock} onChange={event => setConStock(event.target.value)}>
        <option value="">Todo el stock</option>
        <option value="true">Con stock</option>
        <option value="false">Agotados</option>
      </select>
    </div>

    {products.error ? <ErrorState message={products.error} onRetry={() => setReload(value => value + 1)} />
      : products.loading && !products.data ? <TableSkeleton />
        : !items.length ? <EmptyState icon="box" title={search || estado || category || conStock ? 'Sin resultados' : 'Aún no hay productos'}>
          {search || estado || category || conStock ? 'Prueba con otros filtros.' : 'Crea el primer producto para mostrarlo en el catálogo.'}
        </EmptyState>
          : <div className={'table-wrap' + (products.loading ? ' is-loading' : '')} aria-busy={products.loading}>
            <table className="table">
              <caption className="sr-only">Productos registrados</caption>
              <thead><tr><th scope="col">Producto</th><th scope="col">Categoría</th><th scope="col" className="num">Precio</th>
                <th scope="col">Stock</th><th scope="col">Estado</th><th scope="col" className="actions-col"><span className="sr-only">Acciones</span></th></tr></thead>
              <tbody>
                {items.map(product => <tr key={product.id} className={product.activo ? '' : 'row-muted'}>
                  <td data-label="Producto"><div className="product-cell">
                    <span className="table-thumb" aria-hidden="true"><ProductImage src={product.imagen_url} iconSize={20} /></span>
                    <div><strong>{product.descripcion}</strong>
                      <small className="muted block">SKU {product.sku}{product.sku_padre && ' · Padre ' + product.sku_padre}</small></div>
                  </div></td>
                  <td data-label="Categoría">{names.get(product.clasificacion) || '#' + product.clasificacion}</td>
                  <td data-label="Precio" className="num">{money.format(product.precio)}</td>
                  <td data-label="Stock"><StockBadge stock={product.stock} /></td>
                  <td data-label="Estado"><ActiveBadge active={product.activo} /></td>
                  <td data-label="Acciones" className="actions-col">
                    <div className="row-actions">
                      <button className="btn btn-sm" onClick={() => setEditing(product)}
                        aria-label={'Editar ' + product.descripcion}><Icon name="edit" size={16} />Editar</button>
                      <button className="btn btn-sm" onClick={() => setStocking(product)}
                        aria-label={'Stock de ' + product.descripcion}><Icon name="box" size={16} />Stock</button>
                      <button className="btn btn-sm btn-ghost" disabled={toggling !== null || products.loading} onClick={() => toggle(product)}
                        aria-label={(product.activo ? 'Desactivar ' : 'Activar ') + product.descripcion}>
                        {product.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>}
    <Pagination count={products.data?.count} page={page} onChange={setPage} />

    {editing && <FormModal key={editing.id || 'nuevo'} title={editing.id ? 'Editar producto' : 'Nuevo producto'}
      fields={productFields(categories, !editing.id)} submitLabel={editing.id ? 'Guardar cambios' : 'Crear producto'}
      initial={{ ...EMPTY_PRODUCT, ...editing, clasificacion: editing.clasificacion ? String(editing.clasificacion) : '' }}
      onSubmit={save} onClose={() => setEditing(null)} />}
    {stocking && <StockModal key={stocking.id} product={stocking} onClose={() => setStocking(null)}
      onChanged={saved => { rememberProducts([saved]); setReload(value => value + 1) }} />}
  </section>
}

/* ===== Categorías ===== */

const CATEGORY_FIELDS = [
  { name: 'nombre', label: 'Nombre', required: true, input: { maxLength: 150 } },
  { name: 'codigo', label: 'Código', required: true, hint: 'Identificador único, p. ej. ELEC.', input: { maxLength: 60 } },
  { name: 'descripcion', label: 'Descripción', type: 'textarea', full: true },
]

function CategoriesTab({ categories, state, onChanged, onRetry }) {
  const notify = useToast()
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')
  const [deleting, setDeleting] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [busy, setBusy] = useState(false)
  const term = draft.trim().toLowerCase()
  const visible = term
    ? categories.filter(item => (item.nombre + ' ' + item.codigo).toLowerCase().includes(term))
    : categories

  async function save(values) {
    if (editing.id) await api('clasificaciones/' + editing.id + '/', { method: 'PATCH', body: values })
    else await api('clasificaciones/', { body: values })
    notify(editing.id ? 'Categoría actualizada.' : 'Categoría creada.')
    setEditing(null)
    onChanged()
  }

  async function remove() {
    setBusy(true)
    setDeleteError('')
    try {
      await api('clasificaciones/' + deleting.id + '/', { method: 'DELETE' })
      setDeleting(null)
      notify('Categoría eliminada.')
      onChanged()
    } catch (failure) {
      setDeleteError(failure.status === 409 ? 'Esta categoría tiene productos asociados.' : failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="card" aria-labelledby="categorias-title">
    <div className="card-header wrap">
      <div>
        <h2 id="categorias-title">Categorías</h2>
        <small className="muted">{state.loading ? 'Cargando…' : categories.length + ' en total'}</small>
      </div>
      <button className="btn btn-primary" onClick={() => setEditing({ nombre: '', codigo: '', descripcion: '' })}>
        <Icon name="plus" size={18} />Nueva categoría
      </button>
    </div>
    <div className="toolbar">
      <SearchBox value={draft} onChange={setDraft} label="Buscar categorías" placeholder="Buscar por nombre o código…" />
    </div>

    {state.error ? <ErrorState message={state.error} onRetry={onRetry} />
      : state.loading ? <TableSkeleton />
        : !visible.length ? <EmptyState icon="tag" title={term ? 'Sin resultados' : 'Aún no hay categorías'}>
          {term ? 'Prueba con otro término.' : 'Las categorías agrupan los productos del catálogo.'}
        </EmptyState>
          : <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Categorías registradas</caption>
              <thead><tr><th scope="col">Categoría</th><th scope="col">Descripción</th><th scope="col">Creada</th>
                <th scope="col" className="actions-col"><span className="sr-only">Acciones</span></th></tr></thead>
              <tbody>
                {visible.map(item => <tr key={item.id}>
                  <td data-label="Categoría"><strong>{item.nombre}</strong><small className="muted block mono">{item.codigo}</small></td>
                  <td data-label="Descripción" className="text-cell">{item.descripcion || <span className="muted">—</span>}</td>
                  <td data-label="Creada">{formatDate(item.fecha_creacion)}</td>
                  <td data-label="Acciones" className="actions-col">
                    <div className="row-actions">
                      <button className="btn btn-sm" onClick={() => setEditing(item)} aria-label={'Editar ' + item.nombre}>
                        <Icon name="edit" size={16} />Editar
                      </button>
                      <button className="btn btn-sm btn-danger-ghost" aria-label={'Eliminar ' + item.nombre}
                        onClick={() => { setDeleteError(''); setDeleting(item) }}>
                        <Icon name="trash" size={16} />Eliminar
                      </button>
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>}

    {editing && <FormModal key={editing.id || 'nueva'} title={editing.id ? 'Editar categoría' : 'Nueva categoría'}
      fields={CATEGORY_FIELDS} submitLabel={editing.id ? 'Guardar cambios' : 'Crear categoría'}
      initial={{ nombre: editing.nombre, codigo: editing.codigo, descripcion: editing.descripcion }}
      onSubmit={save} onClose={() => setEditing(null)} />}
    {deleting && <Modal open onClose={() => !busy && setDeleting(null)} title="¿Eliminar esta categoría?">
      <p>Se eliminará la categoría <strong>{deleting.nombre}</strong> de forma permanente.</p>
      {deleteError && <div className="alert alert-error" role="alert">{deleteError}</div>}
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={() => setDeleting(null)}>Cancelar</button>
        <button className="btn btn-danger" disabled={busy} onClick={remove}>{busy ? 'Eliminando…' : 'Eliminar'}</button>
      </div>
    </Modal>}
  </section>
}

/* ===== Clientes ===== */

const NEW_CLIENT_FIELDS = [
  { name: 'username', label: 'Usuario', required: true, input: { maxLength: 150, autoCapitalize: 'none', autoComplete: 'off', spellCheck: false } },
  {
    name: 'password', label: 'Contraseña inicial', type: 'password', required: true,
    hint: 'Mínimo 8 caracteres. Compártela con el cliente.', input: { minLength: 8, autoComplete: 'new-password' },
  },
  { name: 'first_name', label: 'Nombres', input: { maxLength: 150 } },
  { name: 'last_name', label: 'Apellidos', input: { maxLength: 150 } },
  { name: 'email', label: 'Correo electrónico', type: 'email' },
  { name: 'documento_identidad', label: 'Documento de identidad', hint: 'DNI, CE o RUC.', input: { maxLength: 40 } },
]

const EDIT_CLIENT_FIELDS = [
  { name: 'first_name', label: 'Nombres', input: { maxLength: 150, autoComplete: 'off' } },
  { name: 'last_name', label: 'Apellidos', input: { maxLength: 150, autoComplete: 'off' } },
  { name: 'email', label: 'Correo electrónico', type: 'email', input: { maxLength: 254, autoComplete: 'off' } },
  { name: 'documento_identidad', label: 'Documento de identidad', hint: 'DNI, CE o RUC.', input: { maxLength: 40 } },
  { name: 'estado', label: 'Cliente activo', type: 'checkbox', hint: 'Un cliente inactivo no puede registrar pedidos nuevos.' },
]

function ClientsTab() {
  const notify = useToast()
  const [draft, setDraft] = useState('')
  const search = useDebounced(draft.trim())
  const [estado, setEstado] = useState('')
  const [toggling, setToggling] = useState(false)
  const [page, setPage] = usePage(search + '|' + estado)
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState(null)

  const params = new URLSearchParams({ page })
  if (search) params.set('search', search)
  if (estado) params.set('estado', estado)
  const clients = useResource('clientes/?' + params, reload)
  const items = clients.data?.results ?? []
  const refresh = () => setReload(value => value + 1)

  async function create({ documento_identidad: documento, ...user }) {
    const created = await registerUser(user)
    setEditing(null)
    refresh()
    if (!documento.trim()) {
      notify('Cliente ' + created.username + ' creado.')
      return
    }
    try {
      const found = await api('clientes/?usuario=' + created.id)
      const profile = (found.results ?? found)[0]
      await api('clientes/' + profile.id + '/', { method: 'PATCH', body: { documento_identidad: documento.trim() } })
      notify('Cliente ' + created.username + ' creado.')
      refresh()
    } catch {
      notify('Cliente creado, pero no se pudo guardar el documento. Edítalo desde la lista.', { tone: 'error' })
    }
  }

  async function update(values) {
    const saved = await api('clientes/' + editing.id + '/', { method: 'PATCH', body: values })
    notify(clientName(saved) + ' actualizado.')
    setEditing(null)
    if (estado && saved.estado !== editing.estado && items.length === 1) setPage(1)
    refresh()
  }

  async function toggle(client) {
    setToggling(true)
    try {
      const path = 'clientes/' + client.id + '/'
      if (client.estado) await api(path, { method: 'DELETE' })
      else await api(path, { method: 'PATCH', body: { estado: true } })
      notify(client.estado ? 'Cliente desactivado.' : 'Cliente activado.')
      if (estado && items.length === 1) setPage(1)
      refresh()
    } catch (failure) {
      notify(failure.message, { tone: 'error' })
    } finally {
      setToggling(false)
    }
  }

  return <section className="card" aria-labelledby="clientes-title">
    <div className="card-header wrap">
      <div>
        <h2 id="clientes-title">Clientes</h2>
        <small className="muted">{clients.data ? clients.data.count + ' en total' : 'Cargando…'}</small>
      </div>
      <button className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" size={18} />Nuevo cliente</button>
    </div>
    <div className="toolbar">
      <SearchBox value={draft} onChange={setDraft} label="Buscar clientes" placeholder="Buscar por nombre, usuario, correo o documento…" />
      <select aria-label="Filtrar por estado" value={estado} onChange={event => setEstado(event.target.value)}>
        <option value="">Todos los estados</option>
        <option value="true">Activos</option>
        <option value="false">Inactivos</option>
      </select>
    </div>

    {clients.error ? <ErrorState message={clients.error} onRetry={refresh} />
      : clients.loading && !clients.data ? <TableSkeleton />
        : !items.length ? <EmptyState icon="users" title={search || estado ? 'Sin resultados' : 'Aún no hay clientes'}>
          {search || estado ? 'Prueba con otros filtros.' : 'Los clientes aparecen al registrarse o cuando los creas aquí.'}
        </EmptyState>
          : <div className={'table-wrap' + (clients.loading ? ' is-loading' : '')} aria-busy={clients.loading}>
            <table className="table">
              <caption className="sr-only">Clientes registrados</caption>
              <thead><tr><th scope="col">Cliente</th><th scope="col">Documento</th><th scope="col">Alta</th>
                <th scope="col">Estado</th><th scope="col" className="actions-col"><span className="sr-only">Acciones</span></th></tr></thead>
              <tbody>
                {items.map(client => <tr key={client.id} className={client.estado ? '' : 'row-muted'}>
                  <td data-label="Cliente"><strong>{clientName(client)}</strong>
                    <small className="muted block">@{client.username}{client.email && ' · ' + client.email}</small></td>
                  <td data-label="Documento">{client.documento_identidad || <span className="muted">Sin registrar</span>}</td>
                  <td data-label="Alta">{formatDate(client.fecha_creacion)}</td>
                  <td data-label="Estado"><ActiveBadge active={client.estado} /></td>
                  <td data-label="Acciones" className="actions-col">
                    <div className="row-actions">
                      <a className="btn btn-sm btn-ghost" href={'#/pedidos?cliente=' + client.id}>Pedidos</a>
                      <button className="btn btn-sm" onClick={() => setEditing(client)} aria-label={'Editar a ' + clientName(client)}>
                        <Icon name="edit" size={16} />Editar
                      </button>
                      <button className="btn btn-sm btn-ghost" disabled={toggling || clients.loading}
                        aria-label={(client.estado ? 'Desactivar a ' : 'Activar a ') + clientName(client)}
                        onClick={() => toggle(client)}>{client.estado ? 'Desactivar' : 'Activar'}</button>
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>}
    <Pagination count={clients.data?.count} page={page} onChange={setPage} />

    {editing && (editing.id
      ? <FormModal key={editing.id} title={'Editar a ' + clientName(editing)} fields={EDIT_CLIENT_FIELDS} submitLabel="Guardar cambios"
        initial={{
          first_name: editing.first_name, last_name: editing.last_name, email: editing.email,
          documento_identidad: editing.documento_identidad, estado: editing.estado,
        }}
        onSubmit={update} onClose={() => setEditing(null)} />
      : <FormModal key="nuevo" title="Nuevo cliente" fields={NEW_CLIENT_FIELDS} submitLabel="Crear cliente"
        initial={{ username: '', password: '', first_name: '', last_name: '', email: '', documento_identidad: '' }}
        onSubmit={create} onClose={() => setEditing(null)} />)}
  </section>
}

/* ===== Vista ===== */

export default function Manage({ tab, onTab }) {
  const current = TABS[tab] ? tab : 'productos'
  const [categories, setCategories] = useState([])
  const [categoryState, setCategoryState] = useState({ loading: true })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setCategoryState(previous => ({ loading: !previous.loaded, loaded: previous.loaded }))
    listAll('clasificaciones/', controller.signal)
      .then(items => { setCategories(items); setCategoryState({ loaded: true }) })
      .catch(error => { if (!controller.signal.aborted) setCategoryState({ error: error.message }) })
    return () => controller.abort()
  }, [reload])
  const reloadCategories = () => setReload(value => value + 1)

  return <div className="admin">
    <div className="segmented" role="tablist" aria-label="Qué administrar">
      {Object.entries(TABS).map(([key, item]) => <button key={key} role="tab" aria-selected={current === key}
        className={current === key ? 'active' : ''} onClick={() => onTab(key)}>
        <Icon name={item.icon} size={16} />{item.label}
      </button>)}
    </div>
    {current === 'productos' && <ProductsTab categories={categories} onNeedCategories={() => onTab('categorias')} />}
    {current === 'categorias' && <CategoriesTab categories={categories} state={categoryState}
      onChanged={reloadCategories} onRetry={reloadCategories} />}
    {current === 'clientes' && <ClientsTab />}
  </div>
}
