-- ============================================================================
-- Login por nombre de usuario en vez de email.
--   usuarios.email       → usuarios.usuario (minúsculas, 3 a 30 caracteres: letras, números, . _ -)
--   login_intentos.email → login_intentos.usuario
-- Los usuarios existentes quedan con lo que estaba antes de la @
-- (desarrollador@lasazon.com → desarrollador). La contraseña no cambia.
-- ============================================================================

alter table usuarios rename column email to usuario;
alter table usuarios rename constraint usuarios_email_key to usuarios_usuario_key;

update usuarios
   set usuario = left(regexp_replace(lower(split_part(usuario, '@', 1)), '[^a-z0-9._-]', '', 'g'), 30)
 where usuario like '%@%' or usuario <> lower(usuario);

alter table usuarios
  add constraint usuarios_usuario_formato check (usuario ~ '^[a-z0-9._-]{3,30}$');

-- Los intentos fallidos son sólo para frenar fuerza bruta: no hace falta conservarlos.
delete from login_intentos;
alter table login_intentos rename column email to usuario;
alter index login_intentos_email_idx rename to login_intentos_usuario_idx;
