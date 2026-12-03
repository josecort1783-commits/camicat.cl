# Cierre del cobro en Camicat

El catálogo público puede operar por cotización mientras se completa esta lista. Una referencia de precio no autoriza un cobro. El flujo técnico de Webpay Plus de integración no es una venta y no valida el comercio en producción.

## Antes de habilitar

1. Juany y Gabriel deben confirmar precio final CLP y stock para cada SKU y color que se ponga a la venta. Una variante sin dato confirmado sigue a cotización; no copiar automáticamente stock de otro color. Confirmar quién recibe pedidos y costos/plazos de retiro y despacho.
2. Verificar con Transbank la validación del comercio propio y la cuenta de abono. Un código público de integración no sirve como código del negocio. Cargar credenciales de producción por el portal correspondiente, nunca por chat, repositorio ni código público. Verificar que las rutas de pruebas mantengan destino exclusivamente de integración.
3. Habilitar un entorno de aceptación separado de producción, con acceso restringido, datos ficticios, base o esquema aislado y destinatarios de prueba explícitos. Confirmar en Webpay de integración los casos aprobado, rechazado, cancelado, retorno repetido y cierre después de que el retorno haya llegado. Comprobar importe, orden y sesión contra Transbank antes de representar una compra como pagada. Cerrar la pestaña **antes** de que llegue la devolución no equivale a un retorno procesado; documentarlo como pendiente de conciliación.
4. Contrastar el mismo código, SKU/color, cantidades, precios, despacho y total entre el registro, administrador, enlace privado y ambos correos. Verificar una copia en cada bandeja autorizada, no solo la aceptación del proveedor. En rechazo/cancelación no debe existir aviso pagado ni enlace de seguimiento activo.
5. Probar el correo compartido aprobado y verificar el ingreso, la recuperación y el cierre de sesión desde el panel. Las personas dueñas deben controlar esa bandeja y sus métodos de recuperación. No compartir la cuenta personal de José.

## Operación para el taller

- Panel: [Administrador de Camicat](https://www.camicat.cl/admin). Si no recuerdas la clave, abre **Crea o recupera tu contraseña** desde la pantalla de ingreso.
- En **Pedidos**, busca el código CAM que también aparece en el correo. Primero confirma el estado de pago: cotización recibida, pendiente de pago y pagado no significan lo mismo.
- En un pedido pagado, revisa color, cantidad, modalidad y destino antes de marcar **Preparando**. Para retiro, informa lugar/horario y elige **Listo para retirar**. Para despacho, informa transportista y seguimiento y marca **Enviado** cuando corresponda. No publiques el enlace privado de la clienta en redes ni lo compartas con terceros.
- Si el envío de correo muestra un error, revisa el estado de los avisos en el pedido. Reintenta el aviso, no la compra. No interpretes un aviso “aceptado por el servicio” como prueba de que llegó a la bandeja.

Documentación: [Webpay Plus](https://www.transbankdevelopers.cl/documentacion/webpay-plus) · [Configuración y validación de Transbank](https://www.transbankdevelopers.cl/documentacion/como_empezar).
