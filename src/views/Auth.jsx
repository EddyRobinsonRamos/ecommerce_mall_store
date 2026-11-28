import { useState } from 'react'
import { authenticate } from '../api'
import { Icon } from '../components/ui'

function Field({ label, name, error, hint, children, ...props }) {
  const describedBy = [error && name + '-error', hint && name + '-hint'].filter(Boolean).join(' ') || undefined
  return <div className="field">
    <label htmlFor={name}>{label}{props.required && <span className="req" aria-hidden="true"> *</span>}</label>
    {children ?? <input id={name} name={name} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />}
    {hint && !error && <small id={name + '-hint'} className="hint">{hint}</small>}
    {error && <small id={name + '-error'} className="field-error">{error}</small>}
  </div>
}

export default function Auth({ onLogin, notice }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [showPassword, setShowPassword] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const { confirm, ...credentials } = data
    if (register && confirm !== credentials.password) {
      setFields({ confirm: 'Las contraseñas no coinciden.' })
      setError('')
      return
    }
    setBusy(true)
    setError('')
    setFields({})
    try {
      onLogin(await authenticate(credentials, register))
    } catch (failure) {
      const fieldErrors = Object.fromEntries(Object.entries(failure.fields || {})
        .filter(([key]) => ['username', 'password', 'email', 'first_name', 'last_name'].includes(key))
        .map(([key, value]) => [key, [value].flat().join(' ')]))
      setFields(fieldErrors)
      setError(Object.keys(fieldErrors).length ? '' : failure.status === 401
        ? 'Usuario o contraseña incorrectos.' : failure.message)
      setBusy(false)
    }
  }

  function toggleMode() {
    setRegister(!register)
    setError('')
    setFields({})
  }

  const passwordToggle = <button type="button" className="icon-btn input-addon"
    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
    aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
    <Icon name={showPassword ? 'eyeOff' : 'eye'} size={18} />
  </button>

  return <div className="auth-layout">
    <section className="auth-hero" aria-hidden="true">
      <div className="brand brand-light"><span className="brand-mark"><Icon name="bag" /></span>Mall Store</div>
      <h2>Todo lo que necesitas, en un solo lugar.</h2>
      <ul>
        <li><Icon name="search" />Busca por nombre o SKU y filtra por categoría y precio.</li>
        <li><Icon name="cart" />Tu carrito se guarda mientras compras.</li>
        <li><Icon name="orders" />Sigue el estado de cada pedido en tiempo real.</li>
      </ul>
    </section>

    <main id="contenido" className="auth-panel">
      <form className="auth-card" onSubmit={submit} noValidate={false}>
        <div className="brand auth-brand-mobile"><span className="brand-mark"><Icon name="bag" /></span>Mall Store</div>
        <h1>{register ? 'Crea tu cuenta' : 'Bienvenido de nuevo'}</h1>
        <p className="muted">{register
          ? 'Regístrate en menos de un minuto para empezar a comprar.'
          : 'Ingresa para ver el catálogo y tus pedidos.'}</p>

        {notice && <div className="alert alert-info" role="status"><Icon name="info" size={18} />{notice}</div>}
        {error && <div className="alert alert-error" role="alert"><Icon name="alert" size={18} />{error}</div>}

        <Field label="Usuario" name="username" required autoComplete="username" autoCapitalize="none"
          spellCheck="false" maxLength={150} error={fields.username} autoFocus />

        {register && <>
          <div className="field-row">
            <Field label="Nombres" name="first_name" autoComplete="given-name" maxLength={150} error={fields.first_name} />
            <Field label="Apellidos" name="last_name" autoComplete="family-name" maxLength={150} error={fields.last_name} />
          </div>
          <Field label="Correo electrónico" name="email" type="email" autoComplete="email" error={fields.email} />
        </>}

        <Field label="Contraseña" name="password" required error={fields.password}
          hint={register ? 'Mínimo 8 caracteres; evita contraseñas comunes o solo numéricas.' : undefined}>
          <div className="input-group">
            <input id="password" name="password" required key={String(register)}
              type={showPassword ? 'text' : 'password'} minLength={register ? 8 : undefined}
              autoComplete={register ? 'new-password' : 'current-password'}
              aria-invalid={Boolean(fields.password)}
              aria-describedby={fields.password ? 'password-error' : register ? 'password-hint' : undefined} />
            {passwordToggle}
          </div>
        </Field>

        {register && <Field label="Confirmar contraseña" name="confirm" required error={fields.confirm}>
          <input id="confirm" name="confirm" required type={showPassword ? 'text' : 'password'}
            autoComplete="new-password" aria-invalid={Boolean(fields.confirm)}
            aria-describedby={fields.confirm ? 'confirm-error' : undefined} />
        </Field>}

        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Procesando…</>
            : register ? 'Crear cuenta' : 'Ingresar'}
        </button>

        <p className="auth-switch">
          {register ? '¿Ya tienes una cuenta?' : '¿Aún no tienes cuenta?'}{' '}
          <button type="button" className="link" disabled={busy} onClick={toggleMode}>
            {register ? 'Inicia sesión' : 'Regístrate gratis'}
          </button>
        </p>
      </form>
    </main>
  </div>
}
