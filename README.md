# Mediateka

Cada película, serie o libro se abre en una página propia. Usa **Volver a la biblioteca**, la tecla **Esc** o el botón Atrás del navegador para regresar a la misma sección y búsqueda. Cambiar de episodio mantiene la página de la serie.

En **Configuración → Tema**, elige **Claro**, **Oscuro** o **Sistema**. Por defecto, Mediateka sigue el tema del dispositivo. La elección se guarda en el perfil local de la aplicación o del navegador.

En las fichas de películas y series, pulsa **Reproducir** para abrir el reproductor. Si dejaste el vídeo a medias, puedes **Continuar** o volver a verlo **Desde el inicio**. En una serie, el tiempo restante corresponde al episodio seleccionado.

La cabecera usa una imagen panorámica de TMDB independiente del póster. Se descarga al abrir la ficha y se guarda en el equipo. Si no está disponible, Mediateka intenta extraer un fotograma del vídeo. Si tampoco puede obtenerlo, muestra un fondo degradado.

## Calendario

Abre **Calendario** y elige un día para consultar las películas y episodios reproducidos. Las flechas cambian de mes y **Hoy** vuelve al día actual. El número de cada día cuenta archivos distintos. Cada casilla muestra hasta dos carátulas y un indicador de títulos adicionales. Los episodios de la misma serie comparten carátula. Pulsa un título para abrir su ficha si sigue en la biblioteca.

Cada vídeo figura una vez por día local, como **Parcial** o **Finalizado** si llegó al final ese día. El historial empieza con las nuevas reproducciones en este perfil. Abrir una ficha, cambiar una marca o borrar el progreso no modifica el calendario. Las marcas antiguas carecen de fecha.

## Estados de la biblioteca

Pasa el ratón sobre una carátula o enfócala con el teclado para mostrar los tres controles. En pantallas táctiles están siempre visibles.

- **Sin marcar** (guion) es el estado inicial. Quita la marca y deja la carátula sin etiqueta.
- **Pendiente** (reloj) indica que quieres verlo o leerlo próximamente.
- **Vista** o **Leído** (ojo) indica que ya has terminado. Al finalizar la reproducción, el vídeo se marca como visto automáticamente.

En una serie, el control de la carátula cambia todos los episodios disponibles. En la ficha puedes cambiar una temporada completa o un capítulo individual. Los episodios nuevos empiezan sin marcar. **En curso** indica que has visto parte de la serie.

Los estados se guardan por archivo en el perfil local de la app o del navegador. Se conservan las marcas anteriores de visto. Antes, los contenidos sin ver aparecían como pendientes por defecto. Ahora empiezan sin marcar.

Haz clic derecho en una tarjeta con progreso guardado y elige **Borrar progreso** para volver a empezar. En las series puedes borrar el progreso del episodio indicado o, si hay varios con progreso, el de toda la serie. Se conservan las marcas de visto y pendiente.

Los vídeos vistos dejan de aparecer en **Seguir viendo**. Al abrir una serie se prioriza el último episodio sin terminar con progreso guardado. Después se elige el primer pendiente y, si no hay pendientes, el primero sin marcar.

## App de escritorio

- **macOS** — Abre el DMG de Apple Silicon (arm64) o Intel (x64) y arrastra Mediateka a Aplicaciones. La compilación local tiene firma ad hoc y carece de notarización de Apple.
- **Windows** — Ejecuta el instalador EXE o descomprime el ZIP completo y abre Mediateka.exe. Los archivos carecen de firma de editor.
- **Linux** — Da permiso de ejecución a la AppImage y ábrela. Como alternativa, extrae el archivo tar.gz y ejecuta `./mediateka` dentro de su carpeta.

En **Añadir carpeta**, elige el tipo de contenido, pulsa **Elegir carpeta…** y selecciona una carpeta con el explorador del sistema. Mediateka conserva las rutas en `~/.mediateka` y las comparte con el modo servidor. El progreso y Mi lista se guardan en el perfil propio de la app. La aplicación funciona sin abrir puertos y sin instalar Node.js. Los formatos de vídeo compatibles dependen de Electron y del sistema.

### Desarrollo y empaquetado

