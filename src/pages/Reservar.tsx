import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Check, Clock, Phone, Scissors, Send, User } from 'lucide-react'
import { ApiError, fechaHoy, mensajeDeError, request } from '../api'
import { useToast } from '../toast-context'
import type { Barbero, BarberiaInfo, Ocupacion, Servicio } from '../types'

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error'; mensaje: string; noExiste: boolean }
  | { tipo: 'ok'; info: BarberiaInfo }

export default function Reservar({ slug }: { slug: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [lento, setLento] = useState(false)

  useEffect(() => {
    let cancelado = false
    // El plan gratuito de Render duerme el servicio: la primera carga puede tardar ~20 s.
    const aviso = setTimeout(() => setLento(true), 4000)
    request<BarberiaInfo>(`/api/b/${encodeURIComponent(slug)}`)
      .then((info) => !cancelado && setEstado({ tipo: 'ok', info }))
      .catch((e: unknown) => {
        if (cancelado) return
        setEstado({ tipo: 'error', mensaje: mensajeDeError(e), noExiste: e instanceof ApiError && e.status === 404 })
      })
      .finally(() => clearTimeout(aviso))
    return () => {
      cancelado = true
      clearTimeout(aviso)
    }
  }, [slug, intento])

  function reintentar() {
    setLento(false)
    setEstado({ tipo: 'cargando' })
    setIntento((n) => n + 1)
  }

  if (estado.tipo === 'cargando') {
    return (
      <div className="app-container">
        <main className="main-content estado-pagina" aria-busy="true">
          <p>Cargando…</p>
          {lento && <p className="texto-suave">El servidor se está despertando, puede tardar unos segundos más.</p>}
        </main>
      </div>
    )
  }

  if (estado.tipo === 'error') {
    return (
      <div className="app-container">
        <main className="main-content estado-pagina">
          <h2>{estado.noExiste ? 'No encontramos esta barbería' : 'No se pudo cargar la página'}</h2>
          <p className="texto-suave">{estado.noExiste ? 'Revisá que el enlace esté bien escrito.' : estado.mensaje}</p>
          {estado.noExiste ? <Link to="/">Volver al inicio</Link> : <button className="btn-primary" onClick={reintentar}>Reintentar</button>}
        </main>
      </div>
    )
  }

  return <Asistente info={estado.info} />
}

function Asistente({ info }: { info: BarberiaInfo }) {
  const toast = useToast()
  const [paso, setPaso] = useState(1)
  const [servicio, setServicio] = useState<Servicio | null>(null)
  const [barbero, setBarbero] = useState<Barbero | null>(null)
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('')
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [ocupacion, setOcupacion] = useState<Ocupacion[]>([])
  const [enviando, setEnviando] = useState(false)
  const [confirmada, setConfirmada] = useState(false)
  // true si el navegador dejó abrir WhatsApp solo; si lo bloqueó, el cliente usa el botón de la pantalla final.
  const [whatsappAbierto, setWhatsappAbierto] = useState(false)

  const base = `/api/b/${encodeURIComponent(info.slug)}`

  async function cargarOcupacion(f: string) {
    try {
      setOcupacion(await request<Ocupacion[]>(`${base}/ocupacion?fecha=${f}`))
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  function cambiarFecha(f: string) {
    setFecha(f)
    setHora('')
    setOcupacion([])
    if (f) void cargarOcupacion(f)
  }

  async function reservar() {
    if (!servicio || !barbero) return
    // La pestaña se abre ahora, dentro del toque del cliente: si se abriera después de esperar al servidor,
    // los navegadores (sobre todo Safari en iPhone) la bloquearían. Se completa solo si la reserva se guardó.
    // Si el servidor avisa solo a la barbería, no hace falta abrir WhatsApp.
    const ventana = enlaceWhatsApp && !info.avisoAutomatico ? window.open('about:blank', '_blank') : null
    if (ventana) ventana.opener = null
    setEnviando(true)
    try {
      await request(`${base}/reservas`, {
        method: 'POST',
        body: { nombre, telefono, servicio: servicio.nombre, barbero: barbero.nombre, fecha, hora },
      })
      if (ventana && enlaceWhatsApp) {
        ventana.location.href = enlaceWhatsApp
        setWhatsappAbierto(true)
      }
      setConfirmada(true)
    } catch (e) {
      // Si la reserva no se guardó no se avisa a la barbería: se cierra la pestaña en blanco.
      ventana?.close()
      toast.error(mensajeDeError(e))
      if (e instanceof ApiError && e.status === 409) {
        // Otro cliente se quedó con el horario: volver a elegir con la disponibilidad actualizada.
        setHora('')
        setPaso(3)
        void cargarOcupacion(fecha)
      }
    } finally {
      setEnviando(false)
    }
  }

  const horasLibres = info.horarios.filter((h) => (ocupacion.find((o) => o.hora === h.hora)?.cantidad ?? 0) < info.capacidad)
  const numero = info.whatsapp.replace(/\D/g, '')
  const mensaje =
    `Hola! Reservé en ${info.nombreNegocio}:\n\n*Servicio:* ${servicio?.nombre}\n*Barbero:* ${barbero?.nombre}\n` +
    `*Fecha:* ${fecha}\n*Hora:* ${hora}\n*Nombre:* ${nombre}\n*Teléfono:* ${telefono}\n\nConfirmame la reserva, por favor!`
  const enlaceWhatsApp = numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : null

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-badge">{info.nombreNegocio}</div>
        <h1>{confirmada ? '¡Reserva registrada!' : 'Agenda tu cita'}</h1>
        <p>{confirmada ? 'Tu horario ya quedó guardado.' : 'Elegí servicio, barbero y horario'}</p>
      </header>

      <main className="main-content">
        {confirmada ? (
          <section className="step-content animate-fade-in exito">
            <div className="exito-icono" aria-hidden="true"><Check size={34} /></div>
            <div className="summary-card">
              <h3>Resumen</h3>
              <p><strong>Servicio:</strong> {servicio?.nombre}</p>
              <p><strong>Barbero:</strong> {barbero?.nombre}</p>
              <p><strong>Fecha:</strong> {fecha}</p>
              <p><strong>Hora:</strong> {hora}</p>
            </div>
            {enlaceWhatsApp && info.avisoAutomatico && (
              <p className="aviso-whatsapp" role="status">
                Ya avisamos a la barbería de tu reserva: no tenés que hacer nada más.
              </p>
            )}
            {enlaceWhatsApp && !info.avisoAutomatico && (
              <p className="aviso-whatsapp" role="status">
                {whatsappAbierto
                  ? 'Abrimos WhatsApp con los datos de tu reserva. Tocá «Enviar» para avisar a la barbería.'
                  : 'Último paso: avisá a la barbería por WhatsApp para que te confirme.'}
              </p>
            )}
            {enlaceWhatsApp && info.avisoAutomatico ? (
              <a className="enlace-boton" href={enlaceWhatsApp} target="_blank" rel="noopener noreferrer">
                ¿Querés escribirles igual? Abrir WhatsApp
              </a>
            ) : enlaceWhatsApp ? (
              <a className="btn-whatsapp enlace-boton" href={enlaceWhatsApp} target="_blank" rel="noopener noreferrer">
                <Send size={18} /> {whatsappAbierto ? 'Abrir WhatsApp de nuevo' : 'Avisar por WhatsApp'}
              </a>
            ) : (
              <p className="texto-suave">Te contactaremos para confirmar.</p>
            )}
            <button className="btn-secondary" style={{ marginTop: 12, width: '100%' }} onClick={() => window.location.reload()}>
              Hacer otra reserva
            </button>
          </section>
        ) : (
          <>
            <ol className="stepper" aria-label={`Paso ${paso} de 4`}>
              {['Servicio', 'Barbero', 'Horario', 'Datos'].map((nombre, i) => {
                const n = i + 1
                return (
                  <li key={nombre} className={n < paso ? 'hecho' : n === paso ? 'actual' : ''} aria-current={n === paso ? 'step' : undefined}>
                    <span className="step-dot">{n < paso ? <Check size={16} aria-hidden /> : n}</span>
                    {nombre}
                  </li>
                )
              })}
            </ol>

            {paso === 1 && (
              <section className="step-content animate-fade-in">
                <h2>Selecciona un servicio</h2>
                {info.servicios.length === 0 ? (
                  <p className="texto-suave">Esta barbería todavía no cargó servicios.</p>
                ) : (
                  <div className="services-grid">
                    {info.servicios.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        className={`service-card ${servicio?.id === s.id ? 'selected' : ''}`}
                        aria-pressed={servicio?.id === s.id}
                        onClick={() => setServicio(s)}
                      >
                        <h3>{s.nombre}</h3>
                        <p className="price">{s.precio}</p>
                        <p className="duration">{s.duracion}</p>
                      </button>
                    ))}
                  </div>
                )}
                <button className="btn-primary" disabled={!servicio} onClick={() => setPaso(2)}>Continuar</button>
              </section>
            )}

            {paso === 2 && (
              <section className="step-content animate-fade-in">
                <h2>¿Con quién te gustaría atenderte?</h2>
                {info.barberos.length === 0 ? (
                  <p className="texto-suave">Esta barbería todavía no cargó barberos.</p>
                ) : (
                  <div className="services-grid">
                    {info.barberos.map((b) => (
                      <button
                        type="button"
                        key={b.id}
                        className={`service-card ${barbero?.id === b.id ? 'selected' : ''}`}
                        aria-pressed={barbero?.id === b.id}
                        onClick={() => setBarbero(b)}
                      >
                        <Scissors size={32} className="icono-barbero" />
                        <h3>{b.nombre}</h3>
                        <p className="duration">{b.especialidad}</p>
                      </button>
                    ))}
                  </div>
                )}
                <div className="button-group">
                  <button className="btn-secondary" onClick={() => setPaso(1)}>Volver</button>
                  <button className="btn-primary" disabled={!barbero} onClick={() => setPaso(3)}>Continuar</button>
                </div>
              </section>
            )}

            {paso === 3 && (
              <section className="step-content animate-fade-in">
                <h2>Elige fecha y hora</h2>
                <div className="form-group">
                  <label htmlFor="fecha"><Calendar size={18} /> Fecha</label>
                  <input id="fecha" type="date" min={fechaHoy()} value={fecha} onChange={(e) => cambiarFecha(e.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor="hora"><Clock size={18} /> Hora</label>
                  <select id="hora" value={hora} disabled={!fecha} onChange={(e) => setHora(e.target.value)}>
                    <option value="">{fecha ? 'Seleccionar hora' : 'Primero elegí una fecha'}</option>
                    {horasLibres.map((h) => {
                      const ocupados = ocupacion.find((o) => o.hora === h.hora)?.cantidad ?? 0
                      return (
                        <option key={h.id} value={h.hora}>
                          {h.hora}{ocupados > 0 ? ` (${info.capacidad - ocupados} libres)` : ''}
                        </option>
                      )
                    })}
                  </select>
                  {fecha && horasLibres.length === 0 && <p className="texto-suave">No quedan horarios para ese día.</p>}
                </div>
                <div className="button-group">
                  <button className="btn-secondary" onClick={() => setPaso(2)}>Volver</button>
                  <button className="btn-primary" disabled={!fecha || !hora} onClick={() => setPaso(4)}>Continuar</button>
                </div>
              </section>
            )}

            {paso === 4 && (
              <section className="step-content animate-fade-in">
                <h2>Tus datos</h2>
                <div className="form-group">
                  <label htmlFor="nombre"><User size={18} /> Nombre completo</label>
                  <input id="nombre" type="text" autoComplete="name" placeholder="Ej: Juan Pérez" value={nombre} onChange={(e) => setNombre(e.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor="telefono"><Phone size={18} /> Teléfono de contacto</label>
                  <input id="telefono" type="tel" autoComplete="tel" placeholder="Ej: 099 123 456" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
                </div>
                <div className="summary-card">
                  <h3>Resumen de reserva</h3>
                  <p><strong>Negocio:</strong> {info.nombreNegocio}</p>
                  <p><strong>Servicio:</strong> {servicio?.nombre}</p>
                  <p><strong>Barbero:</strong> {barbero?.nombre}</p>
                  <p><strong>Fecha:</strong> {fecha}</p>
                  <p><strong>Hora:</strong> {hora}</p>
                </div>
                <div className="button-group">
                  <button className="btn-secondary" onClick={() => setPaso(3)}>Volver</button>
                  <button className="btn-whatsapp" disabled={enviando || nombre.trim().length < 3 || telefono.replace(/\D/g, '').length < 6} onClick={reservar}>
                    <Send size={18} /> {enviando ? 'Reservando…' : 'Confirmar reserva'}
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <p>
          &copy; {new Date().getFullYear()} {info.nombreNegocio} · <Link to="/acceso">Acceso administrador</Link>
        </p>
      </footer>
    </div>
  )
}
