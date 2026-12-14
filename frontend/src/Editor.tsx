import { useState, type FormEvent } from 'react'
import { enviarDatos, type Curso } from './modelo'
import Panel from './Panel'

export type Edicion = { curso?: Curso; turno?: boolean }
type Props = Edicion & {
  cerrar: () => void
  guardar: (mensaje: string) => void
}

// Elige el título, la ruta y el aviso según la operación del formulario.
function operacion({ curso, turno }: Edicion) {
  if (turno) return { titulo: 'Añadir horario', ruta: '/horario/crear', aviso: 'Horario añadido.' }
  if (curso) return { titulo: 'Editar curso', ruta: '/curso/modificar', aviso: 'Curso actualizado.' }
  return { titulo: 'Crear curso', ruta: '/curso/crear', aviso: 'Curso creado. Añade un horario para publicarlo.' }
}

// Convierte los campos del formulario en datos de curso o de horario.
function datosFormulario(form: FormData, turno?: boolean) {
  const campos = Object.fromEntries(form)
  if (turno) return { ...campos, dias: form.getAll('dias') }
  const modulos = String(campos.modulos).split('\n').map(m => m.trim()).filter(Boolean)
  return { ...campos, precio: Number(campos.precio), modulos }
}

// Muestra el formulario para crear o editar un curso o añadirle un horario.
export function Editor({ curso, turno, cerrar, guardar }: Props) {
  const [error, setError] = useState('')
  const [ocupado, enviar] = useState(false)
  const { titulo, ruta, aviso } = operacion({ curso, turno })
  const etiqueta = turno ? 'Guardar horario' : 'Guardar curso'

  // Envía los datos a la API y comunica el resultado al panel docente.
  async function procesar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = datosFormulario(new FormData(e.currentTarget), turno)
    setError('')
    enviar(true)
    try {
      const metodo = curso && !turno ? 'PUT' : 'POST'
      await enviarDatos(ruta, { ...datos, curso_id: curso?.curso_id }, metodo)
      guardar(aviso)
    } catch (err) {
      setError((err as Error).message)
      enviar(false)
    }
  }

  return <Panel titulo={titulo} cerrar={cerrar}>
    <form className="formulario" onSubmit={procesar}>
      {turno ? <>
        <b>{curso?.nombre}</b>
        <fieldset><legend>Días de clase</legend><div className="dias">
          {['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'].map(dia =>
            <label key={dia}><input type="checkbox" name="dias" value={dia}/>{dia}</label>)}
        </div></fieldset>
        <div className="par">
          <label>Inicio<input type="time" name="inicio_hora" required/></label>
          <label>Fin<input type="time" name="fin_hora" required/></label>
        </div>
      </> : <>
        <label>Nombre del curso<input required maxLength={100} name="nombre" defaultValue={curso?.nombre}/></label>
        <label>Descripción<textarea required name="descripcion" maxLength={700} defaultValue={curso?.descripcion}/></label>
        <div className="par">
          <label>Fecha de inicio<input type="date" name="inicio" defaultValue={curso?.inicio} required/></label>
          <label>Fecha de fin<input type="date" name="fin" defaultValue={curso?.fin} required/></label>
        </div>
        <label>Precio en soles<input type="number" step="0.01" min="0.01" max="100000" required name="precio" defaultValue={curso?.precio}/></label>
        <label>Módulos, uno por línea<textarea required name="modulos" rows={4} defaultValue={curso?.informacion.modulos.join('\n')}/></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button disabled={ocupado} className="primario">{ocupado ? 'Guardando…' : etiqueta}</button>
    </form>
  </Panel>
}