Con Node.js 22.12 o posterior, ejecuta `npm ci` y después `npm start`. Usa `npm test` para las pruebas automáticas y `npm run smoke` para verificar la ventana de Electron con archivos temporales. Esta última prueba requiere FFmpeg.

Ejecuta `npm run dist:mac`, `npm run dist:win` o `npm run dist:linux` en la plataforma correspondiente. Los paquetes se generan en `dist/`. Para preparar las versiones de Mac para ambos procesadores usa `npm run dist:mac -- --arm64 --x64`. Para generar archivos portátiles ejecuta `npm run dist -- --win zip --linux tar.gz --x64 --arm64`.

## HTML independiente

Abre **Mediateka.html** con doble clic para usarla sin servidor. Pulsa Añadir carpeta cada vez que abras la página. Si falta la carátula local de una película o serie, el navegador captura un fotograma al acercarte a la tarjeta. Funciona con los formatos que el navegador puede decodificar y no requiere FFmpeg. Para regenerar el HTML ejecuta `node build.js`.

## Modo con servidor
Con Node.js 22.12 o posterior, ejecuta `npm run server` en la carpeta del proyecto y abre http://127.0.0.1:3210 en el mismo ordenador. Mantén el proceso abierto mientras ves vídeos. Para detenerlo pulsa Ctrl+C. No requiere instalar paquetes.

En **Añadir carpeta**, navega por las subcarpetas o escribe una ruta absoluta, por ejemplo `D:\\Videos` o `/Volumes/Cine`. Selecciona el tipo y confirma. Para incorporar archivos nuevos, abre el icono de carpeta y pulsa **Volver a explorar**. Quitar una carpeta conserva todos los originales.

- Película de ejemplo — `Luna (2024).mp4`
- Episodio de ejemplo — `Órbita S01E03 El viaje.mp4` o `Órbita 1x03.mp4`
- Para series sin numeración reconocible, selecciona Series y organiza los archivos por serie y temporada.
- Usa una imagen con el mismo nombre que el vídeo, o poster.jpg en su carpeta. Si falta la carátula, el servidor intenta extraer un fotograma con FFmpeg. Si no puede, lo intenta el navegador.
- MP4 con H.264 y AAC suele funcionar bien. Para los MKV, consulta la sección siguiente.

Las rutas y miniaturas se guardan en la carpeta personal, en .mediateka. La lista y el progreso pertenecen al perfil del navegador. Solo escucha en la interfaz local. Usa carpetas de confianza. Ejecuta `npm test` para las pruebas.

## Sonido en MKV

En la app de escritorio y el servidor, Mediateka usa FFprobe para comprobar la pista de audio predeterminada o, si no hay una marcada, la primera. Si es AAC, MP3, Opus, Vorbis o FLAC, reproduce el original. Para otros códecs, como AC-3, E-AC-3 o DTS, FFmpeg prepara una copia temporal con audio AAC estéreo y conserva el vídeo sin recodificarlo. Ambos programas deben estar instalados en el equipo.

La preparación puede tardar varios minutos y requiere espacio libre similar al tamaño de la película. Puedes pulsar **Reproducir original** para omitirla. Al salir de la ficha se cancela la preparación o se elimina la copia. El archivo original permanece intacto. En **Mediateka.html** el sonido depende de los códecs del navegador.

## Libros

En **Libros**, pulsa **Añadir carpeta** o el icono de carpeta. Puedes usar una carpeta de imágenes con el título de cada libro como nombre de archivo, por ejemplo `Dune.jpg`. Si hay libros digitales en esa misma carpeta, las imágenes se usan como portadas y no se añaden como títulos independientes.

Se reconocen EPUB, PDF, MOBI, AZW, AZW3, FB2, CBZ y CBR también en modo automático. Mediateka busca automáticamente la portada integrada en cada EPUB. Si no está disponible, puedes colocar una imagen junto al libro con el mismo nombre, por ejemplo `Dune.epub` y `Dune.jpg`. Si guardas cada libro en su propia subcarpeta, también puedes usar `cover.jpg` o `portada.jpg`. Se admiten JPG, JPEG, PNG y WebP. Sin portada disponible se muestra un icono de libro. La ficha permite ampliar la portada y guardar el título en **Mi lista**.

## Subtítulos de películas y series

