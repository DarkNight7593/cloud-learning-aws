import { useEffect, useState } from 'react'
import { ArrowDown, Database, FileJson, Globe, Radio, Search, Zap } from 'lucide-react'
import Panel from './Panel'
import { enAWS, solicitar } from './modelo'

type Estado = {
  objetos: number
  consumidores: number
  fallos: number
  eventos: Record<string, { evento: string; hora: string }>
}

const etapas = [
  {
    Icono: Globe, nombre: 'API Gateway', nota: '5 API REST',
    aws: 'Organizaciones, usuarios, cursos, horarios y compras.',
    local: 'En Docker, Node.js recibe las solicitudes y FastAPI gestiona las sesiones.'
  },
  {
    Icono: Zap, nombre: 'AWS Lambda', nota: '29 funciones de API',
    aws: 'La API de cursos consulta FastAPI por la red privada.',
    local: 'La demo ejecuta los controladores de Python y Node.js.'
  },
  {
    Icono: Database, nombre: 'DynamoDB', nota: '6 tablas',
    aws: 'Las claves separan los datos de cada institución.',
    local: 'DynamoDB Local guarda las cuentas, sesiones y cursos.'
  },
  {
    Icono: Radio, nombre: 'DynamoDB Streams', nota: '3 consumidores Lambda',
    aws: 'Los eventos actualizan el índice de búsqueda y los archivos de compras.',
    local: 'Los cambios de curso, horario y compra producen eventos.'
  }
]

// Muestra los últimos eventos y las exportaciones de compras en la demo local.
function Actividad({ cuenta }: { cuenta?: string }) {
  const [estado, setEstado] = useState<Estado>()
  const [error, setError] = useState(false)
  // Actualiza las métricas cada tres segundos mientras el panel tiene una cuenta activa.
  useEffect(() => {
    if (!cuenta) return
    let activo = true
    // Consulta la actividad y descarta la respuesta si el panel ya se cerró.
    const leer = () => solicitar<Estado>('/arquitectura').then(datos => {
      if (activo) { setEstado(datos); setError(false) }
    }).catch(() => { if (activo) setError(true) })
    leer()
    const timer = window.setInterval(leer, 3000)
    return () => { activo = false; clearInterval(timer) }
  }, [cuenta])

  return <>
    <h3>{cuenta ? 'Actividad local · ' + cuenta : 'Prueba el recorrido'}</h3>
    {error ? <p role="alert">No se pudo consultar el estado.</p> : estado ? <>
      <p>{estado.consumidores} consumidores conectados · {estado.objetos} {estado.objetos === 1 ? 'objeto' : 'objetos'} en S3 local · {estado.fallos} en reintento</p>
      <div className="actividad">{['curso','horario','compra'].map(tipo => {
        const registro = estado.eventos[tipo]
        return <div key={tipo}><b>{tipo}</b><small>{registro ? registro.evento + ' · ' + new Date(registro.hora).toLocaleTimeString('es-PE') : 'Sin eventos recientes'}</small></div>
      })}</div>
      <p className="nota">Último cambio procesado desde el arranque. Se actualiza cada tres segundos.</p>
    </> : <p>Entra como alumno, reserva un turno y vuelve aquí para seguir el evento de compra y ver cuántos objetos se han guardado.</p>}
  </>
}

// Explica el recorrido de los datos en AWS o en la demo según el entorno.
export default function Arquitectura({ cuenta, cerrar }: { cuenta?: string; cerrar: () => void }) {
  return <Panel titulo="Arquitectura AWS" cerrar={cerrar} ancho>
    <p>{enAWS
      ? 'El balanceador distribuye las visitas entre dos instancias EC2 con Nginx y React.'
      : 'El proyecto universitario separa las escrituras, la búsqueda y la exportación de datos. Esta demo funciona en Docker, sin recursos remotos.'}</p>
    <div className="diagrama">
      {etapas.map(({ Icono, nombre, nota, aws, local }) => <div key={nombre}>
        <Icono/><div><b>{nombre}</b><small>{nota}</small></div>
        <p>{enAWS ? aws : local}</p>
      </div>)}
    </div>
    <ArrowDown className="bajada"/>
    <div className="salidas">
      <section>
        <Search/><b>{enAWS ? 'EC2 y Docker' : 'Elasticsearch'}</b>
        <p>{enAWS ? 'Cada institución tiene un contenedor de Elasticsearch.' : 'Cursos y horarios actualizan el índice de la institución.'}</p>
      </section>
      <section>
        <FileJson/><b>Amazon S3</b>
        <p>{enAWS ? 'Las inscripciones generan objetos JSON en un bucket privado.' : 'Las reservas e inscripciones generan objetos JSON en Moto, el emulador local.'}</p>
      </section>
    </div>
    {!enAWS && <Actividad cuenta={cuenta}/>}
  </Panel>
}
