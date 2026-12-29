interface DatosBienvenida {
  nombre: string
  slug: string
  adminEmail: string
  /** Origen de la app, por ejemplo https://reserva-whats-app.vercel.app */
  origen: string
}

/**
 * Texto para que el superadmin le escriba al dueño de una barbería nueva.
 * Nunca incluye la contraseña: se manda aparte, por otro canal.
 */
export function mensajeBienvenida({ nombre, slug, adminEmail, origen }: DatosBienvenida): string {
  return [
    `¡Hola! Ya está lista la cuenta de ${nombre} en Reserva App.`,
    '',
    `Para entrar a tu panel: ${origen}/acceso`,
    `Tu email: ${adminEmail}`,
    'La contraseña te la paso aparte.',
    '',
    'Primeros pasos:',
    '1) Cargá tus barberos.',
    '2) Revisá los servicios y los horarios.',
    '3) Poné tu número de WhatsApp en Configuración.',
    '',
    `Cuando esté todo listo, este es el enlace para tus clientes: ${origen}/b/${slug}`,
  ].join('\n')
}

/** Enlace que abre WhatsApp con el texto ya escrito; la persona elige el chat (no se guarda ningún teléfono). */
export function enlaceWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`
}
