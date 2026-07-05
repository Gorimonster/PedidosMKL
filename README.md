# App de Pedidos — Guía paso a paso

Esta es la versión completa: varios empleados levantan pedidos o cotizaciones
desde sus celulares Android, todo se sincroniza en vivo por Firebase, cada
uno recibe un folio automático, y puedes descargar un PDF tipo ticket de
cualquier pedido.

Son 3 pasos: **(1) crear tu base de datos gratis, (2) conectarla a la app,
(3) publicar la app e instalarla en los celulares.**

---

## Paso 1 — Crear tu proyecto gratis en Firebase (10 min)

1. Entra a **https://console.firebase.google.com** con tu cuenta de Google.
2. **"Agregar proyecto"** → nómbralo (ej. `pedidos-mi-negocio`) → créalo (no
   necesitas Google Analytics).
3. Menú izquierdo → **Compilación → Firestore Database** → **"Crear base de
   datos"** → ubicación más cercana → modo **"Producción"**.
4. **Compilación → Authentication** → pestaña **"Sign-in method"** → habilita
   **"Anónimo"**.
5. En Firestore, pestaña **"Reglas"**, reemplaza el contenido por esto y
   publica:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

   Esto cubre las 5 colecciones que usa la app: `products`, `orders`,
   `counters` (consecutivo del folio del día), `staff` (lista de quién
   atiende), y `productLog` (historial de altas/bajas de productos).

6. **Configuración del proyecto** (engrane) → **"Tus apps"** → ícono **`</>`**
   (Web) → nómbrala (ej. `pedidos-web`) → **"Registrar app"**.
7. Copia los 6 valores que te da (`apiKey`, `authDomain`, `projectId`,
   `storageBucket`, `messagingSenderId`, `appId`).

---

## Paso 2 — Conectar la app

1. Abre **`app.js`** con cualquier editor de texto.
2. Al principio reemplaza cada `"PEGA_AQUI"` con el valor correspondiente
   del paso anterior.
3. En la misma zona, completa también:
   - `BUSINESS_NAME`, `BUSINESS_PHONE`, `BUSINESS_ADDRESS`,
     `BUSINESS_WEBSITE` (déjalo como `""` si no tienes página web) — todo
     esto aparece en el encabezado del PDF del ticket.
   - `OTHER_PRODUCTS` — la lista de productos que se muestra como aviso al
     final del PDF. Ya viene con los que nos diste de ejemplo; agrega,
     quita o edita las líneas que quieras (cada una entre comillas y
     separada por coma).
   - `CONFIG_PIN` — el PIN de 4 dígitos para poder editar la lista de
     "Quién atiende" desde la pestaña Configuración. **Anótalo en un lugar
     seguro** (como la clave del wifi) — no hay forma de recuperarlo desde
     la app si lo olvidas; para verlo de nuevo, siempre puedes volver a
     abrir este mismo archivo `app.js`.
4. Guarda el archivo.

---

## Paso 3 — Publicar la app (gratis)

**GitHub Pages** (recomendado, sin usar terminal):

1. Cuenta gratis en **https://github.com**.
2. **"New repository"** → nómbralo (ej. `pedidos-app`) → **Public** → créalo.
3. **"Add file" → "Upload files"** → arrastra TODOS los archivos de esta
   carpeta (`index.html`, `app.js`, `styles.css`, `manifest.json`, `sw.js`,
   y la carpeta `icons`) → **"Commit changes"**.
4. **Settings → Pages** → Branch `main`, carpeta `/root` → **Save**.
5. Espera 1-2 min. Tu URL: `https://tu-usuario.github.io/pedidos-app/`

> Alternativa sin cuenta previa: **Netlify Drop** →
> https://app.netlify.com/drop — arrastras la carpeta y te da una URL
> al instante.

## Instalar en Android

1. Abre la URL en **Chrome**.
2. Menú (⋮) → **"Agregar a pantalla de inicio"** / **"Instalar app"**.
3. Queda como un ícono más, se abre a pantalla completa.

