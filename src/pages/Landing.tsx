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
      <header className="header header-hero">
        <div className="logo-badge">Reserva App</div>
        <h1>Reservas para <em>tu barbería</em></h1>
        <p>Tus clientes reservan online y confirman por WhatsApp.</p>
      </header>
      <main className="main-content landing-main">
        <ol className="como-funciona" aria-label="Cómo funciona">
          <li><strong>Elegís</strong>El servicio y el barbero que querés.</li>
          <li><strong>Reservás</strong>El día y la hora, con los turnos libres a la vista.</li>
          <li><strong>Confirmás</strong>Por WhatsApp, en un toque.</li>
        </ol>

        <div className="landing-bloques">
          <section className="landing-bloque destacado" aria-labelledby="landing-duenio">
            <h2 id="landing-duenio">¿Tenés una barbería?</h2>
            <p className="texto-suave">Entrá a tu panel para ver las reservas y configurar tus barberos, servicios y horarios.</p>
            <Link to="/acceso" className="btn-primary btn-auto" style={{ marginTop: 12, textDecoration: 'none' }}>Entrar a mi panel</Link>
          </section>

          <form onSubmit={ir} className="landing-bloque">
            <h2>¿Querés reservar un turno?</h2>
            <div className="form-group">
              <label htmlFor="slug">Código de la barbería</label>
              <input id="slug" placeholder="ej: barberia-juan" value={slug} onChange={(e) => setSlug(e.target.value)} />
            </div>
            <button type="submit" className="btn-primary" disabled={!slug.trim()}>Ir a reservar</button>
            <p className="texto-suave" style={{ marginTop: 12 }}>
              Normalmente tu barbería te comparte directamente el enlace.
            </p>
          </form>
        </div>
      </main>
      <footer className="footer"><p>Reserva App</p></footer>
    </div>
  )
}
