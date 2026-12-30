import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { mensajeDeError, request } from './api'
import { useAuth } from './auth-context'
import type { LoginResponse, Session } from './types'

/** Formulario de login único: sirve para cualquier rol y después se redirige según la cuenta. */
export function Login({ titulo }: { titulo: string }) {
  const { iniciarSesion } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [verPassword, setVerPassword] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const r = await request<LoginResponse>('/api/auth/login', { method: 'POST', body: { email, password } })
      const sesion: Session = { token: r.token, rol: r.rol, email: r.email, slug: r.slug, nombreNegocio: r.nombreNegocio }
      iniciarSesion(sesion)
    } catch (err) {
      setError(mensajeDeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <section className="login-container">
      <h2>{titulo}</h2>
      <form onSubmit={enviar} className="login-form">
        <div className="form-group">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="form-group">
          <label htmlFor="login-password">Contraseña</label>
          <div className="campo-password">
            <input id="login-password" type={verPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button
              type="button" className="btn-icon" onClick={() => setVerPassword((v) => !v)}
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={verPassword}
            >
              {verPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {error && (
          <p className="error-message" role="alert">
            {error}
            {' '}Revisá el email y la contraseña, o mirá «¿No podés entrar?» más abajo.
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </section>
  )
}
