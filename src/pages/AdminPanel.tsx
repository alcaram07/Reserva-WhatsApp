import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Check, MessageSquare, Plus, Trash2, User } from 'lucide-react'
import { mensajeDeError, request } from '../api'
import { useAuth } from '../auth-context'
import { ConfirmButton } from '../ConfirmButton'
import { Login } from '../Login'
import { useToast } from '../toast-context'
import type { Barbero, BarberiaInfo, ConfigAdmin, Reserva, Servicio } from '../types'
import { useCarga } from '../useCarga'

type Pestana = 'reservas' | 'servicios' | 'barberos' | 'config'

export default function AdminPanel({ slug }: { slug: string }) {
  const { session, cerrarSesion } = useAuth()
  const [pestana, setPestana] = useState<Pestana>('reservas')

  if (!session || session.rol !== 'admin' || session.slug !== slug) {
    return (
      <div className="app-container">
        <header className="header">
          <h1>Panel de control</h1>
          <p>Ingresá con la cuenta de tu barbería</p>
        </header>
        <main className="main-content">
          <Login titulo="Acceso administrador" rolEsperado="admin" slug={slug} />
        </main>
        <footer className="footer"><p><Link to={`/b/${slug}`}>← Volver a la página de reservas</Link></p></footer>
      </div>
    )
  }

  const enlace = `${window.location.origin}/b/${slug}`

  return (
    <div className="app-container">
      <nav className="admin-nav">
        <Link to={`/b/${slug}`} className="nav-link">Ver página de reservas</Link>
        <button onClick={cerrarSesion}>Cerrar sesión</button>
      </nav>
      <header className="header">
        <div className="logo-badge">{session.nombreNegocio}</div>
        <h1>Panel de control</h1>
        <p>Tu enlace para clientes: <a href={enlace}>{enlace}</a></p>
      </header>

      <main className="main-content admin-view animate-fade-in">
        <div className="admin-tabs" role="tablist">
          {(['reservas', 'servicios', 'barberos', 'config'] as const).map((p) => (
            <button key={p} role="tab" aria-selected={pestana === p} className={pestana === p ? 'active' : ''} onClick={() => setPestana(p)}>
              {{ reservas: 'Reservas', servicios: 'Servicios', barberos: 'Barberos', config: 'Configuración' }[p]}
            </button>
          ))}
        </div>

        {pestana === 'reservas' && <ReservasTab />}
        {pestana === 'servicios' && <ServiciosTab />}
        {pestana === 'barberos' && <BarberosTab />}
        {pestana === 'config' && <ConfigTab slug={slug} />}
      </main>
    </div>
  )
}

function Estado({ error, cargando }: { error: string | null; cargando: boolean }) {
  if (error) return <p className="error-message" role="alert">{error}</p>
  if (cargando) return <p className="texto-suave">Cargando…</p>
  return null
}

/** Ejecuta una acción de escritura mostrando el resultado en un aviso y recargando la lista. */
function useAccion(recargar: () => void) {
  const { session } = useAuth()
  const toast = useToast()
  return async (ruta: string, opts: { method: 'POST' | 'PUT' | 'DELETE'; body?: unknown }, mensajeOk: string) => {
    try {
      await request(ruta, { ...opts, token: session?.token })
      toast.exito(mensajeOk)
      recargar()
      return true
    } catch (e) {
      toast.error(mensajeDeError(e))
      return false
    }
  }
}

