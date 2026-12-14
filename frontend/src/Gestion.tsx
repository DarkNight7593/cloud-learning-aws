import { useEffect, useState, type FormEvent } from 'react'
import { Plus, UsersRound } from 'lucide-react'
import { roles, solicitar, type Rol } from './modelo'
import Panel from './Panel'

type Persona = { full_name: string; rol: Rol; dni: string }

export function Usuarios({refresh}:{refresh:()=>void}) {
  const [abierto, abrir] = useState(false)
  const [usuarios, cargar] = useState<Persona[]>([])
  const [error, setError] = useState('')
  const [aviso, informar] = useState('')
  const [guardando, guardar] = useState(false)
  useEffect(() => {
    if (abierto) solicitar<Persona[]>('/usuario/listar', {method:'POST',body:'{}'}).then(cargar).catch(e => setError(e.message))
  }, [abierto])

  async function nuevo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    guardar(true)
    informar('')
    setError('')
    try {
      const persona = await solicitar<Persona>('/usuario/crear', { method: 'POST', body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), rol:'instructor' }) })
      cargar([...usuarios, persona])
      form.reset()
      refresh()
      informar('Instructor registrado. Ya puede iniciar sesión.')
    } catch (err) { setError((err as Error).message) }
    finally { guardar(false) }
  }

  return <>
    <button className="primario" onClick={() => abrir(true)}><UsersRound size={17}/>Gestionar usuarios</button>
    {abierto && <Panel titulo="Usuarios de la institución" cerrar={() => abrir(false)}>
      <div className="lista">{usuarios.map(u => <div className="fila" key={u.rol + u.dni}><b>{u.full_name}</b><span>{roles[u.rol]}</span></div>)}</div>
      <h3>Registrar instructor</h3>
      <p className="nota">Usa únicamente datos ficticios.</p>
      <form className="formulario" onSubmit={nuevo}>
        <label>Nombre completo<input name="full_name" required maxLength={80}/></label>
        <label>DNI<input name="dni" inputMode="numeric" pattern="[0-9]{8}" placeholder="8 dígitos" required/></label>
        <label>Contraseña<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required placeholder="Mínimo 10 caracteres"/></label>
        {error && <p role="alert">{error}</p>}
        {aviso && <p role="status">{aviso}</p>}
        <button disabled={guardando} className="primario"><Plus size={17}/>Registrar instructor</button>
      </form>
    </Panel>}
  </>
}
