import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { ApiError, mensajeDeError, request } from '../api'
import { useAuth } from '../auth-context'
import { useToast } from '../toast-context'
import type { InvitacionInfo, LoginResponse } from '../types'

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'invalida' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'ok'; info: InvitacionInfo }

/** Pantalla del enlace de invitación: el dueño elige su contraseña y queda con la sesión iniciada. */
export default function Invitacion() {
  const { token = '' } = useParams()
  const { session, iniciarSesion } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [password, setPassword] = useState('')
  const [repetida, setRepetida] = useState('')
  const [verPassword, setVerPassword] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const base = `/api/auth/invitacion/${encodeURIComponent(token)}`

  useEffect(() => {
    let cancelado = false
    request<InvitacionInfo>(base)
      .then((info) => !cancelado && setEstado({ tipo: 'ok', info }))
      .catch((e: unknown) => {
        if (cancelado) return
        // 404: el enlace no existe, venció o ya se usó. Cualquier otra cosa es un problema de conexión.
        setEstado(e instanceof ApiError && e.status === 404 ? { tipo: 'invalida' } : { tipo: 'error', mensaje: mensajeDeError(e) })
      })
    return () => {
      cancelado = true
    }
  }, [base, intento])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (password !== repetida) {
      setError('Las dos contraseñas no coinciden.')
      return
    }
    setEnviando(true)
    try {
      const r = await request<LoginResponse>(`${base}/aceptar`, { method: 'POST', body: { password } })
      iniciarSesion({ token: r.token, rol: r.rol, email: r.email, slug: r.slug, nombreNegocio: r.nombreNegocio })
      toast.exito('¡Listo! Ya elegiste tu contraseña y estás dentro de tu panel.')
      navigate('/admin', { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setEstado({ tipo: 'invalida' })
      else setError(mensajeDeError(err))
      setEnviando(false)
    }
  }

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-badge">Reserva App</div>
        <h1>{estado.tipo === 'ok' ? 'Elegí tu contraseña' : 'Invitación'}</h1>
        {estado.tipo === 'ok' && <p>Es el último paso para entrar a tu panel</p>}
      </header>

      <main className="main-content">
        {estado.tipo === 'cargando' && <p className="texto-suave" aria-busy="true">Revisando tu invitación…</p>}

        {estado.tipo === 'invalida' && (
          <section className="estado-pagina">
            <h2>Este enlace ya no sirve</h2>
            <p className="texto-suave">
              Puede haber vencido o ya se usó. Si todavía no elegiste tu contraseña, pedile a quien te dio de alta que te mande uno nuevo.
            </p>
            <Link to="/acceso" className="btn-primary btn-auto" style={{ textDecoration: 'none' }}>Ya tengo contraseña: entrar</Link>
          </section>
        )}

        {estado.tipo === 'error' && (
          <section className="estado-pagina">
            <h2>No se pudo revisar la invitación</h2>
            <p className="texto-suave">{estado.mensaje}</p>
            <button className="btn-primary btn-auto" onClick={() => { setEstado({ tipo: 'cargando' }); setIntento((n) => n + 1) }}>Reintentar</button>
          </section>
        )}

        {estado.tipo === 'ok' && (
          <section className="login-container" aria-labelledby="inv-titulo">
            <h2 id="inv-titulo">{estado.info.nombreNegocio ? `Bienvenido a ${estado.info.nombreNegocio}` : 'Bienvenido'}</h2>
            <p className="texto-suave">
              Tu email de acceso es <strong>{estado.info.email}</strong>. Elegí una contraseña de al menos 8 caracteres: solo vos la vas a conocer.
            </p>
            {session && (
              <p className="aviso-sesion" role="status">
                En este navegador hay una sesión abierta ({session.email}). Al continuar se cierra y entrás con la de esta barbería.
              </p>
            )}
            <form onSubmit={enviar} className="login-form">
              <div className="form-group">
                <label htmlFor="inv-pass">Contraseña nueva</label>
                <div className="campo-password">
                  <input id="inv-pass" type={verPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button
                    type="button" className="btn-icon" onClick={() => setVerPassword((v) => !v)}
                    aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={verPassword}
                  >
                    {verPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="inv-repetida">Repetí la contraseña</label>
                <input id="inv-repetida" type={verPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={200} value={repetida} onChange={(e) => setRepetida(e.target.value)} />
              </div>
              {error && <p className="error-message" role="alert">{error}</p>}
              <button type="submit" className="btn-primary" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar y entrar a mi panel'}</button>
            </form>
          </section>
        )}
      </main>
      <footer className="footer"><p><Link to="/">← Inicio</Link></p></footer>
    </div>
  )
}
