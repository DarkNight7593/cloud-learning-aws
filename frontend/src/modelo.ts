export const enAWS = import.meta.env.VITE_TARGET === 'aws'
export type Rol = 'alumno' | 'instructor' | 'admin'
export type Horario = { horario_id: string; dias: string[]; inicio_hora: string; fin_hora: string }
export type Curso = {
  curso_id: string
  nombre: string
  descripcion: string
  inicio: string
  fin: string
  precio: number
  instructor_nombre: string
  informacion: { modulos: string[]; silabo?: string }
  horarios: Horario[]
  matriculas: { estado: 'reservado' | 'inscrito'; alumno_nombre: string; horario_id: string }[]
}
export type Catalogo = { cursos: Curso[]; perfil: { rol: Rol; full_name: string; tenant: string } }

export type Persona = { rol: Rol; dni: string; full_name: string }
export type Perfil = Persona & { tenant: string }
export const nombres: Record<string, string> = { udemy: 'Udemy', cursarplus: 'CursarPlus', edutec: 'Edutec' }
export const roles = { alumno: 'Estudiante', instructor: 'Instructor', admin: 'Administrador' }
// Acorta el nombre del curso para mostrarlo en tarjetas y listas.
export const titulo = (curso: Curso) => curso.nombre.replace(/^Curso de /, '')
// Muestra el precio en soles con dos decimales.
export const precio = (curso: Curso) => 'S/ ' + curso.precio.toFixed(2)

// Identifica la categoría de los cursos de ejemplo y agrupa los demás como institucionales.
export function categoria(curso: Curso) {
  if (!/^(udemy|cursarplus)-\d{2}$/.test(curso.curso_id)) return 'Institucional'
  const id = Number(curso.curso_id.split('-')[1])
  if (curso.curso_id.startsWith('cursarplus')) {
    if ([6, 7, 8, 18, 25, 29, 30].includes(id)) return 'Estadística'
    if ([2, 3, 4, 5, 11, 16, 22, 23, 28].includes(id)) return 'Cálculo'
    if ([13, 14, 24].includes(id)) return 'Geometría'
    return 'Matemáticas'
  }
  if ([3, 7, 15, 16, 17, 26, 27].includes(id)) return 'Datos e IA'
  if ([5, 6, 8, 9, 21, 22].includes(id)) return 'Cloud y DevOps'
  if ([23, 24, 25, 28, 29, 30].includes(id)) return 'Negocios y diseño'
  return 'Programación'
}

// Consulta la API del campus y notifica los errores o la caducidad de la sesión.
export async function solicitar<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const res = await fetch('/api' + ruta, {
    ...opciones,
    headers: { 'Content-Type': 'application/json', 'X-Campus': 'web' }
  })
  // Al abrir la página es normal que todavía no haya sesión.
  if (res.status === 401 && ruta === '/usuario/validar') return null as T
  if (res.status === 401 && ruta !== '/usuario/login') window.dispatchEvent(new Event('sesion-finalizada'))
  if (!res.ok) {
    const datos = await res.json().catch(() => ({}))
    throw new Error(datos.error || 'No se pudo completar la operación.')
  }
  return res.json()
}

// Envía los datos en formato JSON con el método HTTP indicado.
export function enviarDatos<T>(ruta: string, datos: object = {}, method: 'POST' | 'PUT' | 'DELETE' = 'POST') {
  return solicitar<T>(ruta, { method, body: JSON.stringify(datos) })
}
