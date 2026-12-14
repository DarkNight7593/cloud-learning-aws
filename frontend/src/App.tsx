import { useEffect, useState } from 'react'
import { Network, LogOut } from 'lucide-react'
import { enviarDatos, nombres, roles, type Perfil } from './modelo'
import Admin from './Admin'
import Instructor from './Instructor'
import Estudiante from './Estudiante'
import Acceso from './Acceso'
import Arquitectura from './Arquitectura'
import './campus.css'
import '@fontsource-variable/dm-sans'

// Selecciona la pantalla que corresponde al perfil de la sesión.
function Portal({ usuario }: { usuario: Perfil }) {
  switch (usuario.rol) {
    case 'alumno': return <Estudiante org={usuario.tenant}/>
    case 'instructor': return <Instructor/>
    case 'admin': return <Admin/>
  }
}

// Gestiona la sesión y la navegación común a los tres perfiles.
export default function App() {
  const [usuario, cambiar] = useState<Perfil | null>()
  const [arquitectura, mostrar] = useState(false)
  const [error, informar] = useState('')

  // Recupera la sesión al iniciar y escucha los avisos de caducidad.
  useEffect(() => {
    // Cierra la vista de arquitectura y regresa a la pantalla de acceso.
    const salir = () => { cambiar(null); mostrar(false) }
    window.addEventListener('sesion-finalizada', salir)
    enviarDatos<Perfil | null>('/usuario/validar').then(cambiar).catch(salir)
    return () => window.removeEventListener('sesion-finalizada', salir)
  }, [])

  // Pide al servidor que revoque la sesión antes de salir del campus.
  async function cerrar() {
    try {
      await enviarDatos('/usuario/logout')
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
    {usuario === undefined && <main>Abriendo el campus…</main>}
    {usuario === null && <Acceso entrar={cambiar}/>}
    {usuario && <Portal usuario={usuario}/>}
  </div>
}
