import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

// Presenta contenido en un diálogo reutilizable con título y botón de cierre.
export default function Panel({ titulo, cerrar, children, ancho = false }: {
  titulo: string; cerrar: () => void; children: ReactNode; ancho?: boolean
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  // Abre el diálogo nativo para que el navegador gestione el foco y la tecla Escape.
  useEffect(() => {
    const nodo = dialogo.current!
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
