import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, GraduationCap, Presentation, ShieldCheck } from 'lucide-react'
import { enAWS, roles, solicitar, type Perfil, type Rol } from './modelo'
import Campus from './Campus'

type Modo = 'login' | 'alumno'
const acciones = { login: 'Iniciar sesión', alumno: 'Crear cuenta de estudiante' }
const perfiles = [['alumno', GraduationCap], ['instructor', Presentation], ['admin', ShieldCheck]] as const

export default function Acceso({ entrar }: { entrar: (usuario: Perfil) => void }) {
  const [modo, setModo] = useState<Modo>('login')
  const [orgs, setOrgs] = useState<{id:string; nombre:string}[]>([])
  const [tenant, setTenant] = useState(enAWS ? '' : 'udemy')
  const [error, setError] = useState('')
  const [esperando, setEsperando] = useState(false)
  useEffect(() => {
    solicitar<typeof orgs>('/org/listar').then(lista => {
      setOrgs(lista)
      if (enAWS) {
        setTenant(lista[0]?.id || '')
        if (!lista.length) setError('El operador aún debe registrar la primera institución.')
      }
    }).catch(() => setError('No se pudo cargar la lista de instituciones.'))
  }, [])

  async function enviar(e?: FormEvent<HTMLFormElement>, demo?: Rol) {
    e?.preventDefault()
    const campos = e ? Object.fromEntries(new FormData(e.currentTarget)) : {}
    const rol = demo || (modo === 'login' ? campos.rol : modo)
    const datos = { ...campos, tenant_id: campos.tenant_id || tenant, rol }
    if (demo && !enAWS) Object.assign(datos, {
      dni: { alumno: '10000001', instructor: '20000001', admin: '90000001' }[demo], password: 'CampusLocal!2026'
    })
    setEsperando(true)
    setError('')
    try {
      const opciones = { method: 'POST', body: JSON.stringify(datos) }
      if (!demo && modo !== 'login') await solicitar('/usuario/crear', opciones)
      entrar(await solicitar<Perfil>('/usuario/login', opciones))
    } catch (err) {
      setError((err as Error).message)
      setEsperando(false)
    }
  }

  const demo = !enAWS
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
      <p>{enAWS ? 'Elige tu institución. Usa datos ficticios para este proyecto universitario.' : modo === 'login' ? 'Elige tu institución y usa tu cuenta o un perfil de prueba.' : 'Demo local. Usa datos ficticios y una contraseña de prueba.'}</p>
      <form key={modo} className="formulario" onSubmit={enviar}>
        <label>Institución<select aria-label="Institución" value={tenant} onChange={e => { setTenant(e.target.value); setError('') }}>
          {orgs.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select></label>
        {modo === 'login' && demo && <div className="rapido">
          <p>Probar sin registrarse</p>
          <div>{perfiles.map(([rol, Icono]) => <button disabled={esperando} key={rol} type="button" onClick={() => enviar(undefined, rol)}>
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
        {(['login','alumno'] as const).filter(m => m !== modo).map(m =>
          <button key={m} onClick={() => { setModo(m); setError('') }}>{acciones[m]}</button>)}
      </div>
    </section>
  </main>
}
