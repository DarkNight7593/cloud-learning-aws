// Dibuja la ilustración del campus que comparten el acceso y el catálogo.
export default function Campus() {
  return <svg className="campus" viewBox="0 0 510 260" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="tapa" x2="0.9" y2="0.35">
        <stop stopColor="#2458bd"/><stop offset="1" stopColor="#528dff"/>
      </linearGradient>
      <linearGradient id="hoja"><stop stopColor="#c5d9ff"/><stop offset="0.65" stopColor="#fbfcff"/></linearGradient>
      <pattern id="puntos" width="13" height="13" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1.3" fill="#97bafe"/>
      </pattern>
    </defs>
    <circle cx="296" cy="152" r="141" fill="#cfdfff"/>
    <circle cx="296" cy="152" r="169" stroke="#b5ceff"/>
    <path d="M40 65h121v90H40zm333 103h108v85H373z" fill="url(#puntos)"/>
    <ellipse cx="272" cy="216" rx="157" ry="15" fill="#a2c2ff" opacity=".52"/>
    <g stroke="#1b4391" strokeWidth="2.4" strokeLinejoin="round">
      <path d="m133 140 143 37 115-45v29l-115 62-143-45Z" fill="#2151ae"/>
      <path d="m127 132 149 41 118-47v26l-118 62-149-44Z" fill="#fff"/>
      <path d="m141 157 135 43 107-56m-211 31 104 32 58-32" stroke="#b3cbf9"/>
      <path d="m120 131 124-45 157 38-125 65Z" fill="url(#tapa)"/>
      <path d="M120 131v9l156 49 125-65v-8l-125 64Z" fill="#4281fc"/>
      <path d="m170 132 38 11-30 13v43l-13-12-11 4v-44Z" fill="#ff8451"/>
      <path d="M140 128 246 84q47-19 106 9l28 21-103 55q-35-53-137-41Z" fill="#e9f0ff"/>
      <path d="M137 122 241 76q53-19 119 5l21 31-104 54q-37-62-140-44Z" fill="white"/>
      <path d="M277 166q-32-63-145-51l103-46q94-15 142 40Z" fill="#fbfcff"/>
      <path d="M277 166q4-91 82-128l29 59q-77 11-111 69Z" fill="#fff"/>
      <path d="M277 166q-9-86 61-128l30 49q-68 21-91 79Z" fill="url(#hoja)"/>
      <path d="M277 166q-13-73 36-128l27 34q-47 33-63 94Z" fill="white"/>
      <path d="m186 100 61-26m-33 31 62-27m-36 34 45-21m-31 29 23-11" stroke="#96b7f6" strokeLinecap="round"/>
    </g>
    <g transform="translate(141 18) rotate(-11 48 40)" stroke="#1b4391" strokeWidth="2.5">
      <rect y="6" width="99" height="74" rx="11" fill="#204a9c"/>
      <rect width="99" height="74" rx="11" fill="url(#tapa)"/>
      <path d="M1 18h97" />
      <path d="M11 9h1m8 0h1m8 0h1" stroke="#fff" strokeWidth="4" strokeLinecap="round"/>
      <path d="m33 34-13 10 13 11m35-21 13 10-13 11M56 29 45 60" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
    <g transform="translate(386 30) rotate(12)" stroke="#1b4391" strokeWidth="2.5">
      <path d="M4 31Q-3 14 14 8q2-18 23-17 18 1 20 18 24-2 24 17 0 16-21 15H20Q7 41 4 31Z" fill="#77a5ff" transform="translate(0 5)"/>
      <path d="M4 31Q-3 14 14 8q2-18 23-17 18 1 20 18 24-2 24 17 0 16-21 15H20Q7 41 4 31Z" fill="#fff"/>
      <path d="M40 31V10m-9 9 9-9 9 9" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
    <g fill="#ffc551" stroke="#294d93" strokeWidth="2">
      <path id="estrella" d="m95 47 6 16 16 6-16 6-6 16-6-16-16-6 16-6Z"/>
      <use href="#estrella" x="342" y="78"/>
      <use href="#estrella" transform="translate(40 151) scale(.6)"/>
    </g>
    <path d="m266 19 5 11 12 4-12 4-5 11-4-11-12-4 12-4Z" fill="#4782f6"/>
    <path d="M58 174q-16-27 12-33c24-5 19 29 5 18-9-9 8-32 35-28m284 60q36 14 61-8" stroke="#5787e3" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="4 7"/>
  </svg>
}
