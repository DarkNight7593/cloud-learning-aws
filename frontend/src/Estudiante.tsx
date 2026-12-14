import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpDown, BookOpen, ShoppingBag, CheckCircle2, ChevronDown, Clock3, Compass, LayoutGrid, Search, SearchX, UserRound, X } from 'lucide-react'
import { categoria, enAWS, enviarDatos, precio, solicitar, titulo, type Catalogo, type Curso } from './modelo'
import Panel from './Panel'
import Detalle from './Detalle'
import Campus from './Campus'
import Portada from './Portada'

const opciones = ['Relevancia', 'Menor precio', 'Mayor precio', 'Nombre A–Z']

// Devuelve los filtros de categorías disponibles en los catálogos de ejemplo.
function categoriasLocales(org: string) {
  if (enAWS) return []
  if (org === 'udemy') return ['Programación', 'Datos e IA', 'Cloud y DevOps', 'Negocios y diseño']
  if (org === 'cursarplus') return ['Matemáticas', 'Cálculo', 'Estadística', 'Geometría']
  return []
}

// Organiza la búsqueda de cursos, el carrito y las inscripciones del estudiante.
export default function Estudiante({ org }: { org: string }) {
  const [carrito, abrir] = useState(false)
  const [procesando, procesar] = useState(false)
  const [maximo, fijar] = useState('')
  const [desde, fecha] = useState('')
  const [reservas, listar] = useState<Curso[]>([])
  const [fallo, alertar] = useState('')
  const [catalogo, setCatalogo] = useState<Catalogo>()
  const [consulta, setConsulta] = useState('')
  const [filtro, setFiltro] = useState('Todos')
  const [orden, setOrden] = useState(0)
  const [propios, setPropios] = useState(false)
  const [seleccion, setSeleccion] = useState('')
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const [version, actualizar] = useState(0)
  const [cargando, setCargando] = useState(true)
  const buscador = useRef<HTMLInputElement>(null)

  // Consulta las reservas pendientes y abre el carrito con los datos actuales.
  async function abrirCarrito() {
    alertar('')
    try {
      const todos = await solicitar<Catalogo>('/curso/listar')
      listar(todos.cursos.filter(c => c.matriculas[0]?.estado === 'reservado'))
      abrir(true)
    } catch (e) { setError((e as Error).message) }
  }

  // Confirma las reservas una a una y actualiza la lista de cursos del estudiante.
  async function confirmar() {
    procesar(true)
    try {
      for (const curso of reservas) {
        await enviarDatos('/compra/comprar', {
          curso_id: curso.curso_id, horario_id: curso.matriculas[0].horario_id, estado: 'inscrito'
        })
        // Si falla el siguiente curso, solo quedan las reservas pendientes.
        listar(prev => prev.filter(c => c !== curso))
      }
      abrir(false)
      cambiarVista(true)
      setAviso('Inscripciones confirmadas.')
    } catch (e) { alertar((e as Error).message) }
    finally { procesar(false); actualizar(v => v+1) }
  }

  // Espera una pausa al escribir y cancela las búsquedas que ya no corresponden al texto.
  useEffect(() => {
    const controller = new AbortController()
    // La primera carga es inmediata. Las búsquedas esperan 220 ms.
    const timer = setTimeout(async () => {
      setCargando(true)
      setError('')
      try {
        const datos = await solicitar<Catalogo>('/curso/listar?q=' + encodeURIComponent(consulta), { signal: controller.signal })
        if (!controller.signal.aborted) setCatalogo(datos)
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message)
      } finally {
        if (!controller.signal.aborted) setCargando(false)
      }
    }, consulta ? 220 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [consulta, version])

  // Activa el atajo de búsqueda mientras la pantalla del estudiante está abierta.
  useEffect(() => {
    // Lleva el foco al buscador al pulsar / si no hay un diálogo abierto.
    function enfocar(e: KeyboardEvent) {
      if (e.key === '/' && e.target !== buscador.current && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        buscador.current?.focus()
      }
    }
    window.addEventListener('keydown', enfocar)
    return () => window.removeEventListener('keydown', enfocar)
  }, [])

  const cursos = catalogo?.cursos ?? []
  const detalle = cursos.find(c => c.curso_id === seleccion)
  const categorias = categoriasLocales(org)
  if (cursos.some(c => categoria(c) === 'Institucional') || filtro === 'Institucional') {
    categorias.push('Institucional')
  }

  // Filtra los cursos por matrícula, precio máximo, fecha de inicio y categoría.
  const visibles = cursos.filter(curso => {
    if (propios && !curso.matriculas.length) return false
    if (maximo && curso.precio > Number(maximo)) return false
    if (desde && curso.inicio < desde) return false
    return filtro === 'Todos' || categoria(curso) === filtro
  })
  if (orden === 1) visibles.sort((a, b) => a.precio - b.precio)
  if (orden === 2) visibles.sort((a, b) => b.precio - a.precio)
  if (orden === 3) visibles.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  // Oculta el aviso después de seis segundos y cancela el temporizador si cambia.
  useEffect(() => {
    if (!aviso) return
    const timer = setTimeout(() => setAviso(''), 6000)
    return () => clearTimeout(timer)
  }, [aviso])

  // Indica si la consulta falló, sigue en curso o ya tiene resultados.
  function resumenResultados() {
    if (error) return 'Catálogo no disponible'
    if (cargando) return 'Buscando cursos…'
    return visibles.length === 1 ? '1 curso' : visibles.length + ' cursos'
  }

  // Explica por qué la vista actual no muestra cursos.
  function mensajeVacio() {
    if (propios && !consulta && filtro === 'Todos') return 'Aún no reservaste un curso'
    if (!cursos.length && !consulta) return 'Aún no hay cursos publicados'
    return 'No encontramos cursos con esos filtros'
  }

  // Alterna entre el catálogo y los cursos propios y restablece los filtros.
  function cambiarVista(misCursos: boolean) {
    fijar(''); fecha('')
    setPropios(misCursos)
    setFiltro('Todos')
    setConsulta('')
    setAviso('')
  }

  const tituloPagina = propios ? 'Mis cursos' : 'Catálogo de cursos'
  const intro = propios ? 'Revisa tus horarios y confirma las reservas pendientes.'
    : 'Encuentra tu próximo curso y reserva el horario que mejor te vaya.'
  return <>
    <nav aria-label="Secciones">
      <button aria-pressed={!propios} onClick={() => cambiarVista(false)}><Compass size={18}/>Explorar</button>
      <button aria-pressed={propios} onClick={() => cambiarVista(true)}><BookOpen size={18}/>Mis cursos</button>
      <button onClick={abrirCarrito}><ShoppingBag size={18}/>Carrito</button>
    </nav>
    {carrito && <Panel titulo="Tu carrito" cerrar={() => abrir(false)}>
      {!reservas.length && <p>No tienes reservas pendientes.</p>}
      {reservas.map(c => <div className="fila" key={c.curso_id}>
        <button disabled={procesando} onClick={() => { abrir(false); cambiarVista(true); setSeleccion(c.curso_id) }}>{titulo(c)}</button>
        <b>{precio(c)}</b>
      </div>)}
      {!!reservas.length && <>
        <p>Total · S/ {reservas.reduce((total,c) => total+c.precio,0).toFixed(2)}</p>
        <button className="primario" disabled={procesando} onClick={confirmar}>Confirmar inscripciones</button>
        <p className="nota">Simulación académica sin cobros.</p>
      </>}
      {fallo && <p role="alert">{fallo}</p>}
    </Panel>}
    <main>
      <section className="hero">
        <Campus/>
        <div className="texto">
          <h1>{tituloPagina}</h1>
          <p>{intro}</p>
          <label className="busqueda"><Search size={21}/>
            <input ref={buscador} type="text" maxLength={100} aria-label="Buscar cursos" placeholder="Buscar por curso o tema…" value={consulta} onChange={e => setConsulta(e.target.value)}/>
            {consulta ? <button aria-label="Borrar búsqueda" onClick={() => setConsulta('')}><X size={18}/></button> : <kbd>/</kbd>}
          </label>
        </div>
      </section>
      <details className="limites"><summary>Filtrar por precio y fecha</summary>
        <label>Precio máximo (S/) <input type="number" min="0" value={maximo} onChange={e => fijar(e.target.value)}/></label>
        <label>Inicio desde <input type="date" value={desde} onChange={e => fecha(e.target.value)}/></label>
      </details>
      <div className="filtros">
        {['Todos', ...categorias].map(op => <button key={op} aria-pressed={op === filtro} onClick={() => setFiltro(op)}>
          {op === 'Todos' && <LayoutGrid size={16}/>}{op}</button>)}
      </div>
      {aviso && <div className="aviso" role="status"><CheckCircle2 size={18}/>{aviso}
        <button aria-label="Ocultar aviso" onClick={() => setAviso('')}><X size={18}/></button></div>}
      <div className="fila resultados">
        <h2 aria-live="polite">{resumenResultados()}</h2>
        <label className="selector orden"><ArrowUpDown size={16}/>{opciones[orden]}<ChevronDown size={15}/>
          <select aria-label="Ordenar cursos" value={orden} onChange={e => setOrden(Number(e.target.value))}>
            {opciones.map((t,i) => <option key={t} value={i}>{t}</option>)}
          </select>
        </label>
      </div>
      {error ? <div role="alert" className="vacio">{error}<button className="primario" onClick={() => actualizar(version + 1)}>Reintentar</button></div>
        : !visibles.length && !cargando ? <div className="vacio"><SearchX size={36}/>
          <h2>{mensajeVacio()}</h2>
          <button className="primario" onClick={() => cambiarVista(false)}>Ver catálogo completo</button>
        </div> : <section className="cursos" aria-label="Cursos disponibles" aria-busy={cargando}>
          {visibles.map(c => {
            const matricula = c.matriculas[0]
            const turno = c.horarios.find(h => h.horario_id === matricula?.horario_id)
            return <article key={c.curso_id}>
              <Portada curso={c}/>
              <div className="cuerpo">
                <h3>{titulo(c)}</h3>
                <div className="info"><UserRound size={16}/>{c.instructor_nombre}<span>·</span><Clock3 size={15}/>{c.horarios.length} {c.horarios.length === 1 ? 'horario' : 'horarios'}</div>
                {matricula && <p className="estado">{matricula.estado === 'reservado' ? 'Reservado' : 'Inscrito'} · {turno?.dias.join(' y ')} {turno?.inicio_hora}</p>}
                <div className="fila pie">
                  <strong>{precio(c)}</strong>
                  <button aria-label={'Ver curso ' + titulo(c)} onClick={() => setSeleccion(c.curso_id)}>
                    Ver curso<ArrowRight size={17}/>
                  </button>
                </div>
              </div>
            </article>
          })}
        </section>}
      {detalle && <Detalle curso={detalle} rol="alumno" cerrar={() => setSeleccion('')}
        guardar={mensaje => { setAviso(mensaje); setSeleccion(''); actualizar(version + 1) }}/>}
      <footer>Cloud Learning · {enAWS ? 'Campus universitario en AWS' : 'Demo universitaria local · Catálogo de 2025'}</footer>
    </main>
  </>
}