function ReservasTab() {
  const reservas = useCarga<Reserva[]>('/api/admin/reservas')
  const config = useCarga<ConfigAdmin>('/api/admin/config')
  const accion = useAccion(reservas.recargar)

  function confirmarPorWhatsApp(r: Reserva) {
    const prefijo = config.data?.prefijo ?? '598'
    let tel = r.telefono.replace(/\D/g, '')
    if (tel.startsWith('0')) tel = tel.substring(1)
    const final = tel.startsWith(prefijo) ? tel : prefijo + tel
    const msg = `Hola ${r.nombre}! Confirmo tu reserva para *${r.servicio}* con *${r.barbero}* el día ${r.fecha} a las ${r.hora}. ¡Te esperamos!`
    window.open(`https://api.whatsapp.com/send?phone=${final}&text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
  }

  return (
    <>
      <h2>Reservas registradas</h2>
      <Estado error={reservas.error} cargando={!reservas.data} />
      {reservas.data && (
        <div className="table-container">
          <table className="admin-table">
            <thead>
              <tr><th>Cliente</th><th>Teléfono</th><th>Servicio</th><th>Barbero</th><th>Fecha / hora</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              {reservas.data.length === 0 ? (
                <tr><td colSpan={6}>No hay reservas guardadas aún.</td></tr>
              ) : (
                reservas.data.map((r) => (
                  <tr key={r.id}>
                    <td>{r.nombre}</td>
                    <td>{r.telefono}</td>
                    <td>{r.servicio}</td>
                    <td>{r.barbero}</td>
                    <td>{r.fecha} {r.hora}</td>
                    <td className="acciones">
                      <button className="btn-icon btn-wa" onClick={() => confirmarPorWhatsApp(r)}><MessageSquare size={18} /> Confirmar</button>
                      <ConfirmButton label={`Cancelar la reserva de ${r.nombre}`} onConfirm={() => void accion(`/api/admin/reservas/${r.id}`, { method: 'DELETE' }, 'Reserva cancelada')}>
                        <Trash2 size={18} />
                      </ConfirmButton>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function ServiciosTab() {
  const servicios = useCarga<Servicio[]>('/api/admin/servicios')
  const accion = useAccion(servicios.recargar)
  const [agregando, setAgregando] = useState(false)
  const [nuevo, setNuevo] = useState({ nombre: '', precio: '', duracion: '' })

  async function crear(e: FormEvent) {
    e.preventDefault()
    if (await accion('/api/admin/servicios', { method: 'POST', body: nuevo }, 'Servicio creado')) {
      setNuevo({ nombre: '', precio: '', duracion: '' })
      setAgregando(false)
    }
  }

  return (
    <section>
      <div className="admin-header">
        <h2>Gestión de servicios</h2>
        <button className="btn-primary btn-auto" onClick={() => setAgregando(true)}><Plus size={18} /> Nuevo</button>
      </div>
      <Estado error={servicios.error} cargando={!servicios.data} />
      {agregando && (
        <form className="form-fila" onSubmit={crear}>
          <input aria-label="Nombre" placeholder="Nombre" required minLength={2} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
          <input aria-label="Precio" placeholder="Precio (ej: $2000)" required value={nuevo.precio} onChange={(e) => setNuevo({ ...nuevo, precio: e.target.value })} />
          <input aria-label="Duración" placeholder="Duración (ej: 45 min)" required value={nuevo.duracion} onChange={(e) => setNuevo({ ...nuevo, duracion: e.target.value })} />
          <button type="submit" className="btn-icon" aria-label="Guardar servicio"><Check size={18} /></button>
        </form>
      )}
      {servicios.data && (
        <div className="table-container">
          <table className="admin-table">
            <thead><tr><th>Nombre</th><th>Precio</th><th>Duración</th><th>Acciones</th></tr></thead>
            <tbody>
              {servicios.data.length === 0 && <tr><td colSpan={4}>Todavía no hay servicios.</td></tr>}
              {servicios.data.map((s) => (
                <tr key={s.id}>
                  <td>{s.nombre}</td><td>{s.precio}</td><td>{s.duracion}</td>
                  <td><ConfirmButton label={`Eliminar el servicio ${s.nombre}`} onConfirm={() => void accion(`/api/admin/servicios/${s.id}`, { method: 'DELETE' }, 'Servicio eliminado')}><Trash2 size={18} /></ConfirmButton></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function BarberosTab() {
  const barberos = useCarga<Barbero[]>('/api/admin/barberos')
  const accion = useAccion(barberos.recargar)
  const [agregando, setAgregando] = useState(false)
  const [nuevo, setNuevo] = useState({ nombre: '', especialidad: '' })

  async function crear(e: FormEvent) {
    e.preventDefault()
    if (await accion('/api/admin/barberos', { method: 'POST', body: nuevo }, 'Barbero añadido')) {
      setNuevo({ nombre: '', especialidad: '' })
      setAgregando(false)
    }
  }

  return (
    <section>
      <div className="admin-header">
        <h2>Nuestros barberos</h2>
        <button className="btn-primary btn-auto" onClick={() => setAgregando(true)}><Plus size={18} /> Añadir barbero</button>
      </div>
      <Estado error={barberos.error} cargando={!barberos.data} />
      {agregando && (
        <form className="form-fila" onSubmit={crear}>
          <input aria-label="Nombre" placeholder="Nombre" required minLength={2} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
          <input aria-label="Especialidad" placeholder="Especialidad" value={nuevo.especialidad} onChange={(e) => setNuevo({ ...nuevo, especialidad: e.target.value })} />
          <button type="submit" className="btn-icon" aria-label="Guardar barbero"><Check size={18} /></button>
        </form>
      )}
      {barberos.data && (
        <div className="table-container">
          <table className="admin-table">
            <thead><tr><th>Nombre</th><th>Especialidad</th><th>Acciones</th></tr></thead>
            <tbody>
              {barberos.data.length === 0 && <tr><td colSpan={3}>Todavía no hay barberos.</td></tr>}
              {barberos.data.map((b) => (
                <tr key={b.id}>
                  <td>{b.nombre}</td><td>{b.especialidad}</td>
                  <td><ConfirmButton label={`Eliminar a ${b.nombre}`} onConfirm={() => void accion(`/api/admin/barberos/${b.id}`, { method: 'DELETE' }, 'Barbero eliminado')}><Trash2 size={18} /></ConfirmButton></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ConfigTab({ slug }: { slug: string }) {
  const config = useCarga<ConfigAdmin>('/api/admin/config')
  const info = useCarga<BarberiaInfo>(`/api/b/${slug}`)
  const accionHorarios = useAccion(info.recargar)
  const [nuevaHora, setNuevaHora] = useState('')

  async function agregarHora(e: FormEvent) {
    e.preventDefault()
    if (await accionHorarios('/api/admin/horarios', { method: 'POST', body: { hora: nuevaHora } }, 'Horario añadido')) setNuevaHora('')
  }

  return (
    <section className="config-admin">
      <Estado error={config.error} cargando={!config.data} />
      {config.data && <ConfigForm inicial={config.data} />}

      <div className="config-card">
        <h3>Horarios de atención</h3>
        <p>Son los turnos que los clientes pueden elegir cada día.</p>
        <Estado error={info.error} cargando={!info.data} />
        <div>
          {info.data?.horarios.map((h) => (
            <span key={h.id} className="horario-tag">
              {h.hora}
              <ConfirmButton className="" label={`Quitar el horario ${h.hora}`} onConfirm={() => void accionHorarios(`/api/admin/horarios/${h.id}`, { method: 'DELETE' }, 'Horario eliminado')}>×</ConfirmButton>
            </span>
          ))}
          {info.data?.horarios.length === 0 && <p className="texto-suave">No hay horarios: los clientes no podrán reservar.</p>}
        </div>
        <form className="form-fila" onSubmit={agregarHora}>
          <input type="time" aria-label="Nuevo horario" required value={nuevaHora} onChange={(e) => setNuevaHora(e.target.value)} />
          <button type="submit" className="btn-primary btn-auto"><Plus size={18} /> Añadir horario</button>
        </form>
      </div>
    </section>
  )
}

function ConfigForm({ inicial }: { inicial: ConfigAdmin }) {
  const { session, iniciarSesion } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState({ ...inicial })
  const [guardando, setGuardando] = useState(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setGuardando(true)
    try {
      await request('/api/admin/config', {
        method: 'PUT',
        token: session?.token,
        body: { nombreNegocio: form.nombreNegocio, whatsapp: form.whatsapp.replace(/\D/g, ''), prefijo: form.prefijo, capacidad: Number(form.capacidad) },
      })
      // El nombre también vive en la sesión (se muestra en la cabecera).
      if (session) iniciarSesion({ ...session, nombreNegocio: form.nombreNegocio })
      toast.exito('Configuración guardada')
    } catch (err) {
      toast.error(mensajeDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form className="config-card" onSubmit={guardar}>
      <h3><User size={20} /> Datos del negocio</h3>
      <div className="form-group">
        <label htmlFor="cfg-nombre">Nombre del negocio</label>
        <input id="cfg-nombre" required minLength={2} value={form.nombreNegocio} onChange={(e) => setForm({ ...form, nombreNegocio: e.target.value })} />
      </div>
      <div className="form-group">
        <label htmlFor="cfg-wa">WhatsApp (con código de país, solo números)</label>
        <input id="cfg-wa" inputMode="numeric" placeholder="59899123456" required value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
      </div>
      <div className="form-group">
        <label htmlFor="cfg-prefijo">Prefijo de país (para confirmar a tus clientes)</label>
        <input id="cfg-prefijo" inputMode="numeric" required value={form.prefijo} onChange={(e) => setForm({ ...form, prefijo: e.target.value })} />
      </div>
      <div className="form-group">
        <label htmlFor="cfg-cap">Reservas simultáneas por horario</label>
        <input id="cfg-cap" type="number" min={1} max={100} required value={form.capacidad} onChange={(e) => setForm({ ...form, capacidad: Number(e.target.value) })} />
      </div>
      <button type="submit" className="btn-primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
    </form>
  )
}
