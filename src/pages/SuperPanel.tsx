import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, Copy, Plus } from 'lucide-react'
import { mensajeDeError, request } from '../api'
import { useAuth } from '../auth-context'
import { Login } from '../Login'
import { useToast } from '../toast-context'
import type { BarberiaResumen, LoginResponse } from '../types'
import { useCarga } from '../useCarga'

const vacio = { nombre: '', slug: '', adminEmail: '', adminPassword: '', barbero: '' }

interface Creada {
  nombre: string
  slug: string
  adminEmail: string
  id: number
}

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

  return <Gestion email={session.email} onSalir={cerrarSesion} />
}

function Gestion({ email, onSalir }: { email: string; onSalir: () => void }) {
  const { session, iniciarSesion } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const barberias = useCarga<BarberiaResumen[]>('/api/super/barberias')
  const [form, setForm] = useState(vacio)
  const [creando, setCreando] = useState(false)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [creada, setCreada] = useState<Creada | null>(null)
  const [editando, setEditando] = useState<BarberiaResumen | null>(null)
  const [formEdit, setFormEdit] = useState({ slug: '', adminEmail: '' })
  const [guardando, setGuardando] = useState(false)

  async function ejecutar(ruta: string, method: 'POST' | 'PUT', body: unknown, mensajeOk: string) {
    try {
      await request(ruta, { method, body, token: session?.token })
      toast.exito(mensajeOk)
      barberias.recargar()
      return true
    } catch (e) {
      toast.error(mensajeDeError(e))
      return false
    }
  }

  async function crear(e: FormEvent) {
    e.preventDefault()
    setCreando(true)
    const slug = form.slug.trim().toLowerCase()
    const adminEmail = form.adminEmail.trim().toLowerCase()
    try {
      const r = await request<{ id: number; nombre: string; slug: string }>('/api/super/barberias', {
        method: 'POST',
        token: session?.token,
        body: { ...form, slug, adminEmail, barbero: form.barbero.trim() },
      })
      setCreada({ id: r.id, nombre: r.nombre, slug: r.slug, adminEmail })
      setForm(vacio)
      setMostrarForm(false)
      barberias.recargar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    } finally {
      setCreando(false)
    }
  }

  /** El superadmin pasa a administrar una barbería; su propia sesión queda guardada para volver. */
  async function entrar(barberiaId: number) {
    if (!session) return
    try {
      const r = await request<LoginResponse>(`/api/super/barberias/${barberiaId}/entrar`, { method: 'POST', token: session.token })
      iniciarSesion({
        token: r.token, rol: r.rol, email: r.email, slug: r.slug, nombreNegocio: r.nombreNegocio,
        superToken: session.token, superEmail: session.email,
      })
      navigate('/admin')
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      toast.exito('Enlace copiado')
    } catch {
      toast.error('No se pudo copiar. Seleccionalo y copialo a mano.')
    }
  }

  function abrirEdicion(b: BarberiaResumen) {
    setMostrarForm(false)
    setEditando(b)
    setFormEdit({ slug: b.slug, adminEmail: b.adminEmail ?? '' })
  }

  async function guardarEdicion(e: FormEvent) {
    e.preventDefault()
    if (!editando) return
    setGuardando(true)
    const ok = await ejecutar(
      `/api/super/barberias/${editando.id}`,
      'PUT',
      { slug: formEdit.slug.trim().toLowerCase(), adminEmail: formEdit.adminEmail.trim() },
      'Barbería actualizada',
    )
    setGuardando(false)
    if (ok) setEditando(null)
  }

  function cambiarPassword(b: BarberiaResumen) {
    // Se pide por prompt a propósito: es una acción puntual del superadmin y no debe quedar en el estado de React.
    const nueva = window.prompt(`Nueva contraseña para el admin de "${b.nombre}" (mínimo 8 caracteres):`)
    if (nueva) void ejecutar(`/api/super/barberias/${b.id}/password`, 'PUT', { password: nueva }, 'Contraseña actualizada')
  }

  const origen = window.location.origin

  return (
    <div className="app-container">
      <nav className="admin-nav"><span className="texto-suave">{email}</span><button onClick={onSalir}>Cerrar sesión</button></nav>
      <header className="header"><div className="logo-badge">Plataforma</div><h1>Barberías</h1><p>Altas y estado de cada cliente</p></header>

      <main className="main-content">
        <div className="admin-header">
          <h2>Clientes</h2>
          <button className="btn-primary btn-auto" onClick={() => { setEditando(null); setCreada(null); setMostrarForm((v) => !v) }}><Plus size={18} /> Nueva barbería</button>
        </div>

        {!mostrarForm && !creada && (
          <p className="texto-suave">
            Cómo se usa: 1) creá la barbería, 2) con <strong>Configurar barberos y servicios</strong> completá sus barberos, servicios y horarios,
            3) compartí el enlace para clientes. El dueño después entra solo desde la portada con su email y contraseña.
          </p>
        )}

        {creada && (
          <div className="config-card barberia-creada" role="status">
            <h3><Check size={20} /> Barbería «{creada.nombre}» creada</h3>
            <dl className="datos-creada">
              <dt>Enlace para clientes</dt>
              <dd>
                <a href={`${origen}/b/${creada.slug}`}>{origen}/b/{creada.slug}</a>
                <button className="btn-icon" onClick={() => void copiar(`${origen}/b/${creada.slug}`)}><Copy size={16} /> Copiar</button>
              </dd>
              <dt>Panel del dueño</dt>
              <dd>
                <a href={`${origen}/admin`}>{origen}/admin</a>
                <button className="btn-icon" onClick={() => void copiar(`${origen}/admin`)}><Copy size={16} /> Copiar</button>
                <span className="texto-suave">Es el mismo para todas las barberías: cada dueño ve la suya al entrar con su email.</span>
              </dd>
              <dt>Email del dueño</dt>
              <dd>{creada.adminEmail}</dd>
            </dl>
            <p>La contraseña es la que acabás de definir: pasásela al dueño por un canal seguro, no por un mensaje abierto.</p>
            <p><strong>Próximos pasos:</strong> configurá los barberos, servicios, horarios y WhatsApp, y después compartí el enlace para clientes.</p>
            <div className="acciones">
              <button className="btn-primary btn-auto" onClick={() => void entrar(creada.id)}>Configurar barberos y servicios</button>
              <button className="btn-icon" onClick={() => setCreada(null)}>Cerrar</button>
            </div>
          </div>
        )}

        {mostrarForm && (
          <form className="config-card" onSubmit={crear}>
            <div className="form-group">
              <label htmlFor="b-nombre">Nombre</label>
              <input id="b-nombre" required minLength={2} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="b-slug">Slug (será su enlace: /b/<em>slug</em>)</label>
              <input id="b-slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={40} placeholder="barberia-juan" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="b-barbero">Primer barbero</label>
              <input id="b-barbero" required minLength={2} maxLength={100} placeholder="Nombre del barbero" value={form.barbero} onChange={(e) => setForm({ ...form, barbero: e.target.value })} />
              <p className="texto-suave">Sin al menos un barbero, los clientes no pueden reservar. Después se pueden agregar más.</p>
            </div>
            <div className="form-group">
              <label htmlFor="b-email">Email del administrador</label>
              <input id="b-email" type="email" required value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="b-pass">Contraseña inicial (mínimo 8 caracteres)</label>
              <input id="b-pass" type="password" autoComplete="new-password" required minLength={8} value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary" disabled={creando}>{creando ? 'Creando…' : 'Crear barbería'}</button>
          </form>
        )}

        {editando && (
          <form className="config-card" onSubmit={guardarEdicion}>
            <h3>Editar «{editando.nombre}»</h3>
            <div className="form-group">
              <label htmlFor="e-slug">Slug (enlace: /b/<em>slug</em>)</label>
              <input id="e-slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={40} value={formEdit.slug} onChange={(e) => setFormEdit({ ...formEdit, slug: e.target.value })} />
              {formEdit.slug.trim().toLowerCase() !== editando.slug && (
                <p className="texto-suave">Si lo cambiás, el enlace <strong>/b/{editando.slug}</strong> deja de funcionar y quien tenga la sesión abierta tendrá que volver a entrar.</p>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="e-email">Email del administrador</label>
              <input id="e-email" type="email" required maxLength={200} value={formEdit.adminEmail} onChange={(e) => setFormEdit({ ...formEdit, adminEmail: e.target.value })} />
            </div>
            <div className="acciones">
              <button type="submit" className="btn-primary btn-auto" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
              <button type="button" className="btn-icon" onClick={() => setEditando(null)}>Cancelar</button>
            </div>
          </form>
        )}

        {barberias.error && <p className="error-message" role="alert">{barberias.error}</p>}
        {!barberias.data && !barberias.error && <p className="texto-suave">Cargando…</p>}
        {barberias.data && (
          <div className="table-container">
            <table className="admin-table">
              <thead><tr><th>Barbería</th><th>Enlace para clientes</th><th>Admin</th><th>Reservas</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {barberias.data.length === 0 && <tr><td colSpan={6}>Todavía no hay barberías.</td></tr>}
                {barberias.data.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.activa
                        ? <button type="button" className="enlace-boton" onClick={() => void entrar(b.id)} title="Abrir el panel de esta barbería">{b.nombre}</button>
                        : b.nombre}
                    </td>
                    <td className="enlaces-barberia">
                      <Link to={`/b/${b.slug}`}>/b/{b.slug}</Link>
                    </td>
                    <td>{b.adminEmail ?? '—'}</td>
                    <td>{b.reservas}</td>
                    <td><span className={`estado ${b.activa ? 'activa' : 'inactiva'}`}>{b.activa ? 'Activa' : 'Desactivada'}</span></td>
                    <td className="acciones">
                      <button type="button" className="btn-primary btn-auto btn-configurar" onClick={() => void entrar(b.id)} disabled={!b.activa} title={b.activa ? 'Entrás al panel de esta barbería como administrador' : 'Reactivá la barbería para entrar'}>
                        Configurar barberos y servicios
                      </button>
                      <button className="btn-icon" onClick={() => abrirEdicion(b)}>Editar</button>
                      <button className="btn-icon" onClick={() => void ejecutar(`/api/super/barberias/${b.id}/activa`, 'PUT', { activa: !b.activa }, b.activa ? 'Barbería desactivada' : 'Barbería activada')}>
                        {b.activa ? 'Desactivar' : 'Activar'}
                      </button>
                      <button className="btn-icon" onClick={() => cambiarPassword(b)}>Cambiar contraseña</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}
