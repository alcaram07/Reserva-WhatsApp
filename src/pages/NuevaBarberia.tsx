import { useState, type FormEvent } from 'react'
import { mensajeDeError, request } from '../api'
import { useAuth } from '../auth-context'
import { slugificar } from '../barberia-estado'
import { useToast } from '../toast-context'
import type { InvitacionGenerada } from '../types'

export interface BarberiaCreada {
  id: number
  nombre: string
  slug: string
  adminEmail: string
  /** Solo si el dueño no tiene contraseña inicial: el enlace para que la elija (se ve una única vez). */
  invitacion?: { enlace: string; expiraEn: string }
}

const PASOS = ['Barbería', 'Primer barbero', 'Dueño'] as const
const vacio = { nombre: '', slug: '', barbero: '', adminEmail: '', adminPassword: '' }

/** Alta en 3 pasos: datos de la barbería, primer barbero y cuenta del dueño. */
export function NuevaBarberia({ onCreada, onCancelar }: { onCreada: (b: BarberiaCreada) => void; onCancelar: () => void }) {
  const { session } = useAuth()
  const toast = useToast()
  const [paso, setPaso] = useState(0)
  const [datos, setDatos] = useState(vacio)
  // Mientras no toque el slug a mano, se sugiere a partir del nombre.
  const [slugManual, setSlugManual] = useState(false)
  const [creando, setCreando] = useState(false)

  function cambiarNombre(nombre: string) {
    setDatos((d) => ({ ...d, nombre, slug: slugManual ? d.slug : slugificar(nombre) }))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (paso < PASOS.length - 1) {
      setPaso(paso + 1)
      return
    }
    setCreando(true)
    const slug = datos.slug.trim().toLowerCase()
    const adminEmail = datos.adminEmail.trim().toLowerCase()
    try {
      // Sin contraseña el backend genera una invitación y el dueño elige la suya.
      const adminPassword = datos.adminPassword || undefined
      const r = await request<{ id: number; nombre: string; slug: string; invitacion: InvitacionGenerada | null }>('/api/super/barberias', {
        method: 'POST',
        token: session?.token,
        body: { nombre: datos.nombre.trim(), slug, adminEmail, adminPassword, barbero: datos.barbero.trim() },
      })
      onCreada({
        id: r.id, nombre: r.nombre, slug: r.slug, adminEmail,
        invitacion: r.invitacion ? { enlace: `${window.location.origin}/invitacion/${r.invitacion.token}`, expiraEn: r.invitacion.expiraEn } : undefined,
      })
    } catch (err) {
      // Un conflicto casi siempre es el slug o el email: se vuelve al paso donde se corrige.
      toast.error(mensajeDeError(err))
      setCreando(false)
    }
  }

  return (
    <form className="config-card nueva-barberia" onSubmit={enviar} key={paso}>
      <ol className="pasos-alta" aria-label="Pasos del alta">
        {PASOS.map((nombre, i) => (
          <li key={nombre} className={i === paso ? 'actual' : i < paso ? 'hecho' : ''} aria-current={i === paso ? 'step' : undefined}>
            <span aria-hidden>{i < paso ? '✓' : i + 1}</span> {nombre}
          </li>
        ))}
      </ol>

      {paso === 0 && (
        <>
          <div className="form-group">
            <label htmlFor="b-nombre">Nombre de la barbería</label>
            <input id="b-nombre" required minLength={2} maxLength={100} value={datos.nombre} onChange={(e) => cambiarNombre(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="b-slug">Enlace para clientes</label>
            <input
              id="b-slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={40} placeholder="barberia-juan"
              value={datos.slug} onChange={(e) => { setSlugManual(true); setDatos({ ...datos, slug: e.target.value }) }}
              aria-describedby="b-slug-ayuda"
            />
            <p className="texto-suave" id="b-slug-ayuda">Quedará como <strong>{window.location.origin}/b/{datos.slug || 'slug'}</strong>. Solo minúsculas, números y guiones.</p>
          </div>
        </>
      )}

      {paso === 1 && (
        <div className="form-group">
          <label htmlFor="b-barbero">Nombre del primer barbero</label>
          <input id="b-barbero" required minLength={2} maxLength={100} placeholder="Nombre del barbero" value={datos.barbero} onChange={(e) => setDatos({ ...datos, barbero: e.target.value })} />
          <p className="texto-suave">Sin al menos un barbero los clientes no pueden reservar. Después se pueden agregar más y editarlos.</p>
        </div>
      )}

      {paso === 2 && (
        <>
          <div className="form-group">
            <label htmlFor="b-email">Email del dueño</label>
            <input id="b-email" type="email" required maxLength={200} value={datos.adminEmail} onChange={(e) => setDatos({ ...datos, adminEmail: e.target.value })} />
          </div>
          <p className="texto-suave">
            Al crear la barbería vas a recibir un <strong>enlace de invitación</strong> para mandarle al dueño: con él elige su propia contraseña.
            Vos nunca la conocés y no hace falta pasarla por chat.
          </p>
          <details className="contrasenia-manual">
            <summary>Prefiero definir yo la contraseña</summary>
            <div className="form-group">
              <label htmlFor="b-pass">Contraseña inicial (mínimo 8 caracteres)</label>
              <input id="b-pass" type="password" autoComplete="new-password" minLength={8} value={datos.adminPassword} onChange={(e) => setDatos({ ...datos, adminPassword: e.target.value })} />
              <p className="texto-suave">Si la completás, no se genera invitación: el dueño entra desde «Entrar a mi panel» y vos le pasás la contraseña por un canal seguro.</p>
            </div>
          </details>
        </>
      )}

      <div className="acciones">
        {paso > 0 && <button type="button" className="btn-icon" onClick={() => setPaso(paso - 1)} disabled={creando}>← Atrás</button>}
        <button type="button" className="btn-icon" onClick={onCancelar} disabled={creando}>Cancelar</button>
        <button type="submit" className="btn-primary btn-auto" disabled={creando}>
          {paso < PASOS.length - 1 ? 'Siguiente →' : creando ? 'Creando…' : 'Crear barbería'}
        </button>
      </div>
    </form>
  )
}
