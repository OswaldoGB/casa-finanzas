<p align="center"><img src="public/icons/app-192.png" width="84" height="84" alt="Ícono de Quipu, un cordón con tres hilos anudados"></p>

<h1 align="center">Quipu</h1>

<p align="center"><strong>Las cuentas, a la par.</strong></p>

<p align="center">Organiza el dinero del hogar, hagan planes en equipo y tengan claro qué queda por pagar.</p>

<p align="center">
  <a href="#inicio-rápido">Instalar en local</a> ·
  <a href="#despliegue-en-vercel">Desplegar en Vercel</a> ·
  <a href="#personalizar-tu-instancia">Personalizar</a>
</p>

![Ilustración de Quipu con un cordón anudado y vistas conceptuales de la app en escritorio y móvil](docs/images/quipu-cover.png)

*Ilustración de producto con datos ficticios.*

## Qué puedes hacer con Quipu

| En el día a día | Con Quipu |
| --- | --- |
| Saber cuánto queda disponible | Consulta cuentas, tarjetas, patrimonio y movimientos. Filtra por día o período y revisa los gastos por categoría. |
| Preparar el próximo pago | Controla cuotas, fechas de corte, pago de contado según el banco y abonos desde una o varias cuentas. |
| Llevar préstamos del hogar | Vincula personas y compras, registra abonos y genera estados de cuenta por tarjeta o método de pago en PDF o PNG. |
| Apartar para lo que viene | Crea metas y provisiones recurrentes con o sin tope. Adelanta un aporte puntual y conserva el calendario de los siguientes. |
| Planear juntos | Organiza compras por tienda, inventario por presentación, viajes, proyectos y recordatorios compartidos. |

Quipu usa **Next.js 16**, **TypeScript** y **Supabase**. Se puede instalar como app web en dispositivos compatibles y tiene tema claro y oscuro. Cada instancia usa su propia base de datos, con roles de administrador y miembro y permisos por módulo.

## Inicio rápido

