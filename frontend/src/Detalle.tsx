import { enAWS } from './modelo'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, Clock3, X } from 'lucide-react'
import { precio, solicitar, titulo, type Curso, type Rol } from './modelo'

type Props = {
  curso: Curso
  rol: Rol
  cerrar: () => void
  guardar: (aviso: string) => void
}

export default function Detalle({ curso, rol, cerrar, guardar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const matricula = rol === 'alumno' ? curso.matriculas[0] : undefined
  const [turno, setTurno] = useState(curso.horarios.find(h => h.horario_id === matricula?.horario_id) ?? curso.horarios[0])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const elemento = dialogo.current!
    elemento.showModal()
    return () => elemento.close()
  }, [])

  async function enviar(accion: 'reservado' | 'inscrito' | 'cancelado' | 'editado') {
    const editar = accion === 'editado'
    const mensaje = {
      reservado: 'Reserva guardada. Puedes confirmar tu inscripción en Mis cursos.',
      inscrito: 'Inscripción confirmada. Tu horario está en Mis cursos.',
      cancelado: 'Reserva cancelada.',
      editado: 'Horario actualizado para el curso y sus alumnos.'
    }
    setEnviando(true)
    setError('')
    try {
      await solicitar(editar ? '/horario/modificar' : '/compra/comprar', {
        method: editar ? 'PUT' : 'POST',
        body: JSON.stringify({ curso_id: curso.curso_id, ...(editar ? turno : { estado: accion, horario_id: turno.horario_id }) })
      })
      guardar(mensaje[accion])
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  return <dialog ref={dialogo} aria-labelledby="curso" onCancel={cerrar}
    onClick={e => { if (e.target === e.currentTarget) cerrar() }}>
    <div className="detalle">
      <div className="fila">
        <span className="etiqueta">Edición {curso.inicio.slice(0, 4)}{!enAWS && ' · Demo local'}</span>
        <button className="icono" aria-label="Cerrar" onClick={cerrar}><X/></button>
      </div>
      <h2 id="curso">{titulo(curso)}</h2>
      <p>{curso.descripcion}</p>
      <div className="info"><CalendarDays size={17}/>{curso.inicio} al {curso.fin} · {curso.instructor_nombre}</div>
      <details>
        <summary>Contenido del curso</summary>
        <ul>{curso.informacion.modulos.map(modulo => <li key={modulo}>{modulo}</li>)}</ul>
        {curso.informacion.silabo && <p style={{ whiteSpace: 'pre-line' }}>{curso.informacion.silabo}</p>}
      </details>
      {!curso.horarios.length && <p>Aún no hay turnos. Añade un horario para que aparezca en el catálogo.</p>}
      {!!curso.horarios.length && <fieldset disabled={enviando || !!matricula}>
        <legend><Clock3 size={18}/>{matricula ? 'Tu horario' : rol === 'admin' ? 'Horarios' : 'Elige un horario'}</legend>
        {curso.horarios.filter(h => !matricula || h.horario_id === turno.horario_id).map(h =>
          <label className="turno" key={h.horario_id}>
            {rol !== 'admin' && <input type="radio" name="turno" checked={h.horario_id === turno.horario_id} onChange={() => setTurno(h)} />}
            <span>{h.dias.join(' y ')}</span>
            <b>{h.inicio_hora} – {h.fin_hora}</b>
          </label>)}
      </fieldset>}
      {rol === 'instructor' && turno && <div className="tiempos">
        <label>Inicio<input type="time" value={turno.inicio_hora} onChange={e => setTurno({...turno, inicio_hora: e.target.value})}/></label>
        <label>Fin<input type="time" value={turno.fin_hora} onChange={e => setTurno({...turno, fin_hora: e.target.value})}/></label>
      </div>}
      {rol !== 'alumno' && <section>
        <h3>Alumnos del curso</h3>
        {!curso.matriculas.length && <p>Aún no hay inscripciones.</p>}
        {curso.matriculas.map(m => <p key={curso.matriculas.indexOf(m)}>{m.alumno_nombre} · {m.estado === 'inscrito' ? 'Inscripción confirmada' : 'Reserva pendiente'} · {curso.horarios.find(t => t.horario_id === m.horario_id)?.dias.join(' y ')}</p>)}
      </section>}
      {error && <p role="alert">{error}</p>}
      {rol === 'alumno' && <p className="nota">Simulación académica. No se realizará ningún cobro.</p>}
      <div className="fila acciones">
        <strong>{precio(curso)}</strong>
        {rol === 'alumno' && (matricula?.estado === 'inscrito' ? <b className="estado"><Check size={16}/> Inscrito</b> :
          matricula ? <>
            <button className="cancelar" disabled={enviando} onClick={() => enviar('cancelado')}>Cancelar reserva</button>
            <button className="primario" disabled={enviando} onClick={() => enviar('inscrito')}>Confirmar inscripción</button>
          </> : <button className="primario" disabled={enviando} onClick={() => enviar('reservado')}>Reservar curso</button>)}
        {rol === 'instructor' && turno && <button className="primario" disabled={enviando} onClick={() => enviar('editado')}>Guardar horario</button>}
      </div>
    </div>
  </dialog>
}
