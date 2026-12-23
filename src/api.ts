// En desarrollo se usa el backend local; en producción VITE_API_URL es obligatoria
// (ya no hay una URL de respaldo escrita en el código que mezcle datos entre despliegues).
const envUrl = import.meta.env.VITE_API_URL as string | undefined
export const API_URL = (envUrl || (import.meta.env.DEV ? 'http://localhost:5000' : '')).replace(/\/$/, '')

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface Opciones {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  token?: string | null
}

export async function request<T>(path: string, { method = 'GET', body, token }: Opciones = {}): Promise<T> {
  if (!API_URL) throw new ApiError(0, 'Falta configurar VITE_API_URL en el despliegue del frontend.')

  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. Probá de nuevo en unos segundos.')
  }

  if (res.status === 429) throw new ApiError(429, 'Demasiados intentos. Esperá un minuto y probá de nuevo.')

  const texto = await res.text()
  let data: unknown = null
  if (texto) {
    try {
      data = JSON.parse(texto)
    } catch {
      data = null
    }
  }

  if (!res.ok) {
    const mensaje = (data as { error?: string } | null)?.error
    throw new ApiError(res.status, mensaje ?? `Error del servidor (${res.status}).`)
  }
  return data as T
}

export function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado.'
}

/** Fecha local en formato aaaa-mm-dd (la que entiende <input type="date"> y la API). */
export function fechaHoy(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
