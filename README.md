# Poker Tracker-os

PWA local para llevar estadísticas de poker en salas sin trackers (WPT Global).
Lee con OCR, **dentro de tu móvil**, las capturas de "My stats" y las manos descargadas, y te muestra resultados por día, bb/100, ¥/h y el EV de tus all-ins. Ningún dato sale de tu teléfono.

## Instalar en Android
1. Abre la URL de la app en **Chrome**.
2. Menú ⋮ → **Instalar app** (o "Añadir a pantalla de inicio").
3. La primera vez que subas una captura, la app descarga el lector (≈ 3 MB). Hazlo con internet; después funciona sin conexión.

## Uso
- **+ (Subir):** elige una o varias capturas de la galería. También puedes, desde la galería, tocar **Compartir → Poker Tracker-os**.
  - *My stats* → se lee resultado, manos y duración. Revisa la fecha y la hora (sale del archivo) y toca **Guardar**.
  - *Mano descargada* → se leen tus cartas, posición, tablero, resultado y, si fuiste all-in, tu equity y el bote. Los campos en **amarillo** son los que el lector no pudo confirmar: revísalos.
  - Si la app no reconoce el valor de una carta, elígelo con el selector. La app **aprende** esa carta para la próxima vez.
- **Carpeta de manos (ordenador, Chrome o Edge):** al terminar de jugar, abre `abrir-poker-tracker.cmd` (está en `scripts/windows`): pasa las manos descargadas de WPT de Descargas a `Descargas\WPT` y abre la app. La primera vez, elige esa carpeta en **Ajustes → Carpeta de manos**; después entran solas las que falten. Si guardas la captura de *My stats* en Descargas con el nombre `stats`, también entra, y la app te enseña los datos para confirmarlos; vale igual una captura de pantalla completa en la que se vea el recuadro de *My stats*. También entran las capturas de pantalla completa que hagas a media mano con Windows + Impr Pant: la app recorta la mesa, supone que hiciste fold ahí y guarda la mano con la etiqueta `estimada`. Se salta las que no son de la mesa y las manos que WPT ya te dio.
- **Días:** tabla por día de juego (de 06:00 a 06:00, configurable) con tramos, manos, tiempo, resultado, calificación de la sesión (del 1 al 10, sale de las manos puntuadas por la IA o se escribe en el detalle del día), manos de 7 o menos y bb perdidas en ellas, ¥/h, bb/100, all-ins y "real − EV". Toca un día para ver el detalle.
- **Gráficas:** arriba, la meta de horas de la semana (de lunes a domingo), que se llena con el tiempo de las sesiones de *My stats* y se cambia ahí mismo; resultado, manos, tiempo, ¥/h y bb/100 del periodo; lo ganado o perdido en las manos con cada etiqueta (bien y mal jugadas, flips, coolers y bad beats); resultado acumulado, y all-ins real vs EV con tu suerte en ellos.
- **Manos:** tu biblioteca de manos para estudiar, con etiquetas y notas. Cada mano tiene un número único (#120) que no cambia ni se repite entre sesiones; búscala por él.
- **Etiquetas de la IA:** cada tanda pide a la IA la puntuación y las etiquetas de sus manos. En el detalle del día, **Pegar respuesta de Claude** pone de una vez la calificación del día (la media de sus manos puntuadas, cada una con el peso de su bote), las etiquetas y las notas de jugadores.
- **Jugadores:** notas de tus rivales, con buscador. Añádelas a mano o pega la respuesta de la IA a una tanda: la app saca las notas del bloque «NOTAS DE JUGADORES».
- **Ajustes:** tu nombre en la mesa (**RacsoSM**), stakes, hora de corte y **copia de seguridad**.

## Copia de seguridad (importante)
Tus datos viven solo en el navegador del móvil. Exporta una copia cada semana desde **Ajustes → Exportar copia** y guárdala en Drive. La app te lo recuerda.

## Qué calcula
- **bb/100** = (resultado / BB) / manos × 100, con BB = ¥2 (el straddle no cuenta como BB).
- **EV de all-in** = equity × bote disputado − lo que pusiste. **Real − EV** es tu suerte en esos all-ins.
- El resultado del día sale solo de las capturas "My stats". Las manos subidas solo suman al EV.

## Desarrollo
```bash
npm install
npm run dev        # servidor local
npm test           # tests rápidos
npm run test:ocr   # tests con OCR real (lentos)
npm run build      # build de producción en dist/
```
Regenerar datos derivados de los fixtures: `npx tsx scripts/make-seed-templates.ts` y `npx tsx scripts/dump-ocr.ts`.

## Publicar (Netlify, gratis)
1. Entra en https://app.netlify.com → **Add new site → Import an existing project → GitHub** y elige `RacsoSM/Poker-Tracker-OS`.
2. Netlify lee `netlify.toml` (build `npm run build`, carpeta `dist`). Pulsa **Deploy**.
3. Abre en el móvil la URL `https://<tu-sitio>.netlify.app` e instala la app.

## Sincronizar entre dispositivos (Firebase, gratis, sin tarjeta)
La app guarda todo en el dispositivo y, si configuras Firebase, además lo sincroniza (manos, tramos, ajustes y capturas). Sin configurar, funciona solo en local.

1. https://console.firebase.google.com → **Crear un proyecto** (puedes desactivar Google Analytics).
2. **Compilación → Authentication → Comenzar → Correo electrónico/contraseña → Habilitar.**
3. **Compilación → Firestore Database → Crear base de datos** (modo producción, cualquier región). En la pestaña **Reglas** pega el contenido de `firestore.rules` y **Publicar**.
4. **Configuración del proyecto (engranaje) → Tus apps → icono web `</>`** → registra una app (sin Hosting). Copia el objeto `firebaseConfig`.
5. En Netlify: **Site configuration → Environment variables → Add** `VITE_FIREBASE_CONFIG` con el objeto en JSON (una línea, claves entre comillas), p. ej. `{"apiKey":"…","authDomain":"…","projectId":"…","storageBucket":"…","messagingSenderId":"…","appId":"…"}`. Luego **Deploys → Trigger deploy**.
6. En cada dispositivo: **Ajustes → Sincronización → Crear cuenta** (la primera vez) o **Iniciar sesión**.

Para probar en local, pon esa misma variable en un archivo `.env.local` (no se sube a git).
