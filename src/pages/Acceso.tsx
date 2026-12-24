import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth-context'
import { Login } from '../Login'

/** Acceso único: el mismo formulario para la plataforma y para cada barbería; después redirige según la cuenta. */
export default function Acceso() {
  const { session } = useAuth()

  if (session?.rol === 'superadmin') return <Navigate to="/super" replace />
  if (session?.rol === 'admin' && session.slug) return <Navigate to="/admin" replace />

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-badge">Reserva App</div>
        <h1>Ingresar</h1>
        <p>Con el email y la contraseña de tu barbería</p>
      </header>
      <main className="main-content">
        <Login titulo="Acceso" />
        <p className="texto-suave" style={{ textAlign: 'center' }}>
          ¿Todavía no tenés cuenta? La crea la plataforma: pedila y te van a pasar tu email y contraseña.
        </p>
      </main>
      <footer className="footer"><p><Link to="/">← Inicio</Link></p></footer>
    </div>
  )
}
