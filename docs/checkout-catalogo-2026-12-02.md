# Compra, catálogo real y pagos · 2 de diciembre de 2026

## Cambios

- Un solo catálogo editable: 26 fichas, 31 fotografías reales. El catálogo de ocho productos de prueba se retira de la tienda y del panel; su revisión anterior queda en el historial de la base de datos. Los pedidos anteriores no se borran.
- Nombres descriptivos provisionales, sin inventar piedras, medidas, precios ni stock. Precio 0 se presenta como «Consultar precio», nunca como compra gratuita. El dueño puede cambiar nombre, categoría, precio, stock, fotografía, otras vistas y encuadre desde el editor.
- Correo obligatorio y consentimiento para avisos del pedido en el formulario de compra. No se guardan los datos personales del formulario en el almacenamiento local.
- Pedido → revisión del total/entrega → pago Webpay → confirmación agradecida → seguimiento privado. Retiro con precio y stock publicados puede pagarse directamente. Despacho y encargos personalizados requieren confirmación del total y condiciones por Camicat.
- La página de pago usa un enlace privado o un recibo firmado en una cookie Secure/HttpOnly. El retorno elimina el token bancario de la URL visible. Páginas y API de pago no se indexan ni cachean.
- El servidor toma el importe de la base de datos, valida orden/sesión/monto/respuesta de Webpay y registra el pago una sola vez. Hay una reserva de stock mientras se prepara/verifica el pago. Los retornos duplicados no vuelven a confirmar ni descuentan stock dos veces.
- Después de un pago aprobado se descuentan del carrito local las piezas compradas, una sola vez. Otras piezas del carrito se conservan.
- «Pagos» sustituye a las pruebas técnicas en la navegación del panel: últimos 100 intentos, monto pagado, estado, pedido, fecha, autorización y filtros. No representa el abono bancario ni incluye el pago técnico de $50 realizado anteriormente.
- Preparación, retiro y despacho requieren un pago confirmado. El panel permite editar la entrega de una cotización antes de habilitar su pago; cambiar el total o dirección durante un pago activo queda bloqueado.

## Avisos por correo

La cola transaccional conserva avisos de recepción, confirmación del total, pago y cambios de preparación/entrega. Un trabajo cada dos minutos reintenta avisos; usa firma temporal, bloqueo de trabajo e idempotencia del proveedor para evitar duplicados. Los avisos pendientes del catálogo retirado pasan a revisión, sin envío automático.

El código y el trabajo programado están implementados. El envío real necesita configurar Resend. No debe presentarse como operativo hasta verificar una recepción real.

En los secretos de la función de Supabase configurar, por un canal seguro:

- `CAMICAT_RESEND_API_KEY`: clave del proveedor con permiso de envío.
- `CAMICAT_ORDER_FROM`: remitente de un dominio validado en Resend, por ejemplo `Camicat <pedidos@camicat.cl>` únicamente si ese dominio ya está validado.

No poner estas claves en el repositorio, en el código del navegador ni en mensajes de chat. Después verificar `emailConfigured`, hacer un pedido controlado y comprobar recepción en cliente y dueños. «sent» significa aceptación del proveedor; no demuestra por sí solo entrega en la bandeja. El acceso a Google/Resend quedó bloqueado por la revisión automática de acceso: no se eludió ese bloqueo.

## Pruebas y límites

- 62 pruebas de tienda y servidor; 41 del administrador, todas aprobadas.
- Prueba integrada con PostgreSQL embebido y gateway simulado: total tomado del servidor, exclusión de intentos simultáneos, retorno repetido, descuento de stock una sola vez, recuperación del enlace tras retorno no aprobado, cookies manipuladas/caducadas y aislamiento de permisos.
- WebKit a 320, 390, 768 y 1440 px: correo obligatorio, pedido antes de pago, seguimiento sólo después, carrito liquidado una sola vez, edición de precio/stock/encuadre y navegación del panel. Sin errores JavaScript ni desborde horizontal en estos escenarios.
- La vista de editor local se prueba con datos simulados, sin ingresar a cuentas ni modificar productos reales durante QA.
- No se realizaron nuevos cobros con tarjeta real, ni se simularon entregas de correo exitosas en producción.
- El 3D sigue siendo ilustrativo, con esa indicación visible; no es un escaneo de los productos fotografiados.

## Qué falta para vender estas piezas

1. Confirmar precios, existencias y datos de materiales/medidas con Juany y Gabriel; guardarlos y publicar el catálogo en el panel.
2. Conectar el remitente de Resend y verificar correo de cliente y dueños.
3. Hacer una compra real controlada de extremo a extremo, con autorización del pagador, y contrastar el pago en Transbank. El depósito depende del contrato y cuenta de abono del comercio.
4. Confirmar los costos/plazos de despacho que usará Camicat. Mientras tanto se confirman individualmente antes del pago.
