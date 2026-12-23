import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { ToastContext } from './toast-context'

interface Toast {
  id: number
  tipo: 'exito' | 'error'
  mensaje: string
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const siguienteId = useRef(1)

  const mostrar = useCallback((tipo: Toast['tipo'], mensaje: string) => {
    const id = siguienteId.current++
    setToasts((t) => [...t, { id, tipo, mensaje }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tipo === 'error' ? 6000 : 3500)
  }, [])

  const value = useMemo(
    () => ({ exito: (m: string) => mostrar('exito', m), error: (m: string) => mostrar('error', m) }),
    [mostrar],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tipo}`}>
            {t.mensaje}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
