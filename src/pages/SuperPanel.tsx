import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, Plus } from 'lucide-react'
import { useAuth } from '../auth-context'
import { pendientes } from '../barberia-estado'
import { EnlaceCopiable } from '../EnlaceCopiable'
import { Login } from '../Login'
import { MensajeBienvenida } from '../MensajeBienvenida'
import type { BarberiaResumen } from '../types'
import { useCarga } from '../useCarga'
import { useEntrarComoAdmin } from '../useEntrarComoAdmin'
import { NuevaBarberia, type BarberiaCreada } from './NuevaBarberia'

export default function SuperPanel() {
  const { session, cerrarSesion, volverASuperadmin } = useAuth()

  if (!session || session.rol !== 'superadmin') {
    return (
      <div className="app-container">
        <header className="header"><h1>Plataforma</h1><p>Acceso del superadministrador</p></header>
        <main className="main-content">
          {session?.superToken && (
            <div className="banner-super" role="status">
              <span>Estás administrando <strong>{session.nombreNegocio}</strong> como superadmin.</span>
              <button className="btn-icon" onClick={volverASuperadmin}>Volver a la plataforma</button>
            </div>
          )}
          <Login titulo="Acceso superadmin" rolEsperado="superadmin" />
        </main>
        <footer className="footer"><p><Link to="/">← Inicio</Link></p></footer>
      </div>
    )
  }

  return <Barberias email={session.email} onSalir={cerrarSesion} />
}

function Barberias({ email, onSalir }: { email: string; onSalir: () => void }) {
  const entrar = useEntrarComoAdmin()
  const barberias = useCarga<BarberiaResumen[]>('/api/super/barberias')
  const [alta, setAlta] = useState(false)
  const [creada, setCreada] = useState<BarberiaCreada | null>(null)

  function altaTerminada(b: BarberiaCreada) {
    setCreada(b)
    setAlta(false)
    barberias.recargar()
  }

  const origen = window.location.origin

  return (
    <div className="app-container">
      <nav className="admin-nav"><span className="texto-suave">{email}</span><button onClick={onSalir}>Cerrar sesión</button></nav>
      <header className="header"><div className="logo-badge">Plataforma</div><h1>Barberías</h1><p>Altas y estado de cada cliente</p></header>

      <main className="main-content">
        <div className="admin-header">
          <h2>Clientes{barberias.data ? ` (${barberias.data.length})` : ''}</h2>
          {!alta && (
            <button className="btn-primary btn-auto" onClick={() => { setCreada(null); setAlta(true) }}><Plus size={18} /> Nueva barbería</button>
          )}
        </div>

        {alta && <NuevaBarberia onCreada={altaTerminada} onCancelar={() => setAlta(false)} />}

        {creada && (
          <div className="config-card barberia-creada" role="status">
            <h3><Check size={20} /> Barbería «{creada.nombre}» creada</h3>
            <dl className="datos-creada">
              <dt>Enlace para clientes</dt>
              <dd><EnlaceCopiable url={`${origen}/b/${creada.slug}`} etiqueta="enlace para clientes" /></dd>
              <dt>Acceso del dueño</dt>
              <dd>
                <EnlaceCopiable url={`${origen}/acceso`} etiqueta="enlace de acceso del dueño" />
                <span className="texto-suave">Es el mismo para todas las barberías: cada dueño llega a su panel al entrar con su email.</span>
              </dd>
              <dt>Email del dueño</dt>
              <dd>{creada.adminEmail}</dd>
            </dl>
            <p><strong>Próximo paso:</strong> avisale al dueño con este mensaje (la contraseña mandásela aparte). También podés entrar a gestionarla vos para revisar los servicios y horarios que trae por defecto, cargar más barberos y poner el WhatsApp.</p>
            <MensajeBienvenida nombre={creada.nombre} slug={creada.slug} adminEmail={creada.adminEmail} />
            <div className="acciones">
              <button className="btn-primary btn-auto" onClick={() => void entrar(creada.id)}>Gestionar «{creada.nombre}»</button>
              <Link className="nav-link" to={`/super/barberias/${creada.id}`}>Ver ficha</Link>
              <button className="btn-icon" onClick={() => setCreada(null)}>Cerrar</button>
            </div>
          </div>
        )}

        {barberias.error && <p className="error-message" role="alert">{barberias.error}</p>}
        {!barberias.data && !barberias.error && <p className="texto-suave">Cargando…</p>}
        {barberias.data?.length === 0 && !alta && <p className="texto-suave">Todavía no hay barberías. Creá la primera con «Nueva barbería».</p>}

        {barberias.data && barberias.data.length > 0 && (
          <ul className="barberias-lista">
            {barberias.data.map((b) => {
              const faltan = pendientes(b)
              return (
                <li key={b.id} className={`barberia-card${b.activa ? '' : ' desactivada'}`}>
                  <div className="barberia-card-cabecera">
                    <h3><Link to={`/super/barberias/${b.id}`}>{b.nombre}</Link></h3>
                    <span className={`estado ${b.activa ? 'activa' : 'inactiva'}`}>{b.activa ? 'Activa' : 'Desactivada'}</span>
                  </div>
                  <p className="texto-suave">
                    <Link to={`/b/${b.slug}`}>/b/{b.slug}</Link> · {b.adminEmail ?? 'sin admin'} · {b.reservas} {b.reservas === 1 ? 'reserva' : 'reservas'}
                  </p>
                  {faltan.length === 0
                    ? <p className="estado-config lista"><Check size={16} aria-hidden /> Lista para recibir reservas</p>
                    : <p className="estado-config falta"><AlertTriangle size={16} aria-hidden /> Falta configurar: {faltan.join(', ')}</p>}
                  <div className="acciones">
                    <button
                      type="button" className="btn-primary btn-auto" onClick={() => void entrar(b.id)} disabled={!b.activa}
                      title={b.activa ? 'Abre el panel de esta barbería: barberos, servicios, horarios y reservas' : 'Reactivá la barbería para gestionarla'}
                    >
                      Gestionar
                    </button>
                    <Link className="nav-link" to={`/super/barberias/${b.id}`}>Ver ficha</Link>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
