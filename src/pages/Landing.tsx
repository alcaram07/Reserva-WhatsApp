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
          <h2>Quiero reservar</h2>
          <div className="form-group">
            <label htmlFor="slug">Código de la barbería</label>
            <input id="slug" placeholder="ej: barberia-juan" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary" disabled={!slug.trim()}>Ir a reservar</button>
          <p className="texto-suave" style={{ marginTop: 12 }}>
            Normalmente tu barbería te comparte directamente el enlace.
          </p>
        </form>

        <section className="login-container">
          <h2>Soy una barbería</h2>
          <p className="texto-suave">Entrá para ver las reservas y configurar tus barberos, servicios y horarios.</p>
          <Link to="/acceso" className="btn-primary btn-auto" style={{ marginTop: 12, textDecoration: 'none' }}>Ingresar a mi panel</Link>
        </section>
      </main>
      <footer className="footer"><p>Reserva App</p></footer>
    </div>
  )
}
