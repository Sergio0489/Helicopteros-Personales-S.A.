# Inventario

## Funcionamiento

Inventario se integra como una página del Apps HP y guarda sus datos dentro del respaldo operativo existente en Firebase, mediante `accountRegistration`.

- El catálogo conserva los productos y referencias del archivo anterior.
- Los demás cargos no reciben acceso automático a Inventario ni a sus costos. El Director habilita cada página y los costos desde Roles y permisos.
- La carga inicial de solo catálogo usa `drafts/inventario-aeronaves/catalogo-productos-sin-saldos.json`: contiene únicamente las dos hojas de productos, sin cantidades, saldos, precios, lotes ni movimientos. Las 75 filas de origen se agrupan en 71 productos por código; las descripciones alternativas se conservan para consulta.
- La página muestra todos los productos autorizados por defecto, permite buscar por código o descripción y ofrece “Ver todos” para limpiar el filtro. Los productos sin conteo se muestran como “Sin conteo”, no como existencias confirmadas.
- Quienes tienen permiso de edición del catálogo pueden modificar la ficha del artículo. Si ya hay lotes o movimientos, el código y la unidad quedan protegidos; la descripción se puede corregir.
- Cada ingreso se registra como un lote con fecha, proveedor y referencia. Cada artículo del lote tiene cantidad y precio unitario; sus subtotales forman el total del lote.
- Cada entrega registra fecha y hora del servidor, aeronave, artículo, cantidad, lote, persona que entrega y persona que recibe. La existencia se descuenta de ese lote.
- El costo asignado se calcula desde el precio del lote. Los precios históricos se mantienen en USD 0.00.
- El informe filtra por aeronave y rango de fechas, y muestra artículos y gasto.
- El historial del libro se importa sin convertir sus saldos antiguos en existencias disponibles. El Director registra un conteo físico actual; se puede repetir y cada ajuste queda en el historial. Cantidades iniciales sin precio quedan en USD 0.00.
- Las fechas históricas que no se pueden interpretar se guardan vacías. Se conserva la hoja y fila fuente para poder revisar el dato.
- El sufijo `BL` de los movimientos antiguos se concilia contra las matrículas actuales; las selecciones y los informes usan las matrículas de la flota del Apps HP.

## Archivos fuente y privacidad

El libro original y la extracción bajo `drafts/inventario-aeronaves/` son material de migración local. El repositorio y GitHub Pages son públicos, así que esa carpeta está excluida de Git. El importador de catálogo toma únicamente las dos hojas de productos del JSON dedicado; no carga cantidades, precios ni movimientos. Las hojas de aeronaves y mantenimiento no se cargan a Firebase. El importador de historial es una ruta distinta y solo está disponible con el inventario vacío.

## Destino y orden de activación

Destino definido para la interfaz: GitHub Pages del repositorio `Sergio0489/Helicopteros-Personales-S.A.`, con `main` como rama principal y los archivos estáticos desde la raíz. La URL de la aplicación ya está configurada en las funciones como `https://sergio0489.github.io/Helicopteros-Personales-S.A./`. El repositorio no tiene un flujo de Actions que publique Pages; la fuente exacta configurada en *Settings → Pages* debe comprobarse al preparar una publicación.

Destino definido para los datos y reglas de negocio: proyecto Firebase `helicopteros-personales`, codebase `accounts`, función `accountRegistration` en `us-central1`. `firebase.json` no configura Firebase Hosting.

Cuando se autorice la publicación:

1. Integrar y revisar el cambio de Inventario en `main`, conservando los demás cambios locales y sin agregar `drafts/inventario-aeronaves/`.
2. Publicar primero `accountRegistration`, que valida permisos, costos, lotes, conteos y movimientos:

   ```sh
   firebase deploy --only functions:accounts:accountRegistration --project helicopteros-personales
   ```

3. Publicar después los archivos de interfaz por GitHub Pages y comprobar acceso de Director, permisos por cargo, entradas por lote, entrega y reporte.
4. Con la sesión de Director, importar una vez el JSON local y registrar el conteo físico actual. No se carga información operativa a Firebase antes de esa acción.

La carpeta de fuente permanece local; no se incluye en la publicación estática ni en el despliegue de Firebase.
