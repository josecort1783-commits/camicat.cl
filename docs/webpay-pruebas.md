# Webpay Plus: integración de prueba

Esta entrega conecta exclusivamente el ambiente de integración de Transbank. No habilita cobros reales ni certifica la tienda. La compra del catálogo sigue siendo una solicitud de cotización, con precios referenciales y entrega por confirmar.

## Probar desde el panel

1. Entrar a https://www.camicat.cl/admin con una cuenta autorizada de José o Juany. Si está configurado MFA, verificarlo.
2. En **Webpay · pruebas**, pulsar **Comprobar conexión** y luego **Abrir pago de prueba**.
3. Completar el formulario alojado en `webpay3gint.transbank.cl` exclusivamente con las tarjetas públicas de integración.
4. Revisar el comprobante de CamiCat. Conservar orden, fecha, resultado y autorización cuando exista.
5. Repetir el flujo para aprobación, rechazo y cancelación. No presentar casos simulados por las pruebas unitarias como transacciones ejecutadas en Transbank.

El monto de esta prueba técnica es fijo: **$1.000 CLP simulados**. No corresponde a un producto ni crea un pedido, correo comercial o reserva de stock. Los datos de tarjetas se introducen en Transbank, nunca en CamiCat.

| Caso público | Tarjeta de integración | Otros datos |
| --- | --- | --- |
| Crédito aprobado | VISA 4051 8856 0044 6623 | CVV 123; vencimiento futuro |
| Crédito rechazado | Mastercard 5186 0595 5959 0568 | CVV 123; vencimiento futuro |
| Débito aprobado | 4051 8842 3993 7763 | Seguir el simulador |

En la autenticación bancaria del simulador: RUT público `11.111.111-1`, clave pública `123`. No usar tarjetas ni claves bancarias reales.

## Configuración y límites

Variables del servidor Vercel: `CAMICAT_WEBPAY_TEST_ENABLED=true`, `CAMICAT_WEBPAY_MODE=integration`, `CAMICAT_WEBPAY_TEST_COMMERCE_CODE=597055555532`, `CAMICAT_WEBPAY_TEST_API_KEY` y `CAMICAT_WEBPAY_TEST_SIGNING_KEY`. Las dos últimas se almacenan como sensibles, sin prefijos públicos. Para apagar las pruebas cambiar la primera a `false` y redesplegar.

La API exige una sesión verificada por Supabase, correo autorizado, membresía y nivel MFA cuando corresponda. El servidor fija monto, host y retorno HTTPS; firma la identidad de la prueba con vencimiento. Verifica monto, orden y sesión contra Transbank antes de mostrar aprobación. Una respuesta aprobada requiere estado `AUTHORIZED` y código `0`. Un reintento consulta el estado antes de intentar confirmar. Los comprobantes no se indexan ni se guardan en caché.

Este flujo es deliberadamente una prueba técnica independiente. No hay un libro persistente de pagos de pedidos; ese registro, el cálculo de montos finales en servidor, la reserva de inventario, entrega, conciliación y correos de pago confirmado son requisitos pendientes para conectar Webpay al checkout comercial. Cambiar solamente credenciales no completa esa fase.

## Evidencia ejecutada el 30 de noviembre de 2026, hora de Chile

Se crearon tres transacciones contra la API real del ambiente de integración, usando el módulo del servidor. Se completaron en el navegador de Transbank con tarjetas públicas y retornaron al endpoint desplegado en `www.camicat.cl`. Después se consultó nuevamente su estado directamente en Transbank.

| Caso | Orden | Estado de Transbank | Respuesta | Resultado en CamiCat |
| --- | --- | --- | --- | --- |
| VISA pública | CT3409daeb0a35c0ff87f1 | AUTHORIZED | 0 | Prueba aprobada |
| Mastercard pública | CT1372d938cc3490fffd88 | FAILED | -1 | Prueba rechazada |
| Cancelación del formulario | CT8111ab172cbae84ad5d2 | INITIALIZED, sin confirmación | Sin código | Prueba cancelada |

Los tres montos fueron $1.000 simulados. La cancelación no invoca confirmación; por eso Transbank conserva inicialmente `INITIALIZED`.

- [Resultados sanitizados de la consulta](webpay-evidencias/resultados.json).
- [Captura de aprobación](webpay-evidencias/aprobada.jpg).
- [Captura de rechazo](webpay-evidencias/rechazada.jpg).
- [Captura de cancelación](webpay-evidencias/cancelada.jpg).

Pruebas automáticas: 29 casos del sitio/servidor y 32 del administrador, todos aprobados. Incluyen monto y orden alterados, estado firmado inválido, retorno duplicado, control de origen, membresía, MFA, cierre de sesión y destino de producción rechazado. Los casos unitarios de timeout y reintento usan respuestas simuladas; no son casos adicionales ejecutados en Transbank. La API desplegada devuelve `401 staff_only` a una visita sin sesión, con `no-store` y `noindex`.

Pendiente de verificación manual: abrir la herramienta con una sesión real del administrador. Este navegador mostró la pantalla de acceso, por lo que no se afirmó haber probado ese ingreso ni se modificaron contraseñas. Tampoco se ejecutaron débito, cuotas, expiración real ni todos los casos que pueda exigir el validador. Estas evidencias parciales no equivalen a una certificación del checkout comercial.

## Validación de Transbank

El formulario enlazado desde la documentación oficial, https://form.typeform.com/to/ibXdg6Av?typeform-medium=embed-snippet, informa que existe un validador actualizado: https://validador.transbankdevelopers.cl/ . Allí se comienza con el **código de comercio propio** entregado a Juany. El código público 597055555532 sirve para las pruebas, no para identificar a CamiCat en producción.

Preparar datos del comercio y responsable técnico, logo real, órdenes y fechas de los casos ejecutados y los antecedentes que solicite el validador. No se ha enviado la solicitud ni se declara aprobación de Transbank. La validación debe corresponder a la integración comercial terminada y a los casos solicitados por Transbank, no solo a este diagnóstico técnico.

Después de la conformidad de Transbank se configura el código propio y su API Key de producción por un medio seguro. El código de esta herramienta rechaza expresamente el modo producción; el checkout comercial requerirá su implementación y revisión independiente.

Fuentes oficiales consultadas: [Cómo empezar](https://www.transbankdevelopers.cl/documentacion/como_empezar), [documentación técnica de Transbank](https://github.com/TransbankDevelopers/transbank-developers-docs/blob/master/referencia/webpay/README.md). El formulario actual y sus instrucciones prevalecen sobre el repositorio documental archivado.
