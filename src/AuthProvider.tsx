import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { AuthContext } from './auth-context'
import type { Session } from './types'

const CLAVE = 'reserva.session'

function leerSesion(): Session | null {
  try {
    const raw = localStorage.getItem(CLAVE)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(leerSesion)

  const iniciarSesion = useCallback((s: Session) => {
    localStorage.setItem(CLAVE, JSON.stringify(s))
    setSession(s)
  }, [])

  const cerrarSesion = useCallback(() => {
    localStorage.removeItem(CLAVE)
    setSession(null)
  }, [])

  const value = useMemo(() => ({ session, iniciarSesion, cerrarSesion }), [session, iniciarSesion, cerrarSesion])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
