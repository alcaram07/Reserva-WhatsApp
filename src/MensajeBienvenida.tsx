import { Copy, MessageCircle } from 'lucide-react'
import { enlaceWhatsApp, mensajeBienvenida } from './bienvenida'
import { useToast } from './toast-context'

interface Props {
  nombre: string
  slug: string
  adminEmail: string
  /** Enlace de invitación recién generado: con él el dueño elige su contraseña, sin que nadie se la pase. */
  invitacion?: { enlace: string; expiraEn: string }
}

/** Mensaje de bienvenida para pegar en WhatsApp: le dice al dueño dónde entrar y qué hacer primero. */
export function MensajeBienvenida({ nombre, slug, adminEmail, invitacion }: Props) {
  const toast = useToast()
  const texto = mensajeBienvenida({ nombre, slug, adminEmail, origen: window.location.origin, invitacion })

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      toast.exito('Mensaje copiado')
    } catch {
      toast.error('No se pudo copiar. Seleccioná el texto y copialo a mano.')
    }
  }

  return (
    <div className="mensaje-bienvenida">
      <label htmlFor={`bienvenida-${slug}`} className="texto-suave">
        {invitacion
          ? 'Mensaje para el dueño. Trae su enlace personal para elegir la contraseña: mandáselo solo a él.'
          : 'Mensaje para el dueño (no incluye la contraseña: pasásela aparte, por un canal seguro)'}
      </label>
      <textarea id={`bienvenida-${slug}`} readOnly rows={invitacion ? 14 : 11} value={texto} />
      <div className="acciones">
        <button type="button" className="btn-primary btn-auto" onClick={() => void copiar()}><Copy size={16} /> Copiar mensaje</button>
        <a className="nav-link" href={enlaceWhatsApp(texto)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Enviar por WhatsApp</a>
      </div>
    </div>
  )
}
