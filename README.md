# YouTube Network Manager Cloud — v1

Primera versión cloud del organizador de canales.

## Qué incluye

- Registro e inicio de sesión por email/contraseña.
- Datos separados por usuario mediante Row Level Security (RLS).
- Nichos y canales.
- Días fijos de publicación por canal.
- Calendario mensual por canal.
- Calendario general de la red.
- Gris = próxima fecha.
- Naranja = en edición.
- Amarillo = listo.
- Verde = programado/subido.
- Aviso 24h antes cuando mañana sigue pendiente.
- Rojo urgente solo el día previsto.
- Fechas anteriores pendientes = caducadas.
- Editar, archivar y eliminar canales.
- Sincronización Realtime entre dispositivos.
- PWA: instalable desde navegadores compatibles.

## 1. Crear la base de datos

1. Crea un proyecto en Supabase.
2. Abre **SQL Editor**.
3. Copia y ejecuta todo `supabase.sql`.

## 2. Configurar la aplicación

Abre `config.js` y sustituye:

```js
SUPABASE_URL: "PEGA_AQUI_TU_PROJECT_URL",
SUPABASE_KEY: "PEGA_AQUI_TU_PUBLISHABLE_KEY"
```

por la URL y la **Publishable key** (o anon key si tu proyecto usa el nombre antiguo).

No pongas una `service_role` key en el frontend.

## 3. Configurar autenticación

En Supabase, revisa **Authentication > URL Configuration**.

Cuando publiques la web, añade la URL pública de tu aplicación como Site URL / Redirect URL según corresponda.

Para una prueba rápida puedes usar email + contraseña. Dependiendo de la configuración de tu proyecto, Supabase puede exigir confirmar el email antes del primer inicio de sesión.

## 4. Publicarla gratis

Como la app es estática, puedes desplegar la carpeta en cualquier hosting HTTPS para sitios estáticos, por ejemplo:

- Netlify
- Cloudflare Pages
- GitHub Pages
- Vercel

Sube **todo el contenido de esta carpeta** manteniendo juntos `index.html`, `app.js`, `styles.css`, `config.js`, `manifest.json` y `sw.js`.

## 5. Usarla en varios dispositivos

En cada ordenador/móvil:

1. Abre la misma URL pública.
2. Inicia sesión con la misma cuenta.
3. Los cambios se guardan en Supabase.
4. Realtime actualiza otros dispositivos abiertos con la misma cuenta.

## Seguridad

El navegador usa una clave pública de Supabase. La protección real está en las políticas RLS de `supabase.sql`: cada fila lleva `user_id` y solo el usuario autenticado correspondiente puede leerla o modificarla.

## Próximos upgrades razonables

- Ficha de vídeo por fecha (título, notas, miniatura, archivo, URL).
- Integración con YouTube Data API.
- Detección automática de vídeo publicado/programado.
- Estadísticas de cumplimiento por canal.
- Equipos/colaboradores y permisos.
- Vinculación con almacenamiento de archivos.
