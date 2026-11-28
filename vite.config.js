import { defineConfig, loadEnv } from 'vite'

/** Lee una variable obligatoria del .env y falla con un mensaje claro si falta. */
function required(env, name) {
  const value = env[name]?.trim()
  if (!value) throw new Error(`Falta la variable ${name} en el .env (ver .env.example).`)
  return value.endsWith('/') ? value : value + '/'
}

/** Regla de proxy: lo que el navegador pide en `publicBase` se reenvía a `targetUrl`.
 *  Si `publicBase` es una URL absoluta, el navegador va directo y no hace falta proxy. */
function proxyRule(publicBase, targetUrl) {
  if (!publicBase.startsWith('/')) return {}
  const target = new URL(targetUrl)
  return {
    [publicBase]: {
      target: target.origin,
      changeOrigin: true,
      rewrite: path => target.pathname + path.slice(publicBase.length),
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['DJANGO_', 'MS_', 'VITE_'])
  const proxy = {
    // Django: VITE_API_URL → DJANGO_API_URL
    ...proxyRule(required(env, 'VITE_API_URL'), required(env, 'DJANGO_API_URL')),
    // Microservicio Node (imágenes y notificaciones): VITE_MS_API_URL → MS_API_URL
    ...proxyRule(required(env, 'VITE_MS_API_URL'), required(env, 'MS_API_URL')),
  }
  return {
    esbuild: { jsx: 'automatic' },
    server: { proxy },
    preview: { proxy },
  }
})
