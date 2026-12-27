# Fotografías de incidencias en Vercel

La versión web consulta `/api/foto` en el mismo dominio. La función presenta la sesión de Firebase del sereno a Storage y devuelve la evidencia sin guardarla en caché. Las fotos antiguas con enlace de descarga conservan su compatibilidad.

Para el repositorio web, coloca estos tres archivos en la raíz del proyecto de Vercel, conservando las carpetas de la lista.

- `index.html`
- `api/foto.mjs`
- `lib/foto.cjs`

El HTML ya está compilado. Si el repositorio contiene solo el panel, usa el preset **Other** y deja el directorio raíz en `.`. Si el panel está dentro de un repositorio mayor, el directorio raíz de Vercel debe ser la carpeta que contiene el HTML y `api`.

Después del despliegue, `/api/foto` debe responder HTTP 401 al abrirlo sin sesión. Luego inicia sesión en el panel y revisa una incidencia con fotografía.

Fuentes de configuración en la [guía de funciones Node.js de Vercel](https://vercel.com/docs/functions/runtimes/node-js).

## Aviso sonoro y cierre de SOS

Al pulsar **Ingresar** se prepara el audio del navegador. El panel abre **Mapa SOS** y activa automáticamente el aviso cuando hay SOS nuevos. El aviso continúa al cambiar de sección o de filtro y se detiene cuando el último SOS nuevo pasa a **En atención**. Si el navegador bloquea el audio, el panel ofrece **Reintentar audio**. Mantén la página abierta y el dispositivo con sonido.

Para finalizar un SOS, escribe qué fue atendido. El panel guarda el texto en `motivoAtencion` y lo muestra en **Finalizados**. Los SOS históricos sin ese campo siguen disponibles. Las reglas de `validation/firestore.rules` corresponden al entorno local de pruebas.
