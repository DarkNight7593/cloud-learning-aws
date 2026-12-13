import { useEffect, useState } from 'react'
import { ArrowDown, Database, FileJson, Globe, Radio, Search, Zap } from 'lucide-react'
import Panel from './Panel'
import { enAWS, solicitar } from './modelo'

type Estado = { objetos: number; consumidores: number; fallos: number
  eventos: Record<string, { evento: string; hora: string }> }
const etapas = [
  [Globe, 'API Gateway', '5 API REST', 'En Docker, Node.js recibe las solicitudes y FastAPI gestiona las sesiones.'],
  [Zap, 'AWS Lambda', '29 funciones de API', 'La demo ejecuta los controladores de Python y Node.js.'],
  [Database, 'DynamoDB', '6 tablas', 'DynamoDB Local guarda las cuentas, sesiones y cursos.'],
  [Radio, 'DynamoDB Streams', '3 consumidores Lambda', 'Los cambios de curso, horario y compra producen eventos.']
] as const

export default function Arquitectura({ cuenta, cerrar }: { cuenta?: string; cerrar: () => void }) {
  const [estado, setEstado] = useState<Estado>()
  const [error, setError] = useState(false)
  useEffect(() => {
    if (enAWS || !cuenta) return
    let activo = true
    const leer = () => solicitar<Estado>('/arquitectura').then(datos => {
      if (activo) { setEstado(datos); setError(false) }
    }).catch(() => { if (activo) setError(true) })
    leer()
    const timer = window.setInterval(leer, 3000)
    return () => { activo = false; clearInterval(timer) }
  }, [cuenta])

  if (enAWS) return <Panel titulo="Arquitectura AWS" cerrar={cerrar} ancho>
    <p>El balanceador distribuye las visitas entre dos instancias EC2 con Nginx y React.</p>
    <div className="diagrama">
      {etapas.map(([Icono, nombre, nota], i) => <div key={nombre}>
        <Icono/><div><b>{nombre}</b><small>{i === 0 ? '5 API REST' : nota}</small></div>
        <p>{['Organizaciones, usuarios, cursos, horarios y compras.',
          'La API de cursos consulta FastAPI por la red privada.',
          'Las claves separan los datos de cada institución.',
          'Los eventos actualizan el índice de búsqueda y los archivos de compras.'][i]}</p>
      </div>)}
    </div>
    <ArrowDown className="bajada"/>
    <div className="salidas">
      <section><Search/><b>EC2 y Docker</b><p>Cada institución tiene un contenedor de Elasticsearch.</p></section>
      <section><FileJson/><b>Amazon S3</b><p>Las inscripciones generan objetos JSON en un bucket privado.</p></section>
    </div>
  </Panel>

  return <Panel titulo="Arquitectura AWS" cerrar={cerrar} ancho>
    <p>El proyecto universitario separa las escrituras, la búsqueda y la exportación de datos. Esta demo funciona en Docker, sin recursos remotos.</p>
    <div className="diagrama">
      {etapas.map(([Icono, nombre, nota, local]) => <div key={nombre}>
        <Icono/><div><b>{nombre}</b><small>{nota}</small></div><p>{local}</p>
      </div>)}
    </div>
    <ArrowDown className="bajada"/>
    <div className="salidas">
      <section><Search/><b>Elasticsearch</b><p>Cursos y horarios actualizan el índice de la institución.</p></section>
      <section><FileJson/><b>Amazon S3</b><p>Las reservas e inscripciones generan objetos JSON en Moto, el emulador local.</p></section>
    </div>
    <h3>{cuenta ? 'Actividad local · ' + cuenta : 'Prueba el recorrido'}</h3>
    {error ? <p role="alert">No se pudo consultar el estado.</p> : estado ? <>
      <p>{estado.consumidores} consumidores conectados · {estado.objetos} {estado.objetos === 1 ? 'objeto' : 'objetos'} en S3 local · {estado.fallos} en reintento</p>
      <div className="actividad">{['curso','horario','compra'].map(tipo => {
        const registro = estado.eventos[tipo]
        return <div key={tipo}><b>{tipo}</b><small>{registro ? registro.evento + ' · ' + new Date(registro.hora).toLocaleTimeString('es-PE') : 'Sin eventos recientes'}</small></div>
      })}</div>
      <p className="nota">Último cambio procesado desde el arranque. Se actualiza cada tres segundos.</p>
    </> : <p>Entra como alumno, reserva un turno y vuelve aquí para seguir el evento de compra y ver cuántos objetos se han guardado.</p>}
  </Panel>
}
