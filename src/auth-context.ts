import { createContext, useContext } from 'react'
import type { Session } from './types'

export interface AuthContextValue {
  session: Session | null
  iniciarSesion: (s: Session) => void
  cerrarSesion: () => void
  /** Si el superadmin está dentro de una barbería, restaura su sesión de superadmin. */
  volverASuperadmin: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
