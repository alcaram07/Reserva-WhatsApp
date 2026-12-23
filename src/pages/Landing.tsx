import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export default function Landing() {
  const navigate = useNavigate()
  const [slug, setSlug] = useState('')

  function ir(e: FormEvent) {
    e.preventDefault()
    const limpio = slug.trim().toLowerCase()
    if (limpio) navigate(`/b/${encodeURIComponent(limpio)}`)
  }

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-badge">Reserva App</div>
        <h1>Reservas para tu barbería</h1>
        <p>Tus clientes reservan online y confirman por WhatsApp.</p>
      </header>
      <main className="main-content">
        <form onSubmit={ir} className="login-container">
          <h2>¿Querés reservar?</h2>
          <div className="form-group">
            <label htmlFor="slug">Código de la barbería</label>
            <input id="slug" placeholder="ej: barberia-juan" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary" disabled={!slug.trim()}>Ir a reservar</button>
          <p className="texto-suave" style={{ marginTop: 12 }}>
            Normalmente tu barbería te comparte directamente el enlace.
          </p>
        </form>
      </main>
      <footer className="footer"><p><Link to="/super">Acceso de la plataforma</Link></p></footer>
    </div>
  )
}
