import { Copy } from 'lucide-react'
import { useToast } from './toast-context'

/** Una URL con un botón para copiarla al portapapeles. */
export function EnlaceCopiable({ url, etiqueta }: { url: string; etiqueta: string }) {
  const toast = useToast()

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url)
      toast.exito('Enlace copiado')
    } catch {
      toast.error('No se pudo copiar. Seleccionalo y copialo a mano.')
    }
  }

  return (
    <span className="enlace-copiable">
      <a href={url}>{url}</a>
      <button type="button" className="btn-icon" onClick={() => void copiar()} aria-label={`Copiar ${etiqueta}`}><Copy size={16} /> Copiar</button>
    </span>
  )
}
