import { createContext, useContext } from 'react'

export interface ToastContextValue {
  exito: (mensaje: string) => void
  error: (mensaje: string) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>')
  return ctx
}
