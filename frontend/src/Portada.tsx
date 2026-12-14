import { Binary, Box, Braces, ChartNoAxesCombined, Cloud, Coffee, Container, Database, GitBranch, Layers, Sigma, TriangleRight } from 'lucide-react'
import { categoria, type Curso } from './modelo'

const estilos = [
  ['menta', Braces], ['azul', Layers], ['noche', ChartNoAxesCombined], ['teja', Coffee],
  ['cielo', Container], ['rosa', GitBranch], ['noche', Database], ['teja', Cloud],
  ['azul', Binary], ['menta', Box]
] as const

// Elige el color y el icono de la portada según el catálogo y el curso.
export default function Portada({ curso }: { curso: Curso }) {
  // El identificador mantiene la misma portada al ordenar o filtrar.
  const indice = categoria(curso) === 'Institucional' ? 9 : Number(curso.curso_id.split('-')[1]) - 1
  const ciencias = curso.curso_id.startsWith('cursarplus')
  const [tema, Simbolo] = estilos[indice % estilos.length]
  const Icono = ciencias ? [Sigma, TriangleRight, ChartNoAxesCombined][indice % 3] : Simbolo
  return <div className={'portada ' + tema}>
    <svg viewBox="0 0 360 144" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
      <g stroke="currentColor" opacity=".22">
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M-20 ${38+i*8}Q80 ${-68+i*10} 162 80T380 ${82-i*12}`} />)}
        <circle cx="180" cy="72" r="90" strokeDasharray="3 5"/>
      </g>
      <g transform="translate(180 72)" stroke="currentColor">
        <path d="M-99 14h14m-7-7v14M93-22h12m-6-6v12m-30 64h10m-5-5v10" strokeWidth="2"/>
        <circle cx="108" cy="23" r="3"/><circle cx="-70" cy="-42" r="4"/>
        {indice === 0 && !ciencias ? <>
          <path d="M0-50 44-25V25L0 50-44 25V-25Z" strokeWidth="4" strokeLinejoin="round"/>
          <text x="-29" y="15" fontSize="42" fill="currentColor" stroke="none" fontWeight="800">JS</text>
        </> : indice === 1 && !ciencias ? <>
          {[0,60,120].map(angle => <ellipse key={angle} rx="56" ry="21" transform={`rotate(${angle})`} strokeWidth="3.5"/>)}
          <circle r="9" fill="currentColor"/>
        </> : indice === 2 && !ciencias ? <g stroke="none">
          <path id="py" d="M-22-30q0-14 22-14t22 14v17Q22-2 10-2h-20q-16 0-16 16v7h-6q-12 0-12-20t12-20H6v-4h-28Z" fill="#71bdff"/>
          <use href="#py" transform="rotate(180)" fill="#ffd466"/>
          <circle cx="-12" cy="-34" r="3.2" fill="#152552"/><circle cx="12" cy="34" r="3.2" fill="#152552"/>
        </g> : <Icono x="-39" y="-39" size="78" strokeWidth="1.5"/>}
      </g>
    </svg>
    <span>{categoria(curso)}</span>
  </div>
}
