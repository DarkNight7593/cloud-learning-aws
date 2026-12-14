import { useEffect, useState, type FormEvent } from 'react'
import { Building2, Library, UsersRound } from 'lucide-react'
import { Usuarios } from './Gestion'
import Detalle from './Detalle'
import { enviarDatos, roles, solicitar, titulo, type Catalogo, type Curso, type Persona } from './modelo'
import './gestion.css'

const sections = { Resumen: Library, Usuarios: UsersRound, Organización: Building2 }

// Muestra los indicadores, usuarios y cursos de la institución.
export default function Admin() {
  const [people, setPeople] = useState<Persona[]>([])
  const [courses, load] = useState<Curso[]>([])
  const [name, rename] = useState('')
  const [view, change] = useState('Resumen')
  const [error, fail] = useState('')
  const [text, filter] = useState('')
  const [detail, show] = useState<Curso>()
  const [notice, notify] = useState('')

  // Consulta en paralelo los usuarios, el catálogo y los datos de la institución.
  useEffect(() => {
    Promise.all([
      enviarDatos<Persona[]>('/usuario/listar'),
      solicitar<Catalogo>('/curso/listar'),
      solicitar<{ nombre: string }>('/org/buscar')
    ]).then(([users, catalog, org]) => {
      setPeople(users)
      load(catalog.cursos)
      rename(org.nombre)
    }).catch(e => fail(e.message))
  }, [])

  // Guarda el nombre de la institución y muestra el valor confirmado por la API.
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      const org = await enviarDatos<{ nombre: string }>('/org/modi', { nombre: name }, 'PUT')
      rename(org.nombre)
      fail('')
      notify('Organización actualizada.')
    } catch(e) { fail((e as Error).message) }
  }

  // Cambia de sección y limpia el filtro y el aviso anteriores.
  function selectSection(label: string) {
    change(label)
    filter('')
    notify('')
  }

  const metrics = {
    Estudiantes: people.filter(p => p.rol === 'alumno').length,
    Instructores: people.filter(p => p.rol === 'instructor').length,
    Cursos: courses.length,
    Inscripciones: courses.reduce((total, curso) => total + curso.matriculas.length, 0)
  }
  // Busca el texto escrito sin distinguir entre mayúsculas y minúsculas.
  const match = (value: string) => value.toLowerCase().includes(text.toLowerCase())
  const users = people.filter(p => match(p.full_name + ' ' + roles[p.rol]))
  const catalog = courses.filter(c => match(c.nombre + ' ' + c.instructor_nombre))

  return <>
    <nav aria-label="Administración">
      {Object.entries(sections).map(([label, Icon]) =>
        <button key={label} aria-pressed={view === label} onClick={() => selectSection(label)}>
          <Icon size={16}/>{label}
        </button>)}
    </nav>
    <main className="gestion">
      <section className="cabecera institucion">
        <div><span className="rotulo">ADMINISTRACIÓN</span><h1>{view === 'Resumen' ? 'Resumen institucional' : view}</h1><p>{name}</p></div>
        <Usuarios usuarios={people} alCrear={persona => setPeople(actuales => [...actuales, persona])}/>
      </section>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {view === 'Resumen' && <><div className="indicadores">{Object.entries(metrics).map(([k,v]) => <div key={k}>{k}<b>{v}</b></div>)}</div>
        <h2>Oferta académica</h2></>}
      {view === 'Organización' ? <form className="formulario" onSubmit={update}>
        <label>Nombre de la institución<input required maxLength={80} value={name} onChange={e => rename(e.target.value)}/></label>
        <button className="primario">Guardar cambios</button>
      </form> : <>
        <input className="filtrar" type="search" placeholder={view === 'Usuarios' ? 'Nombre o perfil' : 'Curso o instructor'} aria-label="Buscar" value={text} onChange={e => filter(e.target.value)}/>
        <section className="registro">{view === 'Usuarios'
          ? users.map(p => <section className="linea" key={p.rol+p.dni}><div><h2>{p.full_name}</h2></div>{roles[p.rol]}</section>)
          : catalog.map(c => <section className="linea" key={c.curso_id}>
              <div><h2>{titulo(c)}</h2><small>{c.instructor_nombre}</small></div>
              {c.matriculas.length} {c.matriculas.length === 1 ? 'inscrito' : 'inscritos'} · {c.horarios.length} turnos
              <button onClick={() => show(c)}>Ver inscripciones →</button>
            </section>)}</section>
      </>}
      {detail && <Detalle curso={detail} rol="admin" cerrar={() => show(undefined)} guardar={() => show(undefined)}/>}
    </main>
  </>
}
