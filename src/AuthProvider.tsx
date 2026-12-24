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

  const volverASuperadmin = useCallback(() => {
    setSession((actual) => {
      if (!actual?.superToken || !actual.superEmail) return actual
      const s: Session = { token: actual.superToken, rol: 'superadmin', email: actual.superEmail, slug: null, nombreNegocio: null }
      localStorage.setItem(CLAVE, JSON.stringify(s))
      return s
    })
  }, [])

  const value = useMemo(
    () => ({ session, iniciarSesion, cerrarSesion, volverASuperadmin }),
    [session, iniciarSesion, cerrarSesion, volverASuperadmin],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
