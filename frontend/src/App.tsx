import { useEffect, useState } from 'react'
import { LogOut } from 'lucide-react'
import { enviarDatos, nombres, roles, type Perfil } from './modelo'
import Admin from './Admin'
import Instructor from './Instructor'
import Estudiante from './Estudiante'
import Acceso from './Acceso'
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
  const [error, informar] = useState('')

  // Recupera la sesión al iniciar y escucha los avisos de caducidad.
  useEffect(() => {
    // Vuelve a la pantalla de acceso cuando caduca la sesión.
    const salir = () => cambiar(null)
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
      {usuario && <div className="controles">
        <div className="cuenta">
          <small>{nombres[usuario.tenant] || usuario.tenant} · {roles[usuario.rol]}</small>
          <b>{usuario.full_name}</b>
        </div>
        <button aria-label="Cerrar sesión" title="Cerrar sesión" onClick={cerrar}><LogOut size={19}/></button>
      </div>}
    </header>
    {error && <p role="alert">{error}</p>}
    {usuario === undefined && <main>Abriendo el campus…</main>}
    {usuario === null && <Acceso entrar={cambiar}/>}
    {usuario && <Portal usuario={usuario}/>}
  </div>
}
