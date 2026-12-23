import { useState, type FormEvent } from 'react'
import { mensajeDeError, request } from './api'
import { useAuth } from './auth-context'
import type { Rol, Session } from './types'

interface Props {
  titulo: string
  rolEsperado: Rol
  /** Barbería a la que se intenta entrar (solo para admins). */
  slug?: string
}

interface LoginResponse {
  token: string
  rol: Rol
  email: string
  slug: string | null
  nombreNegocio: string | null
}

export function Login({ titulo, rolEsperado, slug }: Props) {
  const { iniciarSesion } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const r = await request<LoginResponse>('/api/auth/login', { method: 'POST', body: { email, password, slug } })
      if (r.rol !== rolEsperado) {
        setError('Esta cuenta no tiene acceso a esta sección.')
        return
      }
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
          <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button type="submit" className="btn-primary" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </section>
  )
}
