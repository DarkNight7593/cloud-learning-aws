const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

async function run() {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  try {
    const issues = []
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'es-PE' })
    page.setDefaultTimeout(20000)
    page.on('pageerror',e=>console.error(e.message))
    page.on('pageerror', e => issues.push(e.message))
    page.on('response', r => {
      if (r.status() >= 400 && !r.url().endsWith('/usuario/validar')) issues.push(r.url()+' '+r.status())
    })
    const btn = name => page.getByRole('button',{ name, exact:true })
    const shot = async name => {
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,name)
      if (process.env.CAPTURE) {
        fs.mkdirSync('docs/images',{recursive:true})
        await page.screenshot({path:'docs/images/'+name+'.png', animations:'disabled'})
      }
    }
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
    await page.keyboard.press('Escape')
    await btn('Horarios').click()
    await btn('Estudiantes').click()
    await btn('Cerrar sesión').click()
    await login('Administrador')
    await page.locator('.linea').first().waitFor()
    await shot('administrador')
    await btn('Usuarios').click()
    await btn('Gestionar usuarios').click()
    await page.getByText('Registrar instructor',{exact:true}).first().waitFor()
    await page.keyboard.press('Escape')
    await btn('Cerrar sesión').click()
    await btn('Estudiante').waitFor()
    assert.deepEqual(issues,[])
  } finally { await browser.close() }
}

run().catch(e=>{console.error(e);process.exitCode=1})
