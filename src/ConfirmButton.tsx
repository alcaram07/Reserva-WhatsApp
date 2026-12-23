import { useEffect, useState, type ReactNode } from 'react'

interface Props {
  onConfirm: () => void
  children: ReactNode
  label: string
  className?: string
}

/** Botón destructivo en dos pasos (reemplaza a window.confirm): el primer clic lo arma, el segundo confirma. */
export function ConfirmButton({ onConfirm, children, label, className = 'btn-icon' }: Props) {
  const [armado, setArmado] = useState(false)

  useEffect(() => {
    if (!armado) return
    const t = setTimeout(() => setArmado(false), 3000)
    return () => clearTimeout(t)
  }, [armado])

  return (
    <button
      type="button"
      className={`${className} ${armado ? 'armado' : ''}`}
      aria-label={armado ? `Confirmar: ${label}` : label}
      title={label}
      onClick={() => {
        if (armado) {
          setArmado(false)
          onConfirm()
        } else {
          setArmado(true)
        }
      }}
    >
      {armado ? '¿Seguro?' : children}
    </button>
  )
}
