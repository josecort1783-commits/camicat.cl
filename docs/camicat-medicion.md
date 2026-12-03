# Medición opcional de CamiCat

La instrumentación se mantiene apagada con `data-measurement-provider="off"`. En producción no se confirmó Web Analytics habilitado: su ruta de script devolvió 404 al revisarla. No habilitar un plan, una integración pagada ni un despliegue solo para probar. Cuando el dueño apruebe la configuración y condiciones, revisar [Analytics del proyecto](https://vercel.com/josecort1783-6621/camicat_tienda_vercel/analytics), verificar disponibilidad de eventos personalizados en su plan y cambiar el atributo a `vercel` en una vista previa antes de producción.

## Eventos e interpretación

| Evento | Cuándo | Propiedades |
| --- | --- | --- |
| `catalog_open` | La colección entra a la vista o se pulsa su enlace, una vez por página | Ninguna |
| `category_open` | El visitante cambia a una categoría autorizada | `category` |
| `jewelry_view` | Se abre una ficha | `sku`, `category` |
| `variant_select` | Se elige otro color | `sku` exacto de la variante, `category` |
| `cart_add` | Se agrega una unidad efectivamente | `sku`, `category` |
| `quote_requested` | El servidor guarda una solicitud no lista para pagar | `kind` |
| `checkout_ready` | El servidor guarda un pedido de catálogo confirmado para ir al pago | `kind` |

Los dos últimos se cuentan una vez por solicitud confirmada en esa pestaña. **Ninguno es una compra.** Las ventas verificadas se revisan en **Panel → Pagos**, donde la confirmación proviene del servidor y Webpay. Los recuentos de Analytics cubren solo visitas con permiso y no deben compararse como totales absolutos de pedidos. No se mide el monto ni el medio de pago.

La preferencia de privacidad es independiente del consentimiento para gestionar el pedido. El visitante puede revocarla desde el pie de página; GPC mantiene la medición apagada. El script no se instala en pago, seguimiento o admin; no se envían búsquedas, nombres, correos, direcciones, códigos de pedido, tokens, productos personalizados ni URLs privadas. Los parámetros y fragmentos de la tienda se descartan; referencias con rutas arbitrarias o parámetros se excluyen por precaución.

Para probar sin contaminar datos, simular el script de Analytics y el API de pedidos en local. En producción, tras autorizar la activación, verificar únicamente una navegación pública consentida en el panel Events.
