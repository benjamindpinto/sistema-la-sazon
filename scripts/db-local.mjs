// Base de datos Postgres liviana (PGlite) para pruebas rápidas sin Docker.
// Para trabajar normalmente usar Supabase local (npm run db:start), que es igual a producción.
// Lee las mismas migraciones y seeds de supabase/ (salvo el rol del panel, que es propio de Supabase).
//   npm run db:local            → la levanta (la crea con datos de ejemplo la primera vez)
//   npm run db:local -- --reset → la borra y la vuelve a crear
//   npm run db:local -- --vacia → crea la base sólo con el menú real, sin datos de ejemplo
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import bcrypt from 'bcryptjs'
import fs from 'node:fs'
import path from 'node:path'

const PUERTO = Number(process.env.PGLITE_PORT ?? 54329)
const args = process.argv.slice(2)
const carpeta = path.resolve('.pglite')
const datos = path.join(carpeta, 'data')

if (args.includes('--reset') && fs.existsSync(carpeta)) {
  fs.rmSync(carpeta, { recursive: true, force: true })
  console.log('Base local borrada.')
}

const esNueva = !fs.existsSync(datos)
fs.mkdirSync(carpeta, { recursive: true })
const db = await PGlite.create(datos)

if (esNueva) {
  const migraciones = fs.readdirSync(path.join('supabase', 'migrations'))
    .filter(f => f.endsWith('.sql')).sort()
    .map(f => path.join('supabase', 'migrations', f))
  const archivos = [...migraciones, path.join('supabase', 'seed_menu.sql')]
  if (!args.includes('--vacia')) archivos.push(path.join('supabase', 'seed_demo.sql'))
  for (const archivo of archivos) {
    const inicio = Date.now()
    let sql = fs.readFileSync(archivo, 'utf8')
    // El rol app_lasazon sólo existe en Supabase: en PGlite se conecta como postgres.
    if (archivo.includes('rol_app')) continue
    sql = sql.split('\n').filter(l => !/app_lasazon|anon, authenticated/.test(l)).join('\n')
    await db.exec(sql)
    console.log(`✓ ${archivo} (${Date.now() - inicio} ms)`)
  }
  const hash = await bcrypt.hash('lasazon2026', 10)
  await db.query(
    'insert into usuarios (usuario, nombre, password_hash) values ($1, $2, $3)',
    ['demo', 'Demo', hash]
  )
  console.log('✓ Usuario de prueba: demo / lasazon2026')
}

const server = new PGLiteSocketServer({ db, port: PUERTO, host: '127.0.0.1', maxConnections: 10 })
await server.start()
console.log(`Base local escuchando en postgresql://postgres:postgres@127.0.0.1:${PUERTO}/postgres`)

const cerrar = async () => {
  await server.stop()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)
