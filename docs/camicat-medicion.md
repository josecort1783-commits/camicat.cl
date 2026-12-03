# Medición opcional de CamiCat

En producción, la instrumentación se mantiene apagada con `data-measurement-provider="off"` en `public/index.html` y en el HTML de `server/catalog-seo.mjs`. El script queda inerte en una plantilla cuando está apagado. Para un despliegue autorizado, cambia el atributo y quita el contenedor `template` de la portada; en las fichas el cambio de la constante `measurementProvider` hará eso automáticamente. No se confirmó un plan ni un script publicado desde la cuenta. La ruta antigua respondió 404; **eso no excluye una ruta nueva**. Obtén la URL relativa del script para HTML en [Analytics del proyecto](https://vercel.com/josecort1783-6621/camicat_tienda_vercel/analytics). La [guía oficial de Analytics](https://vercel.com/docs/analytics/quickstart) permite un prefijo único; pásalo como `data-measurement-script="/PREFIJO/script.js"` en ambos lugares. No añadas otro snippet que salte la preferencia de privacidad. Prueba antes en un despliegue de prueba y revisa Network y Events.

- Si el uso está cubierto y solo se permiten visitas, activa `vercel-pages`: portada, categorías y fichas cuentan páginas vistas; sin eventos personalizados.
- Si el plan y el gasto están autorizados, activa `vercel`: además se registra el embudo descrito abajo. Según [precios oficiales](https://vercel.com/docs/analytics/limits-and-pricing), Hobby ofrece 50.000 vistas al mes y no admite eventos personalizados. [Pro parte en US$20 al mes antes de impuestos](https://vercel.com/pricing), admite eventos personalizados y cobra US$0,03 cada mil eventos, sujeto al crédito mensual del plan. No se contrató ni se cambió el plan.
- Comprueba que sin aceptación no se descargue el SDK, que “No medir” detenga la captura, que GPC no envíe nada y que al abrir un pedido privado no se registren visitas.

## Eventos e interpretación

| Evento | Cuándo | Propiedades |
| --- | --- | --- |
| `catalog_open` | La colección entra a la vista o se pulsa su enlace, una vez por página | Ninguna |
| `category_open` | El visitante abre una categoría publicada o cambia a un filtro de categoría | `category` |
| `jewelry_view` | Se abre una ficha pública o un detalle dentro de la tienda | `sku`, `category` |
| `variant_select` | Se elige otro color | `sku` exacto de la variante, `category` |
| `cart_add` | Se agrega una unidad efectivamente | `sku`, `category` |
| `quote_requested` | El servidor guarda una solicitud no lista para pagar | `kind` |
| `checkout_ready` | El servidor guarda un pedido de catálogo confirmado para ir al pago | `kind` |

Los dos últimos se cuentan una vez por solicitud confirmada en esa pestaña. **Ninguno es una compra.** Las ventas verificadas se revisan en **Panel → Pagos**, donde la confirmación proviene del servidor y Webpay. Los recuentos de Analytics cubren solo visitas con permiso y no deben compararse como totales absolutos de pedidos. No se mide el monto ni el medio de pago.

La preferencia de privacidad es independiente del consentimiento para gestionar el pedido. El visitante puede revocarla desde el pie de página; GPC mantiene la medición apagada. El script no se instala en pago, seguimiento o admin; no se envían búsquedas, nombres, correos, direcciones, códigos de pedido, tokens, productos personalizados ni URLs privadas. Los parámetros y fragmentos de la tienda se descartan; referencias con rutas arbitrarias o parámetros se excluyen por precaución.

Las fichas con enlace propio usan el mismo SKU público del carrito. Pasar desde esa ficha a “Ver esta pieza en la tienda” no vuelve a contar la apertura automática del mismo SKU. Las vistas se ven en la pestaña Pages y el origen en Referrers; Events muestra los pasos y permite filtrar por categoría o SKU. No compares los pasos como un embudo individual: las visitas consentidas son una muestra y el recuento de compras verificadas del administrador abarca todos los pedidos.

Para probar sin contaminar datos, simular el script de Analytics y el API de pedidos en local. En producción, tras autorizar la activación, verificar únicamente una navegación pública consentida en el panel Events.
