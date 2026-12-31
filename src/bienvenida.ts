interface DatosBienvenida {
  nombre: string
  slug: string
  adminEmail: string
  /** Origen de la app, por ejemplo https://reserva-whats-app.vercel.app */
  origen: string
  /** Si hay una invitación, el mensaje trae su enlace para que el dueño elija su contraseña. */
  invitacion?: { enlace: string; expiraEn: string }
}

/**
 * Texto para que el superadmin le escriba al dueño de una barbería nueva.
 * Nunca incluye la contraseña. Con invitación trae el enlace para elegirla; sin invitación se pasa aparte.
 */
export function mensajeBienvenida({ nombre, slug, adminEmail, origen, invitacion }: DatosBienvenida): string {
  if (invitacion) {
    const vence = new Date(invitacion.expiraEn).toLocaleDateString('es-UY')
    return [
      `¡Hola! Ya está lista la cuenta de ${nombre} en Reserva App.`,
      '',
      `Para elegir tu contraseña y entrar a tu panel, abrí este enlace (sirve una sola vez y vence el ${vence}):`,
      invitacion.enlace,
      '',
      `Tu email: ${adminEmail}`,
      `Después, para entrar siempre: ${origen}/acceso`,
      '',
      'Primeros pasos:',
      '1) Cargá tus barberos.',
      '2) Revisá los servicios y los horarios.',
      '3) Poné tu número de WhatsApp en Configuración.',
      '',
      `Cuando esté todo listo, este es el enlace para tus clientes: ${origen}/b/${slug}`,
    ].join('\n')
  }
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
