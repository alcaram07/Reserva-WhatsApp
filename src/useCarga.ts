import { useEffect, useState } from 'react'
import { ApiError, mensajeDeError, request } from './api'
import { useAuth } from './auth-context'

/**
 * Carga un recurso autenticado. Si el servidor responde 401/403 (token vencido, barbería desactivada)
 * cierra la sesión para volver al login. `recargar()` vuelve a pedirlo.
 */
export function useCarga<T>(path: string) {
  const { session, cerrarSesion } = useAuth()
  const token = session?.token ?? null
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelado = false
    request<T>(path, { token })
      .then((d) => {
        if (cancelado) return
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => {
        if (cancelado) return
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) cerrarSesion()
        else setError(mensajeDeError(e))
      })
    return () => {
      cancelado = true
    }
  }, [path, token, version, cerrarSesion])

  return { data, error, recargar: () => setVersion((v) => v + 1) }
}
