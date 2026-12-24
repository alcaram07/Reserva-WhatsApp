import type { BarberiaResumen } from './types'

/** Lo que le falta a una barbería para poder recibir reservas de clientes. Vacío = lista. */
export function pendientes(b: BarberiaResumen): string[] {
  const faltan: string[] = []
  if (b.barberos === 0) faltan.push('barberos')
  if (b.servicios === 0) faltan.push('servicios')
  if (b.horarios === 0) faltan.push('horarios')
  if (!b.whatsappConfigurado) faltan.push('WhatsApp')
  return faltan
}

/** Propone un slug a partir del nombre: sin tildes, en minúsculas y con guiones. */
export function slugificar(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}
