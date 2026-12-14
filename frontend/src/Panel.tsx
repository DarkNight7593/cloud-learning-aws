import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export default function Panel({ titulo, cerrar, children, ancho = false }: {
  titulo: string; cerrar: () => void; children: ReactNode; ancho?: boolean
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const nodo = dialogo.current!
    // El diálogo nativo gestiona el foco y la tecla Escape.
    nodo.showModal()
    return () => nodo.close()
  }, [])
  return <dialog ref={dialogo} onCancel={cerrar} aria-labelledby="titulo-panel" className={ancho ? 'ancho' : ''}
    onClick={e => { if (e.target === e.currentTarget) cerrar() }}>
    <div className="detalle">
      <div className="fila"><h2 id="titulo-panel">{titulo}</h2>
        <button className="icono" aria-label="Cerrar" onClick={cerrar}><X/></button></div>
      {children}
    </div>
  </dialog>
}
