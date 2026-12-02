# Catálogo fotográfico y estudio 3D

Se integraron 31 fotografías reales enviadas por los dueños: 29 de los siete archivos ZIP del 1 de diciembre y dos fotografías sueltas. Los originales de WhatsApp no se alteraron. Las copias WebP conservan sus colores, fondos y detalles; únicamente se orientaron según EXIF, se limitaron a 810 × 1440 y se comprimieron para la web.

`public/workshop-photos.mjs` agrupa las fotografías en ocho familias visuales y define el punto de atención y aumento de cada encuadre. Los títulos son descripciones visuales; no son nuevos nombres comerciales confirmados. El recuadro puede recortar fondo alrededor de la pieza. La vista ampliada usa `object-fit: contain` y permite ver la fotografía completa, además de pasar entre colores y vistas. Cada consulta de WhatsApp incluye el diseño, el color y la URL de la fotografía elegida.

Faltan precios, existencias, medidas y materiales específicos confirmados. Estas fotografías se presentan para consulta y no crean productos comprables ni alteran el catálogo publicado en Supabase. Para editar las familias visuales se modifica el manifiesto; todavía no se administran desde el panel. El catálogo existente sigue usando su administrador.

El estudio 3D tiene cuatro modelos ilustrativos, incluido un anillo tejido inspirado en las referencias recibidas. No son escaneos ni reproducciones exactas de los productos. La cámara encuadra la esfera envolvente de cada modelo en pantalla vertical u horizontal, conserva la proporción del zoom al cambiar el tamaño y centra cada modelo. Se puede girar, acercar, reiniciar y cambiar colores y acabado ilustrativos. La rotación automática empieza únicamente por decisión de la persona y se detiene al manipular la pieza. Se conserva el renderizador de respaldo para equipos sin WebGL.

## Verificación

- 58 pruebas de tienda y servidor, incluidas tres nuevas pruebas para las 31 fotografías, la consulta específica y el encuadre matemático de los cuatro modelos.
- 41 pruebas de administrador e integración. Se actualizó la prueba del estudio para importar el nuevo cálculo de cámara y comprobar el título directo del collar.
- Revisión en WebKit, anchos 320, 390, 768 y 1440 px: ocho tarjetas, carga y cambio de las 31 fotos, ampliación y navegación, cuatro modelos WebGL, controles y cierre. Sin errores de JavaScript ni desbordamiento horizontal en esas pruebas.
- No se iniciaron cobros reales ni se cambiaron precios o stock en la base de datos.
