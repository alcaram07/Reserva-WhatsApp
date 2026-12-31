import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth-context'
import { Login } from '../Login'

/** Acceso único: el mismo formulario para la plataforma y para cada barbería; después redirige según la cuenta. */
export default function Acceso() {
  const { session } = useAuth()
  const location = useLocation()
  // Solo se vuelve a rutas internas de la plataforma (evita redirecciones a cualquier otra dirección).
  const desde = (location.state as { desde?: unknown } | null)?.desde
  const destinoSuper = typeof desde === 'string' && /^\/super(\/[\w-]+)*$/.test(desde) ? desde : '/super'

  if (session?.rol === 'superadmin') return <Navigate to={destinoSuper} replace />
  if (session?.rol === 'admin' && session.slug) return <Navigate to="/admin" replace />

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-badge">Reserva App</div>
        <h1>Panel de tu barbería</h1>
        <p>Entrá con el email y la contraseña que te dio la plataforma</p>
      </header>
      <main className="main-content">
        <Login titulo="Ingresar" />
        <details className="ayuda-acceso">
          <summary>¿No podés entrar?</summary>
          <ul>
            <li>Revisá que el email sea el mismo que te pasaron, sin espacios de más.</li>
            <li>La contraseña distingue mayúsculas y minúsculas. Con el ojito podés ver lo que escribiste.</li>
            <li>Si en este navegador quedó abierta otra cuenta, cerrá esa sesión o probá en una ventana de incógnito.</li>
            <li>Si no recordás la contraseña, pedile a quien te dio de alta que te mande un enlace nuevo para elegir otra: lo genera en un momento.</li>
            <li>Si la barbería fue desactivada, tampoco vas a poder entrar hasta que la reactiven.</li>
          </ul>
        </details>
      </main>
      <footer className="footer"><p><Link to="/">← Inicio</Link></p></footer>
    </div>
  )
}
