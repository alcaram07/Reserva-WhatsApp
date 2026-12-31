export interface Servicio {
  id: number
  nombre: string
  precio: string
  duracion: string
}

export interface Barbero {
  id: number
  nombre: string
  especialidad: string
}

export interface Horario {
  id: number
  hora: string
}

/** Todo lo que la página pública de una barbería necesita, en una sola respuesta. */
export interface BarberiaInfo {
  slug: string
  nombreNegocio: string
  whatsapp: string
  prefijo: string
  capacidad: number
  /** true: el servidor avisa solo a la barbería por WhatsApp; el cliente no necesita abrir WhatsApp. */
  avisoAutomatico?: boolean
  servicios: Servicio[]
  barberos: Barbero[]
  horarios: Horario[]
}

export interface Ocupacion {
  hora: string
  cantidad: number
}

export interface Reserva {
  id: number
  nombre: string
  telefono: string
  servicio: string
  barbero: string
  fecha: string
  hora: string
}

export interface ConfigAdmin {
  nombreNegocio: string
  whatsapp: string
  prefijo: string
  capacidad: number
  slug: string
}

export interface BarberiaResumen {
  id: number
  slug: string
  nombre: string
  activa: boolean
  fechaCreacion: string
  adminEmail: string | null
  reservas: number
  barberos: number
  servicios: number
  horarios: number
  whatsappConfigurado: boolean
  /** false mientras el dueño no eligió su contraseña (invitación sin aceptar). */
  duenioTienePassword: boolean
  /** Vencimiento de la invitación todavía utilizable, o null si no hay ninguna. */
  invitacionPendienteHasta: string | null
}

/** Invitación recién generada: el código solo se ve en este momento (en el servidor queda su hash). */
export interface InvitacionGenerada {
  token: string
  expiraEn: string
}

/** Lo que se muestra en la pantalla de la invitación antes de elegir la contraseña. */
export interface InvitacionInfo {
  email: string
  nombreNegocio: string | null
  expiraEn: string
}

export type Rol = 'admin' | 'superadmin'

export interface Session {
  token: string
  rol: Rol
  email: string
  slug: string | null
  nombreNegocio: string | null
  /** Solo cuando el superadmin está administrando una barbería: su propia sesión, para poder volver. */
  superToken?: string
  superEmail?: string
}

/** Respuesta de /api/auth/login y de /api/super/barberias/{id}/entrar. */
export interface LoginResponse {
  token: string
  rol: Rol
  email: string
  slug: string | null
  nombreNegocio: string | null
}
