import { useNavigate } from 'react-router-dom'
import { mensajeDeError, request } from './api'
import { useAuth } from './auth-context'
import { useToast } from './toast-context'
import type { LoginResponse } from './types'

/**
 * El superadmin pasa a administrar una barbería (token de admin de esa barbería, 2 h).
 * Su propia sesión queda guardada en `superToken` para poder volver con el banner amarillo.
 */
export function useEntrarComoAdmin() {
  const { session, iniciarSesion } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  return async function entrar(barberiaId: number) {
    if (!session) return
    try {
      const r = await request<LoginResponse>(`/api/super/barberias/${barberiaId}/entrar`, { method: 'POST', token: session.token })
      iniciarSesion({
        token: r.token, rol: r.rol, email: r.email, slug: r.slug, nombreNegocio: r.nombreNegocio,
        superToken: session.token, superEmail: session.email,
      })
      navigate('/admin')
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }
}
