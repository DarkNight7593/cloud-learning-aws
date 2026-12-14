const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { randomInt, randomUUID } = require('node:crypto')

// Recorre los tres portales en Chrome y comprueba los flujos principales.
async function run() {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  try {
    const issues = []
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'es-PE' })
    page.setDefaultTimeout(20000)
    page.on('pageerror', e => issues.push(e.message))
    // Registra errores HTTP salvo la comprobación inicial de sesión sin autenticar.
    page.on('response', r => {
      if (r.status() >= 400 && !r.url().endsWith('/usuario/validar')) issues.push(r.url()+' '+r.status())
    })
    // Localiza el botón por su nombre accesible exacto.
    const btn = name => page.getByRole('button',{ name, exact:true })
    // Comprueba que la página quepa en la pantalla y guarda la captura si se solicita.
    const shot = async name => {
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await btn('Arquitectura AWS').count(), 0, name)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,name)
      if (process.env.CAPTURE === 'yes') {
        fs.mkdirSync('docs/images',{recursive:true})
        await page.screenshot({path:'docs/images/'+name+'.png', animations:'disabled'})
      }
    }
    // Entra en Udemy con el perfil de prueba elegido y espera a que se abra la sesión.
    const login = async role => {
      await page.getByLabel('Institución').selectOption('udemy')
      await btn(role).click()
      await btn('Cerrar sesión').waitFor()
      console.log(role)
    }
    await page.goto('http://127.0.0.1:'+(process.env.PORT || 4173),{waitUntil:'domcontentloaded'})
    await btn('Estudiante').waitFor()
    await shot('acceso')
    await login('Estudiante')
    await page.locator('article').first().waitFor()
    await shot('estudiante')
    await page.getByLabel('Buscar cursos').fill('python')
    await page.waitForResponse(r=>r.url().includes('listar?q=python'))
    await page.locator('article').first().waitFor()
    await page.getByRole('button',{name:/Ver curso /}).first().click()
    await page.locator('dialog').waitFor()
    await page.keyboard.press('Escape')
    await btn('Mis cursos').click()
    await page.getByRole('heading',{name:'Mis cursos'}).waitFor()
    await page.locator('article .estado').first().waitFor()
    await page.setViewportSize({width:390,height:844})
    await shot('movil')
    await btn('Cerrar sesión').click()
    await page.setViewportSize({width:1440,height:940})
    await login('Instructor')
    await page.locator('.linea').first().waitFor()
    await shot('instructor')
    await btn('Crear curso').click()
    await page.getByLabel('Nombre del curso').waitFor()
    if (process.env.TEST_WRITES === 'yes') {
      const name = 'Bases de datos ' + Date.now()
      await page.getByLabel('Nombre del curso').fill(name)
      await page.getByLabel('Descripción').fill('Curso para la prueba de navegación')
      await page.getByLabel('Fecha de inicio').fill('2027-06-01')
      await page.getByLabel('Fecha de fin').fill('2027-07-01')
      await page.getByLabel('Precio en soles').fill('10')
      await page.getByLabel('Módulos, uno por línea').fill('Modelo de datos')
      await btn('Guardar curso').click()
      const row = page.locator('.linea').filter({hasText:name})
      await row.getByText('Añadir horario').click()
      await page.getByLabel('Lunes').check()
      await page.getByLabel('Inicio',{exact:true}).fill('12:00')
      await page.getByLabel('Fin',{exact:true}).fill('14:00')
      await btn('Guardar horario').click()
      await row.getByText(/1 horario/).waitFor()
      await btn('Cerrar sesión').click()
      await login('Estudiante')
      await btn('Ver curso ' + name).click()
      await btn('Reservar curso').click()
      await page.getByRole('status').waitFor()
      await btn('Carrito').click()
      await btn('Confirmar inscripciones').click()
      await page.getByText('Inscripciones confirmadas.').waitFor()
      await page.reload()
      await page.getByText(name, {exact:true}).waitFor()
      await btn('Cerrar sesión').click()
      await login('Instructor')
      await btn('Estudiantes').click()
      await row.getByText(/Sofía Luna/).waitFor()
      console.log('OK · crear curso, añadir turno, confirmar carrito y consultar inscritos en Chrome')
    } else await page.keyboard.press('Escape')
    await btn('Horarios').click()
    await btn('Estudiantes').click()
    await btn('Cerrar sesión').click()
    await login('Administrador')
    await page.locator('.linea').first().waitFor()
    await shot('administrador')
    await btn('Usuarios').click()
    await btn('Gestionar usuarios').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('heading', { name: 'Registrar instructor' }).waitFor()
    if (process.env.TEST_WRITES === 'yes') {
      const dni = String(randomInt(30000000, 89999999))
      const name = 'Docente ' + dni
      await dialog.getByLabel('Nombre completo').fill(name)
      await dialog.getByLabel('DNI').fill(dni)
      await dialog.getByLabel('Contraseña').fill(randomUUID())
      await btn('Registrar instructor').click()
      await dialog.getByText(name, { exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('heading', { name, exact: true }).waitFor()
      console.log('OK · el nuevo instructor aparece en el panel y en la lista de usuarios')
    } else {
      await page.keyboard.press('Escape')
    }
    await btn('Cerrar sesión').click()
    await btn('Estudiante').waitFor()
    assert.deepEqual(issues,[])
  } finally { await browser.close() }
}

run().catch(e=>{console.error(e);process.exitCode=1})