Repite en cada celular.

---

## Qué incluye esta versión

- **Tipo**: cada registro es Pedido o Cotización, con flujos de estado
  distintos:
  - Cotización: Pendiente → Aprobada → (Convertir a pedido) / Cancelada
  - Pedido: Pendiente → En preparación → Listo → Entregado / Cancelado
  - Todo cambio de estado pide confirmación antes de aplicarse
- **Mayoreo / Menudeo**: cada pedido se marca como uno u otro (MYO/MEN).
  Cada producto del catálogo tiene 2 precios sugeridos; al armar el pedido
  se usa el que corresponda (editable por renglón). Si es mayoreo, se
  muestra el % de descuento contra el precio de menudeo; en menudeo nunca
  se muestra ese dato, aunque subas el precio manualmente
- **Quién atiende**: lista de empleados administrable desde la pestaña
  **Configuración**, protegida con un PIN de 4 dígitos (agregar/quitar
  empleados requiere el PIN; elegir quién atiende en un pedido, no)
- **Folio automático**: `OR-DDMMAA-XX`, reinicia cada día, generado con una
  transacción de Firestore para que dos celulares nunca generen el mismo
  número
- **Nuevo pedido**: datos del cliente y datos del pedido separados en dos
  tarjetas, buscador para agregar productos uno por uno, cantidad y precio
  editables por renglón, especificación por producto, fecha de entrega
  editable en cualquier momento desde el detalle
- **Pedidos**: filtros de pastilla + secciones agrupadas por estado
- **Bitácora de cambios**: cada edición (precio, teléfono, fecha de
  entrega, cambio de estado) queda registrada con quién y cuándo, visible
  solo dentro del detalle del pedido ("Ver historial") — nunca aparece en
  el PDF que ve el cliente
- **PDF**: ticket con tu nombre, teléfono, dirección y página web arriba;
  folio, cliente, teléfono, fecha de entrega, productos y total en medio;
  un aviso de "también manejamos…" con tus otros productos al final. El
  nombre del archivo incluye el folio y el cliente (ej.
  `OR-030726-01_Roberto-Delgado.pdf`) para no confundirlo con otro. El
  botón abre el menú de compartir del celular (WhatsApp, correo, etc.); si
  el navegador no lo soporta, se descarga directo
- **Productos**: catálogo con clave (tu propio SKU), precio de menudeo y
  mayoreo. Agregar, quitar **o editar** un producto del catálogo pide el
  PIN de Configuración, y cada movimiento (alta/baja/edición) queda
  registrado en un historial visible solo mientras está desbloqueado. El
  precio dentro de un pedido (nuevo o ya existente) se puede ajustar
  libremente sin PIN — el PIN solo protege el catálogo

## Costo

Firebase (plan Spark, gratis): 50,000 lecturas y 20,000 escrituras diarias
en Firestore, autenticación anónima ilimitada. Para un negocio chico/mediano
normalmente no genera costo. Revisa tu consumo en la consola, apartado "Uso".

## Si algo no funciona

- **"Falta conectar tu base de datos"** → revisa los 6 valores en `app.js`
  (Paso 2).
- **Los pedidos no cargan** → revisa que activaste **Authentication →
  Anónimo** y publicaste las **Reglas** de Firestore (Paso 1, puntos 4 y 5).
- **El folio no se genera / error de permisos** → asegúrate de que las
  Reglas de Firestore quedaron publicadas tal cual el bloque del Paso 1.5,
  ya que también cubren las colecciones `counters` y `staff`.
- **El botón "Descargar PDF" no hace nada** → revisa que tengas conexión a
  internet al momento de tocarlo (carga una librería la primera vez desde
  internet).
- **Olvidé el PIN de Configuración** → ábrelo de nuevo en `app.js`, en la
  constante `CONFIG_PIN`, cerca del inicio del archivo.
- **No aparece nadie en "Atendió"** → primero agrega al menos un empleado
  desde la pestaña Configuración (necesitas el PIN la primera vez).
