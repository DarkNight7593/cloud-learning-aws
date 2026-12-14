import { useState, type FormEvent } from 'react'
import { solicitar, type Curso } from './modelo'
import Panel from './Panel'

export type Edicion = { curso?: Curso; turno?: boolean }
export function Editor({ curso, turno, cerrar, guardar }: Edicion & { cerrar: () => void; guardar: (mensaje: string) => void }) {
  const [error, setError] = useState('')
  const [ocupado, enviar] = useState(false)
  const titulo = turno ? 'Añadir horario' : curso ? 'Editar curso' : 'Crear curso'
  async function procesar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const campos = Object.fromEntries(form)
    const datos = turno ? { ...campos, dias: form.getAll('dias') }
      : { ...campos, precio: Number(campos.precio), modulos: String(campos.modulos).split('\n').map(m => m.trim()).filter(Boolean) }
    setError('')
    enviar(true)
    try {
      const ruta = turno ? '/horario/crear' : curso ? '/curso/modificar' : '/curso/crear'
      await solicitar(ruta, { method: curso && !turno ? 'PUT' : 'POST', body: JSON.stringify({ ...datos, curso_id: curso?.curso_id }) })
      guardar(turno ? 'Horario añadido.' : curso ? 'Curso actualizado.' : 'Curso creado. Añade un horario para publicarlo.')
    } catch (err) { setError((err as Error).message); enviar(false) }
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
      <button disabled={ocupado} className="primario">{ocupado ? 'Guardando…' : turno ? 'Guardar horario' : 'Guardar curso'}</button>
    </form>
  </Panel>
}
