import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './auth-context'
import type { Rol } from './types'

/**
 * Guardián de las pantallas privadas. Hay un solo login (/acceso):
 * - sin sesión → /acceso, recordando a dónde se quería ir;
 * - con otro rol → al inicio de su propio rol (un dueño, incluso con la sesión suplantada por el superadmin, va a /admin).
 */
export function RutaProtegida({ rol, children }: { rol: Rol; children: ReactNode }) {
  const { session } = useAuth()
  const location = useLocation()

  if (!session) return <Navigate to="/acceso" replace state={{ desde: location.pathname }} />
  if (session.rol !== rol) return <Navigate to={session.rol === 'superadmin' ? '/super' : '/admin'} replace />
  return <>{children}</>
}
