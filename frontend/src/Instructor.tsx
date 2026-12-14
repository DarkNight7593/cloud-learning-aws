import { useEffect, useState } from 'react'
import { BookOpen, CalendarDays, Plus, UsersRound } from 'lucide-react'
import { Editor, type Edicion } from './Editor'
import Detalle from './Detalle'
import { enviarDatos, solicitar, titulo, type Catalogo, type Curso } from './modelo'
import './gestion.css'

const sections = { Cursos: BookOpen, Horarios: CalendarDays, Estudiantes: UsersRound }

// Reúne los cursos, horarios y estudiantes a cargo del instructor.
export default function Instructor() {
  const [courses, setCourses] = useState<Curso[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('Cursos')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [editing, edit] = useState<Edicion>()
  const [detail, show] = useState<Curso>()
  const [revision, reload] = useState(0)
  const [filter, search] = useState('')
  // Consulta los cursos del instructor al entrar y después de cada cambio.
  useEffect(() => {
    const controller = new AbortController()
    solicitar<Catalogo>('/curso/listar', { signal: controller.signal }).then(r => {
      setCourses(r.cursos)
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [revision])

  // Cierra el editor o el detalle, muestra la confirmación y actualiza la lista.
  function saved(text: string) {
    edit(undefined)
    show(undefined)
    setMessage(text)
    setError('')
    reload(n => n + 1)
  }

  // Pide confirmación antes de eliminar un curso o uno de sus turnos.
  async function remove(c: Curso, horario_id?: string) {
    if (!window.confirm('¿Eliminar ' + (horario_id ? 'el horario de ' : '') + titulo(c) + '?')) return
    try {
      const endpoint = horario_id ? '/horario/eliminar' : '/curso/eliminar'
      await enviarDatos(endpoint, { curso_id: c.curso_id, horario_id }, 'DELETE')
      saved(horario_id ? 'Horario eliminado.' : 'Curso eliminado.')
    } catch(e) { setError((e as Error).message) }
  }

  const inscripciones = courses.reduce((n, c) => n + c.matriculas.length, 0)
  const horarios = courses.reduce((n, c) => n + c.horarios.length, 0)
  const visible = courses.filter(c => c.nombre.toLowerCase().includes(filter.toLowerCase()))
  return <>
    <nav aria-label="Docencia">
      {Object.entries(sections).map(([name, Icon]) =>
        <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
          <Icon size={17}/>{name}
        </button>)}
    </nav>
    <main className="gestion">
      <section className="cabecera">
        <div><span className="rotulo">DOCENCIA</span><h1>{view === 'Cursos' ? 'Cursos a mi cargo' : view}</h1>
          <p>{courses.length} cursos · {horarios} horarios · {inscripciones} {inscripciones === 1 ? 'inscripción' : 'inscripciones'}</p></div>
        <button className="primario" onClick={() => edit({})}><Plus size={18}/>Crear curso</button>
      </section>
      <input className="filtrar" placeholder="Buscar entre mis cursos" aria-label="Buscar entre mis cursos" value={filter} onChange={e => search(e.target.value)}/>
      {message && <p className="aviso" role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!visible.length && <p>{loading ? 'Consultando cursos…' : 'No hay cursos para mostrar.'}</p>}
      <section className="registro">{visible.map(c => <section className="linea" key={c.curso_id}>
        <div><h2>{titulo(c)}</h2><small>{c.inicio} — {c.fin}</small></div>
        {view === 'Cursos' && <>
          <div>{c.horarios.length} horarios · {c.matriculas.length} {c.matriculas.length === 1 ? 'inscrito' : 'inscritos'}</div>
          <button onClick={() => edit({curso:c})}>Editar curso</button>
          {!c.horarios.length && <button onClick={() => remove(c)}>Eliminar</button>}
        </>}
        {view === 'Horarios' && <div>{c.horarios.map(h => <p key={h.horario_id}>{h.dias.join(' · ')} {h.inicio_hora}–{h.fin_hora}
          {' '}<button onClick={() => remove(c,h.horario_id)}>Eliminar</button></p>)}</div>}
        {view === 'Estudiantes' ? <div>{c.matriculas.map((m,i) => <p key={i}>{m.alumno_nombre} · {c.horarios.find(h => h.horario_id === m.horario_id)?.inicio_hora}</p>)}
          {!c.matriculas.length && 'Sin inscripciones'}</div> : <button onClick={() => edit({curso:c, turno:true})}>Añadir horario</button>}
        <button onClick={() => show(c)}>Ver detalle →</button>
      </section>)}</section>
      {editing && <Editor {...editing} cerrar={() => edit(undefined)} guardar={saved}/>}
      {detail && <Detalle curso={detail} rol="instructor" cerrar={() => show(undefined)} guardar={saved}/>}
    </main>
  </>
}
