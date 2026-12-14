import { useEffect, useState } from 'react'
import { Network, LogOut } from 'lucide-react'
import { nombres, roles, solicitar, type Perfil } from './modelo'
import Instructor from './Instructor'
import Estudiante from './Estudiante'
import Acceso from './Acceso'
import Arquitectura from './Arquitectura'
import './campus.css'
import '@fontsource-variable/dm-sans'

export default function App() {
  const [usuario, cambiar] = useState<Perfil | null>()
  const [arquitectura, mostrar] = useState(false)
  const [error, informar] = useState('')

  useEffect(() => {
    const salir = () => { cambiar(null); mostrar(false) }
    window.addEventListener('sesion-finalizada', salir)
    solicitar<Perfil | null>('/usuario/validar', { method: 'POST', body: '{}' }).then(cambiar).catch(salir)
    return () => window.removeEventListener('sesion-finalizada', salir)
  }, [])

  async function cerrar() {
    try {
      await solicitar('/usuario/logout', { method: 'POST', body: '{}' })
      cambiar(null)
      informar('')
    } catch { informar('No se pudo cerrar la sesión. Vuelve a intentarlo.') }
  }

  return <div className="pagina">
    <header>
      <div className="marca"><img alt="" src="/icon.svg"/>Cloud Learning</div>
      <div className="controles">
        <button className="ver-arquitectura" onClick={() => mostrar(true)} aria-label="Arquitectura AWS">
          <Network size={18}/><span>Arquitectura </span>AWS
        </button>
        {usuario && <>
          <div className="cuenta"><small>{nombres[usuario.tenant] || usuario.tenant} · {roles[usuario.rol]}</small>
            <b>{usuario.full_name}</b></div>
          <button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={cerrar}><LogOut size={19}/></button>
        </>}
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    {arquitectura && <Arquitectura cerrar={() => mostrar(false)} cuenta={usuario?.tenant}/>}
    {usuario === undefined ? <main>Abriendo el campus…</main> : usuario ?
      usuario.rol === 'alumno' ? <Estudiante org={usuario.tenant} rol="alumno"/> : usuario.rol === 'instructor' ? <Instructor/> : <main>Bienvenido, {usuario.full_name}</main>
      : <Acceso entrar={cambiar}/>}
  </div>
}