Necesitas [Node.js 24](https://nodejs.org/), Git y un proyecto de [Supabase](https://supabase.com/) para desarrollo. Para publicar, prepara otro proyecto Supabase dedicado a producción y una cuenta de Vercel.

1. Haz un fork en GitHub y clona **tu** copia. Reemplaza `TU_USUARIO` y `TU_REPO` en el comando.

   ```bash
   git clone https://github.com/TU_USUARIO/TU_REPO.git quipu
   cd quipu
   npm ci
   ```

2. Copia [`.env.example`](.env.example) como `.env.local` y completa las [variables de entorno](#variables-de-entorno) con los datos de tu proyecto de desarrollo.

   ```bash
   cp .env.example .env.local
   ```

   En PowerShell usa `Copy-Item .env.example .env.local`.

3. Aplica las migraciones a tu Supabase de desarrollo. La referencia del proyecto aparece en su panel. Comprueba que sea la de desarrollo antes de aceptar el cambio.

   ```bash
   npx supabase login
   npx supabase link --project-ref TU_REF_DE_DESARROLLO
   npx supabase db push --dry-run
   npx supabase db push
   ```

4. En Supabase, habilita el acceso por correo y contraseña y desactiva el registro público. En **Authentication → URL Configuration**, configura `http://localhost:3000` como **Site URL** y permite `http://localhost:3000/auth/confirm`. [Guía de URLs de redirección](https://supabase.com/docs/guides/auth/redirect-urls)
5. Ejecuta `npm run dev` y abre [localhost:3000/setup](http://localhost:3000/setup) para crear el hogar y la primera cuenta administradora. Después puedes crear miembros desde **Configuración**.

### Variables de entorno

Usa las llaves del mismo proyecto Supabase en cada entorno. El código utiliza los nombres que aparecen en [`.env.example`](.env.example).

| Variable | Valor |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública `anon` del proyecto. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave privada `service_role` del mismo proyecto. Solo servidor. |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` en desarrollo o la URL HTTPS final en producción, sin barra al final. |
| `CRON_SECRET` | Secreto aleatorio para los procesos programados. Genera uno con el comando de abajo. |
| `SUPABASE_TEST_URL` | Solo para los scripts de demostración o verificación. Debe coincidir con la URL de desarrollo. |

```bash
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Guarda las claves privadas y los archivos `.env` fuera de Git. El archivo `.env.example` sirve como plantilla para cada instalación.

## Despliegue en Vercel

### 1. Prepara la base de datos

Crea el proyecto de producción en Supabase, habilita el acceso por correo y contraseña y desactiva el registro público. Desde la raíz del repositorio, enlaza y aplica las migraciones.

```bash
npx supabase login
npx supabase link --project-ref TU_REF_DE_PRODUCCION
npx supabase db push --dry-run
npx supabase db push
npx supabase migration list
```

### 2. Importa tu fork

1. En [Vercel → New Project](https://vercel.com/new), importa tu fork y selecciona **Next.js**.
2. Deja la raíz del repositorio como directorio de trabajo, usa **Node.js 24** y el comando de compilación `npm run build`.
3. Agrega las [variables de entorno](#variables-de-entorno) para **Production**. Usa las llaves de tu Supabase de producción y el dominio que tendrá esta instancia. Si todavía no tienes la URL definitiva o cambias una variable pública, actualízala y vuelve a desplegar. [Variables de entorno en Vercel](https://vercel.com/docs/environment-variables)

### 3. Configura el acceso y prueba tu instalación

- [ ] En Supabase, configura el dominio HTTPS como **Site URL** y permite `https://tu-dominio.example/auth/confirm` en **Redirect URLs**. Si habilitas recuperación por correo, configura SMTP y prueba el enlace.
- [ ] Abre `/setup` en el dominio de producción. Crea el hogar, verifica que puedes iniciar sesión y registra un movimiento de prueba.
- [ ] Revisa en Vercel los dos trabajos de [`vercel.json`](vercel.json). Se ejecutan diariamente a las **12:00 UTC** y usan `CRON_SECRET`. Uno procesa los recurrentes y el otro los recordatorios. [Límites y horarios del cron](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- [ ] Si configuraste avisos push, activa un dispositivo desde la app y prueba **Enviar aviso de prueba**.

### Notificaciones push opcionales

Con las dependencias instaladas, ejecuta `npx web-push generate-vapid-keys`. Configura el par en `NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY` y `WEB_PUSH_PRIVATE_KEY`, y usa una URL HTTPS pública o un contacto `mailto:` en `WEB_PUSH_SUBJECT`. Mantén la clave privada en el servidor. En iPhone o iPad, instala la app en la pantalla de inicio y ábrela desde ahí para activar los avisos en un dispositivo compatible. [Web Push en iOS y iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Personalizar tu instancia

| Si quieres cambiar… | Empieza aquí |
| --- | --- |
| Nombre, frase y descripción | [Configuración de marca](src/lib/brand.ts) |
| Iconos de navegador y de instalación | [Iconos de la app](public/icons) y [manifiesto](src/app/manifest.ts) |
| Colores, tipografía y animaciones | [Estilos globales](src/app/globals.css) |
| Menús y accesos | [Navegación](src/components/app-shell/nav.ts) |
| Reglas de negocio y módulos | [Especificación funcional](docs/SPEC.md) |

Para ver un hogar de ejemplo, agrega `SUPABASE_TEST_URL` al entorno de desarrollo y ejecuta `node --env-file=.env.local scripts/seed-dev.mjs --confirmar`. El script crea datos ficticios con el prefijo **Demo ·**.

Para verificar cambios, usa `npm run check` y `npm run build`. Si cambias el esquema, agrega una migración nueva, pruébala en desarrollo y regenera los tipos con `npm run db:types` desde el proyecto enlazado. Los scripts `verify-*.mjs` están destinados a desarrollo.

### Datos y mantenimiento

- Conserva los entornos de desarrollo y producción separados y usa las políticas RLS de Supabase para controlar el acceso.
- Mantén privados los buckets `receipts` e `inventory`. Descarga un respaldo JSON desde **Configuración** y guarda por separado los objetos privados de Storage y los datos de acceso necesarios para tu recuperación.
- Si una instancia deja de responder, verifica primero el estado del proyecto de Supabase y los registros del último despliegue de Vercel.

## Detalles de uso

<details>
<summary>Recordatorios, notas y avisos</summary>

El módulo **Recordatorios** permite notas sin fecha, tareas puntuales y repetición
por días, semanas, meses, años o kilometraje manual. **Ya lo realicé** guarda lo
hecho y prepara la próxima ocasión. Completar conserva el historial; posponer no
modifica el calendario fijo original. No se generan gastos ni lecturas automáticas.

Los registros son personales por defecto. Compartirlos con el hogar también comparte
su historial. El permiso **Recordatorios** se asigna desde Configuración; incluso el
administrador solo puede consultar sus propios registros personales y los compartidos.
Los respaldos respetan esa privacidad y no incluyen dispositivos ni claves push.

En **Notificaciones**, cada persona decide si recibe avisos compartidos y activa
cada dispositivo mediante un botón. En iPhone/iPad, hay que añadir la app a inicio
y abrirla desde allí. El texto del teléfono es genérico; los detalles requieren sesión.
Cerrar sesión desactiva la vinculación de ese navegador. Una prueba solo se envía
al pulsar **Enviar aviso de prueba** en el dispositivo activado.

Para un fork, genera un par VAPID con la biblioteca `web-push` instalada y configura
`NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY` y `WEB_PUSH_SUBJECT` (URL
HTTPS pública del proyecto o contacto mailto). Nunca publiques la clave privada.
Las dos claves deben corresponder al mismo par; cambiarlo requiere reactivar las
suscripciones del navegador. El archivo `/sw.js` es público y no guarda páginas
privadas para usarlas offline.

`/api/cron/reminders` utiliza el mismo `CRON_SECRET` y se ejecuta independientemente
del cron financiero a las 12:00 UTC, aproximadamente las 06:00 en El Salvador.
Los avisos predeterminados son 7 días antes, 1 día antes y el mismo día. No se
prometen alarmas al minuto exacto ni entrega si el sistema bloquea notificaciones.
Una notificación ya entregada al teléfono puede permanecer tras completar la tarea;
su enlace consulta siempre el estado vigente.
[Restricciones del cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) y
[Web Push en iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

</details>

<details>
<summary>Viajes y compras por lugar</summary>

En **Viajes** puedes organizar fechas, destino, participantes, menús y actividades
por día. Cada viaje utiliza un proyecto como vínculo financiero: su gasto real
se calcula con los movimientos confirmados, incluso anticipos anteriores al viaje.
El permiso de **Proyectos** también controla Viajes.

Las cuatro vistas son **Resumen**, **Por día**, **Presupuesto** y **Compras**.
Un producto puede vincularse a varias actividades sin copiarse en la lista.
La cantidad requerida se separa de la cantidad que compras (por ejemplo, paquetes).
**Ya lo tenemos** y **No comprar** resuelven artículos sin crear gastos.

Las listas admiten lugares como Selectos, PriceSmart y Panadería. Cada lugar tiene
su carrito; **Registrar compra** genera un movimiento solo para sus artículos,
con cuenta o tarjeta, categoría y fecha. Puedes volver al mismo lugar y registrar
otra compra sin repetir los productos pagados. Los pendientes quedan en la misma
lista. Los precios incluyen impuestos.

Los conceptos generales del viaje permiten registrar pagos o vincular gastos
existentes. Desmarca **Este pago completa el concepto** para anticipos; el restante
será una proyección. Al completarlo, la diferencia muestra ahorro o sobrecosto.
Los gastos también se reflejan en su presupuesto mensual, sin duplicarse.

Las compras anteriores se conservan. Para corregir un desglose pagado, corrige
su movimiento autorizado y registra nuevamente la compra. Borrar un movimiento
de compra restaura solo sus artículos; las demás compras permanecen intactas.
CSV, Excel y respaldo incluyen los nuevos vínculos y estados.

</details>

## Licencia

El repositorio todavía no declara una licencia de código abierto. Consulta al titular antes de reutilizar, modificar o redistribuir el código.
