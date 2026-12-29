import { useState, type FormEvent } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { AlertTriangle, Check } from 'lucide-react'
import { mensajeDeError, request } from '../api'
import { useAuth } from '../auth-context'
import { EnlaceCopiable } from '../EnlaceCopiable'
import { MensajeBienvenida } from '../MensajeBienvenida'
import { useToast } from '../toast-context'
import type { BarberiaResumen } from '../types'
import { useCarga } from '../useCarga'
import { useEntrarComoAdmin } from '../useEntrarComoAdmin'

/** Ficha de una barbería: todo lo que el superadmin puede ver y hacer sobre ella, en un solo lugar. */
export default function SuperFicha() {
  const { session } = useAuth()
  if (!session || session.rol !== 'superadmin') {
    // Un superadmin que acaba de pasar a administrar una barbería (token de admin + superToken) va a su panel.
    return <Navigate to={session?.superToken ? '/admin' : '/super'} replace />
  }
  return <Ficha />
}

type Accion = 'editar' | 'password' | 'desactivar' | null

function Ficha() {
  const { id: idParam } = useParams()
  const id = Number(idParam)
  const { session, cerrarSesion } = useAuth()
  const toast = useToast()
  const entrar = useEntrarComoAdmin()
  const barberias = useCarga<BarberiaResumen[]>('/api/super/barberias')
  const [accion, setAccion] = useState<Accion>(null)
  const [formEdit, setFormEdit] = useState({ slug: '', adminEmail: '' })
  const [password, setPassword] = useState('')
  const [enCurso, setEnCurso] = useState(false)

  const b = barberias.data?.find((x) => x.id === id)
  const origen = window.location.origin

  async function ejecutar(ruta: string, method: 'PUT', body: unknown, mensajeOk: string) {
    setEnCurso(true)
    try {
      await request(ruta, { method, body, token: session?.token })
      toast.exito(mensajeOk)
      barberias.recargar()
      setAccion(null)
    } catch (e) {
      toast.error(mensajeDeError(e))
    } finally {
      setEnCurso(false)
    }
  }

  function abrirEdicion(actual: BarberiaResumen) {
    setFormEdit({ slug: actual.slug, adminEmail: actual.adminEmail ?? '' })
    setAccion('editar')
  }

  function guardarEdicion(e: FormEvent) {
    e.preventDefault()
    void ejecutar(
      `/api/super/barberias/${id}`, 'PUT',
      { slug: formEdit.slug.trim().toLowerCase(), adminEmail: formEdit.adminEmail.trim() },
      'Datos actualizados',
    )
  }

  function guardarPassword(e: FormEvent) {
    e.preventDefault()
    void ejecutar(`/api/super/barberias/${id}/password`, 'PUT', { password }, 'Contraseña actualizada')
    setPassword('')
  }

  return (
    <div className="app-container">
      <nav className="admin-nav"><span className="texto-suave">{session?.email}</span><button onClick={cerrarSesion}>Cerrar sesión</button></nav>
      <header className="header"><div className="logo-badge">Plataforma</div><h1>{b?.nombre ?? 'Barbería'}</h1><p><Link to="/super">← Todas las barberías</Link></p></header>

      <main className="main-content ficha">
        {barberias.error && <p className="error-message" role="alert">{barberias.error}</p>}
        {!barberias.data && !barberias.error && <p className="texto-suave">Cargando…</p>}
        {barberias.data && !b && <p role="alert">No existe una barbería con ese número. <Link to="/super">Volver al listado</Link></p>}

        {b && (
          <>
            <section className="config-card" aria-labelledby="f-estado">
              <div className="barberia-card-cabecera">
                <h3 id="f-estado">Estado de la barbería</h3>
                <span className={`estado ${b.activa ? 'activa' : 'inactiva'}`}>{b.activa ? 'Activa' : 'Desactivada'}</span>
              </div>
              <ul className="checklist-ficha">
                <Requisito ok={b.barberos > 0} texto={`Barberos: ${b.barberos}`} falta="Cargá al menos uno para que se pueda reservar." />
                <Requisito ok={b.servicios > 0} texto={`Servicios: ${b.servicios}`} falta="Sin servicios el cliente no puede elegir qué se hace." />
                <Requisito ok={b.horarios > 0} texto={`Horarios: ${b.horarios}`} falta="Definí los horarios de atención." />
                <Requisito ok={b.whatsappConfigurado} texto={b.whatsappConfigurado ? 'WhatsApp cargado' : 'WhatsApp sin cargar'} falta="Sin número, la reserva no puede enviarse por WhatsApp." />
              </ul>
              <p className="texto-suave">{b.reservas} {b.reservas === 1 ? 'reserva registrada' : 'reservas registradas'} · creada el {new Date(b.fechaCreacion).toLocaleDateString('es-UY')}</p>
              <div className="acciones">
                <button type="button" className="btn-primary btn-auto" onClick={() => void entrar(b.id)} disabled={!b.activa}
                  title={b.activa ? undefined : 'Reactivá la barbería para gestionarla'}>
                  Gestionar barberos, servicios y horarios
                </button>
              </div>
            </section>

            <section className="config-card" aria-labelledby="f-enlaces">
              <h3 id="f-enlaces">Enlaces</h3>
              <dl className="datos-creada">
                <dt>Para clientes</dt>
                <dd><EnlaceCopiable url={`${origen}/b/${b.slug}`} etiqueta="enlace para clientes" /></dd>
                <dt>Acceso del dueño</dt>
                <dd>
                  <EnlaceCopiable url={`${origen}/acceso`} etiqueta="enlace de acceso del dueño" />
                  <span className="texto-suave">El mismo para todas las barberías.</span>
                </dd>
              </dl>
            </section>

            <section className="config-card" aria-labelledby="f-duenio">
              <h3 id="f-duenio">Dueño y acceso</h3>
              <p>Email: <strong>{b.adminEmail ?? 'sin admin'}</strong></p>

              {accion === 'editar' ? (
                <form onSubmit={guardarEdicion}>
                  <div className="form-group">
                    <label htmlFor="e-slug">Slug (enlace: /b/<em>slug</em>)</label>
                    <input id="e-slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={40} value={formEdit.slug} onChange={(e) => setFormEdit({ ...formEdit, slug: e.target.value })} />
                    {formEdit.slug.trim().toLowerCase() !== b.slug && (
                      <p className="texto-suave">Si lo cambiás, el enlace <strong>/b/{b.slug}</strong> deja de funcionar y quien tenga la sesión abierta tendrá que volver a entrar.</p>
                    )}
                  </div>
                  <div className="form-group">
                    <label htmlFor="e-email">Email del administrador</label>
                    <input id="e-email" type="email" required maxLength={200} value={formEdit.adminEmail} onChange={(e) => setFormEdit({ ...formEdit, adminEmail: e.target.value })} />
                  </div>
                  <div className="acciones">
                    <button type="submit" className="btn-primary btn-auto" disabled={enCurso}>{enCurso ? 'Guardando…' : 'Guardar cambios'}</button>
                    <button type="button" className="btn-icon" onClick={() => setAccion(null)}>Cancelar</button>
                  </div>
                </form>
              ) : accion === 'password' ? (
                <form onSubmit={guardarPassword}>
                  <div className="form-group">
                    <label htmlFor="p-nueva">Nueva contraseña (mínimo 8 caracteres)</label>
                    <input id="p-nueva" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                  </div>
                  <div className="acciones">
                    <button type="submit" className="btn-primary btn-auto" disabled={enCurso}>{enCurso ? 'Guardando…' : 'Cambiar contraseña'}</button>
                    <button type="button" className="btn-icon" onClick={() => { setPassword(''); setAccion(null) }}>Cancelar</button>
                  </div>
                </form>
              ) : (
                <div className="acciones">
                  <button type="button" className="btn-icon" onClick={() => abrirEdicion(b)}>Editar slug y email</button>
                  <button type="button" className="btn-icon" onClick={() => setAccion('password')}>Cambiar contraseña</button>
                </div>
              )}
            </section>

            {b.adminEmail && (
              <section className="config-card" aria-labelledby="f-avisar">
                <h3 id="f-avisar">Avisar al dueño</h3>
                <MensajeBienvenida nombre={b.nombre} slug={b.slug} adminEmail={b.adminEmail} />
              </section>
            )}

            <section className="config-card zona-cuidado" aria-labelledby="f-estado-barberia">
              <h3 id="f-estado-barberia">Activar o desactivar</h3>
              {b.activa ? (
                accion === 'desactivar' ? (
                  <>
                    <p>Los clientes no podrán reservar y el dueño no podrá entrar hasta que la reactives. No se borra ningún dato.</p>
                    <div className="acciones">
                      <button type="button" className="btn-icon armado" disabled={enCurso} onClick={() => void ejecutar(`/api/super/barberias/${id}/activa`, 'PUT', { activa: false }, 'Barbería desactivada')}>Sí, desactivar</button>
                      <button type="button" className="btn-icon" onClick={() => setAccion(null)}>Cancelar</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>Pausa la barbería (por ejemplo, por falta de pago) sin borrar sus datos.</p>
                    <button type="button" className="btn-icon" onClick={() => setAccion('desactivar')}>Desactivar barbería</button>
                  </>
                )
              ) : (
                <>
                  <p>La barbería está desactivada: los clientes no pueden reservar y el dueño no puede entrar.</p>
                  <button type="button" className="btn-primary btn-auto" disabled={enCurso} onClick={() => void ejecutar(`/api/super/barberias/${id}/activa`, 'PUT', { activa: true }, 'Barbería activada')}>Activar barbería</button>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function Requisito({ ok, texto, falta }: { ok: boolean; texto: string; falta: string }) {
  return (
    <li className={ok ? 'hecho' : 'pendiente'}>
      {ok ? <Check size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}
      <span>{texto}{!ok && <span className="texto-suave"> — {falta}</span>}</span>
    </li>
  )
}
