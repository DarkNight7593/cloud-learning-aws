import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, GraduationCap, Presentation, ShieldCheck } from 'lucide-react'
import { enAWS, enviarDatos, roles, solicitar, type Perfil, type Rol } from './modelo'
import Campus from './Campus'

type Modo = 'login' | 'alumno'
const acciones = { login: 'Iniciar sesión', alumno: 'Crear cuenta de estudiante' }
const perfiles = [['alumno', GraduationCap], ['instructor', Presentation], ['admin', ShieldCheck]] as const

// Muestra el inicio de sesión y el registro de estudiantes.
export default function Acceso({ entrar }: { entrar: (usuario: Perfil) => void }) {
  const [modo, setModo] = useState<Modo>('login')
  const [orgs, setOrgs] = useState<{id:string; nombre:string}[]>([])
  const [tenant, setTenant] = useState(enAWS ? '' : 'udemy')
  const [error, setError] = useState('')
  const [esperando, setEsperando] = useState(false)
  // Carga las instituciones y selecciona la primera disponible en AWS.
  useEffect(() => {
    solicitar<typeof orgs>('/org/listar').then(lista => {
      setOrgs(lista)
      if (enAWS) {
        setTenant(lista[0]?.id || '')
        if (!lista.length) setError('El operador aún debe registrar la primera institución.')
      }
    }).catch(() => setError('No se pudo cargar la lista de instituciones.'))
  }, [])

  // Combina los datos del formulario con la institución y el perfil elegidos.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const campos = Object.fromEntries(new FormData(e.currentTarget))
    const rol = modo === 'login' ? campos.rol : 'alumno'
    iniciar({ ...campos, tenant_id: tenant, rol })
  }

  // Inicia sesión con una cuenta ficticia exclusiva de la demo local.
  function probar(rol: Rol) {
    if (enAWS) return
    const dni = { alumno: '10000001', instructor: '20000001', admin: '90000001' }[rol]
    iniciar({ tenant_id: tenant, rol, dni, password: 'CampusLocal!2026' })
  }

  // Registra al estudiante si corresponde y abre el portal de la cuenta autenticada.
  async function iniciar(datos: object) {
    setEsperando(true)
    setError('')
    try {
      if (modo === 'alumno') await enviarDatos('/usuario/crear', datos)
      entrar(await enviarDatos<Perfil>('/usuario/login', datos))
    } catch (err) {
      setError((err as Error).message)
      setEsperando(false)
    }
  }

  const alternativa = modo === 'login' ? 'alumno' : 'login'
  const ayudaLocal = modo === 'login'
    ? 'Elige tu institución y usa tu cuenta o un perfil de prueba.'
    : 'Demo local. Usa datos ficticios y una contraseña de prueba.'
  return <main className="acceso">
    <section className="bienvenida">
      <span className="rotulo">CAMPUS VIRTUAL</span>
      <h1>Tu aula en la nube</h1>
      <p>Explora cursos, organiza tus horarios y sigue tus inscripciones desde un mismo lugar.</p>
      <Campus/>
      <div className="tecnologias"><b>Proyecto universitario</b><span>AWS Lambda · DynamoDB · Elasticsearch</span></div>
    </section>
    <section className="entrada">
      <h2>{modo === 'login' ? 'Accede a tu campus' : acciones[modo]}</h2>
      <p>{enAWS ? 'Elige tu institución. Usa datos ficticios para este proyecto universitario.' : ayudaLocal}</p>
      <form key={modo} className="formulario" onSubmit={enviar}>
        <label>Institución<select aria-label="Institución" value={tenant} onChange={e => { setTenant(e.target.value); setError('') }}>
          {orgs.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select></label>
        {modo === 'login' && !enAWS && <div className="rapido">
          <p>Probar sin registrarse</p>
          <div>{perfiles.map(([rol, Icono]) => <button disabled={esperando} key={rol} type="button" onClick={() => probar(rol)}>
            <Icono size={22}/>{roles[rol]}</button>)}</div>
          <span>o con tu cuenta</span>
        </div>}
        {modo !== 'login' && <label>Nombre completo<input required name="full_name" maxLength={80}/></label>}
        <div className="par">
          <label>DNI<input inputMode="numeric" pattern="[0-9]{8}" required name="dni" autoComplete="username" placeholder="8 dígitos"/></label>
          {modo === 'login' && <label>Rol<select name="rol">{Object.entries(roles).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        </div>
        <label>Contraseña<input type="password" name="password" required minLength={10} maxLength={128}
          autoComplete={modo === 'login' ? 'current-password' : 'new-password'} placeholder="Mínimo 10 caracteres"/></label>
        {error && <p role="alert">{error}</p>}
        <button className="primario" disabled={esperando || (enAWS && !tenant)}>{acciones[modo]}<ArrowRight size={17}/></button>
      </form>
      <div className="alternativas">
        <button onClick={() => { setModo(alternativa); setError('') }}>{acciones[alternativa]}</button>
      </div>
    </section>
  </main>
}
