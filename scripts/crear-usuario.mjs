// Crea un usuario del panel o le cambia la contraseña si ya existe.
//   node --env-file=.env.local scripts/crear-usuario.mjs usuario "contraseña" "Nombre"
import pg from 'pg'
import bcrypt from 'bcryptjs'

const [crudo, password, nombre] = process.argv.slice(2)
if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL')
if (!crudo || !password) throw new Error('Uso: crear-usuario.mjs <usuario> <contraseña> [nombre]')
const usuario = crudo.trim().toLowerCase()
if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('Usuario inválido: 3 a 30 caracteres (letras, números, . _ -), sin espacios')
if (password.length < 8) throw new Error('La contraseña tiene que tener al menos 8 caracteres')

const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: local ? false : { rejectUnauthorized: false } })
await client.connect()
const hash = await bcrypt.hash(password, 10)
const { rows } = await client.query(
  `insert into usuarios (usuario, nombre, password_hash) values ($1, $2, $3)
   on conflict (usuario) do update
     set password_hash = excluded.password_hash,
         nombre = coalesce(excluded.nombre, usuarios.nombre),
         sesion_version = usuarios.sesion_version + 1
   returning (xmax = 0) as creado`,
  [usuario, nombre ?? null, hash]
)
console.log(rows[0].creado ? `✓ Usuario ${usuario} creado` : `✓ Contraseña de ${usuario} actualizada`)
await client.end()
