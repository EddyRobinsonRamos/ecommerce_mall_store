# Mall Store

Tienda React + Vite que consume la API Django de `C:\proyectos en Django\api_ventas` y el microservicio Node de `C:\proyectos en NodeJS\serviciorecursosexternos` (puerto 4000) para imágenes y notificaciones.

## Funcionalidades

**Clientes**
- Registro (usuario, nombres, apellidos, correo) e inicio de sesión con JWT y renovación automática del token.
- Catálogo con búsqueda en vivo (nombre o SKU), filtro por categoría y rango de precio, chips de filtros activos y paginación numerada.
- Detalle del producto en un diálogo, con selector de cantidad.
- Carrito guardado por usuario en `localStorage`, con opción de deshacer al quitar productos.
- Pedidos: filtro por estado, detalle con línea de tiempo (pendiente → pagado → entregado), cancelación de pedidos pendientes y opción de volver a pedir.
- Notificaciones (campana en la cabecera): aviso al registrar un pedido y cuando se paga o entrega. Se actualizan cada 30 s; al hacer clic se marca como leída y se abre el pedido. Las nuevas aparecen como aviso emergente en tiempo real; el interruptor "Avisos emergentes" de la campana los desactiva (se recuerda por usuario).

**Administradores** (el rol se detecta automáticamente)
- Entran a su panel: **Dashboard** (vista inicial), **Pedidos** y **Gestión**. La tienda (catálogo y carrito) no se muestra salvo con el botón **Ver tienda** de la cabecera; **Volver al panel** regresa.
- **Dashboard** con pedidos por estado, ventas cobradas y productos vendidos, filtrable por fechas.
- Registro de pago (con forma de pago) y marcado de entrega desde el detalle del pedido.
- Creación de pedidos para un cliente desde el carrito, y edición de los productos y cantidades de un pedido pendiente.
- Pestaña **Gestión** (`#/gestion/productos|categorias|clientes`) para crear, listar, buscar y editar:
  - **Productos**: datos, precio, categoría, imagen (JPG, PNG o WEBP de hasta 5 MB) y activación/desactivación en el catálogo.
  - **Categorías**: código, nombre y descripción.
  - **Clientes**: alta de cuenta (usuario, contraseña inicial, datos y documento), edición del documento y del estado, y acceso a sus pedidos (`#/pedidos?cliente=ID`).
- Notificación "Nuevo pedido" cada vez que un cliente registra uno.

**UI/UX**: diseño *mobile-first* con barra de navegación inferior en móvil y pestañas en escritorio. Filtros en panel lateral deslizable en móvil. Tablas que se apilan en pantallas pequeñas. Estados de carga con *skeletons*, estados vacíos y de error con reintento, avisos accesibles (`aria-live`), enlace para saltar al contenido, foco visible, objetivos táctiles de 44 px. Respeta `prefers-reduced-motion` y el modo de alto contraste.

## Estructura

```
src/
  api.js            Cliente HTTP, sesión JWT, detección de rol, caché de productos
  lib.js            Formatos y hooks (useResource, useHashRoute, useStoredState…)
  components/ui.jsx Iconos, modal, toasts, paginación, cantidad, estados vacíos, imagen de producto
  components/Notifications.jsx  Campana y lista de notificaciones (microservicio)
  views/            Auth, Catalog, Cart, Orders (lista, detalle y edición), Admin (reportes), Manage (gestión)
  main.jsx          Cabecera, navegación y rutas (#/catalogo, #/carrito, #/pedidos/:id, #/admin)
  style.css         Tokens de diseño y estilos responsivos
```

## Ejecutar en PowerShell

Inicia el backend (con MySQL y migraciones listas, incluida `productos.0004_imagen_producto`) y el microservicio:

```powershell
Set-Location 'C:\proyectos en Django\api_ventas'
.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

```powershell
Set-Location 'C:\proyectos en NodeJS\serviciorecursosexternos'
npm.cmd run dev
```

En otra terminal, desde esta carpeta:

```powershell
npm.cmd ci
npm.cmd run dev
```

Abre http://localhost:5173. Las URL de los web services se definen en `.env` (copia `.env.example` si no existe):

| Variable | Uso | Valor por defecto en `.env.example` |
| --- | --- | --- |
| `DJANGO_API_URL` | URL real de la API de Django (proxy de Vite) | `http://127.0.0.1:8000/api/` |
| `MS_API_URL` | URL real del microservicio (proxy de Vite) | `http://127.0.0.1:4000/api/` |
| `VITE_API_URL` | Base que usa el navegador para Django | `/api/` |
| `VITE_MS_API_URL` | Base que usa el navegador para el microservicio | `/ms/api/` |

Si `VITE_*` es una ruta relativa, Vite la reenvía a la URL real correspondiente; si es una URL absoluta, el navegador llama directamente a ese servidor (necesita CORS). Para servir la compilación (`npm.cmd run build`) en otro servidor, pon URL absolutas en `VITE_*` antes de compilar o configura ese servidor para que reenvíe las rutas relativas del mismo modo.

### Integración con el microservicio

- **Imágenes**: el administrador elige la imagen en el formulario del producto; al guardar se sube a `POST /api/images` (GridFS) y Django guarda la URL devuelta en `imagen_url`. Al reemplazarla o quitarla se borra la anterior.
- **Notificaciones**: las crea Django (con `x-service-key`) cuando se registra un pedido y cuando pasa a pagado o entregado; la tienda las lee con `GET /api/notifications` y las marca con `PATCH /api/notifications/:id/read`. El campo `type` (`pedido:<id>`) enlaza al pedido.
- Ambos usan el JWT de Django. Configuración necesaria: `JWT_SIGNING_KEY` (Django) = `JWT_SECRET` (Node), `NODE_SERVICE_KEY` (Django) = `SERVICE_KEY` (Node), `NODE_SERVICE_URL=http://127.0.0.1:4000` (Django) y `ADMIN_ROLE=administrador` (Node).

Los productos, categorías y clientes se gestionan desde la pestaña Gestión con un usuario administrador. Los productos sin imagen (o si el microservicio no responde) muestran un ícono con un color según la categoría. Los importes se muestran en soles (PEN).