Abre una película o un episodio y elige una pista en **Subtítulos**, debajo del vídeo. El selector empieza en **Desactivados**. Con **Añadir .srt** puedes abrir un archivo de cualquier carpeta y activarlo en ese momento. La selección manual dura mientras esté abierta la ficha del vídeo. Los archivos originales se mantienen intactos.

- Para la detección automática, guarda los subtítulos junto al vídeo. Por ejemplo, para `Luna.mp4` puedes usar `Luna.srt`, `Luna.es.srt` y `Luna.en.srt`.
- En carpetas con varios episodios, usa el nombre completo del vídeo, por ejemplo `Órbita S01E03 El viaje.es.srt`. Si solo hay un vídeo en la carpeta, también se ofrecen los demás archivos SRT de esa carpeta.
- En la app y el servidor, vuelve a abrir la ficha para detectar un archivo nuevo. En el HTML independiente, vuelve a añadir la carpeta o usa **Añadir .srt**.
- Los SRT locales funcionan sin programas adicionales. Se admiten archivos de hasta 8 MiB en UTF-8, Windows-1252 y UTF-16 con marca de orden de bytes.
- El selector ofrece las pistas integradas que reconoce el reproductor. En la app de escritorio y el servidor, FFprobe y FFmpeg instalados en el sistema permiten detectar y extraer más pistas de texto, como SubRip, MOV Text y ASS. Deben estar en el PATH o, en macOS, en `/opt/homebrew/bin` o `/usr/local/bin`. No se incluyen en los instaladores. Las pistas de imagen como PGS y VobSub no se convierten a texto.

## Metadatos de TMDB

Abre **Configuración** con el icono de ajustes junto a la carpeta. Copia el **API Read Access Token** o la **API Key (v3)** desde [tu cuenta de TMDB](https://www.themoviedb.org/settings/api). Pega una de las dos credenciales y pulsa **Validar y guardar**. Si la validación falla, se conserva la credencial anterior.

Mediateka consulta en segundo plano los títulos existentes y los que añadas. Usa el título, el tipo de contenido y el año disponible. Nunca sube vídeos, rutas, subtítulos ni libros. Para distinguir versiones de la misma obra, indica el año de estreno, por ejemplo `Dune (2021).mkv`. Las series comparten ficha entre episodios. La búsqueda compara el título local con el de la ficha en español y con el original. Si no encuentra coincidencia, se conserva la ficha local. Las carátulas locales tienen prioridad sobre los pósteres de TMDB.

En escritorio y servidor, la credencial se comparte en `~/.mediateka/tmdb.key`, sin cifrar y con permisos de propietario en sistemas POSIX. **Desconectar** elimina la credencial y vuelve a mostrar los datos locales. Las fichas y los pósteres descargados se conservan sin caducidad en `~/.mediateka/metadata/` y vuelven a mostrarse al reconectar. No hace falta un archivo `.env`. Las fichas de la caché anterior se recuperan automáticamente. Sus pósteres se descargan al mostrarlos por primera vez con conexión. Las búsquedas sin resultado se recuerdan un día.

Al reiniciar la app o el equipo, Mediateka carga las fichas guardadas antes de consultar títulos nuevos. Las carpetas de los vídeos deben seguir accesibles. Si cambias de equipo, conserva toda la carpeta `.mediateka` de tu usuario, que también contiene la credencial.

En el HTML independiente, debes volver a seleccionar la carpeta. Las fichas y los pósteres descargados se guardan en IndexedDB del navegador. Se pueden perder si borras sus datos o usas navegación privada. La credencial dura una sesión y solo se necesita para buscar títulos nuevos.

Para probar la integración en Electron con respuestas simuladas, ejecuta `npm run smoke -- --tmdb`.

### Identificar una película o serie a mano

Abre la ficha y pulsa **Buscar en TMDB**. Si ya tiene metadatos, usa **Cambiar ficha de TMDB**. Mediateka propone coincidencias del mismo tipo. Puedes corregir el título, indicar el año de estreno o dejarlo en blanco para ver más opciones. Pulsa el resultado correcto para guardarlo. Cerrar el buscador sin elegir conserva la ficha anterior.

La elección se aplica a todos los episodios de la serie o solo al archivo de película seleccionado. Se mantiene al reiniciar y no modifica los archivos, el progreso ni Mi lista. Para elegir otra ficha necesitas conexión y una credencial configurada.
