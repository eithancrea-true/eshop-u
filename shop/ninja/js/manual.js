/*
 * eShop-U electronic manual (Help > Manual). Laid out like the Wii U eShop's own manual, with the
 * chapters that make sense for this store. ES5 only.
 * Blocks: ['p', text] paragraph, ['h', text] sub-heading, ['i', label, text] item, ['n', text] note,
 *         ['q', question, answer].
 * Languages without their own text use English.
 */
var ESHOPU_MANUAL = {
  es: {
    secs: ['Introducción', 'Ver información', 'Conseguir programas', 'Otras funciones', 'Información variada'],
    ch: [
      { s: 0, t: 'Antes de empezar', b: [
        ['p', 'Lee este manual electrónico para aprovechar bien eShop-U.'],
        ['p', 'eShop-U es un proyecto independiente que vuelve a abrir la aplicación de Nintendo eShop de la Wii U con una tienda de homebrew. No está relacionado con Nintendo.'],
        ['h', 'Lo que necesitas'],
        ['i', 'Aroma', 'El entorno de homebrew de la consola, con el plugin eShop-U instalado.'],
        ['i', 'Tarjeta SD', 'Los programas que descargues se guardan en la tarjeta SD de la consola.'],
        ['i', 'Conexión a internet', 'Para ver la tienda y descargar programas.'],
        ['n', 'Las capturas de este manual son ejemplos. Las pantallas reales pueden variar.']
      ] },
      { s: 0, t: '¿Qué es eShop-U?', b: [
        ['p', 'eShop-U es una tienda en línea de homebrew para Wii U. Puedes ver información, capturas y valoraciones de cada programa y descargarlo a tu consola.'],
        ['n', 'Los programas de esta tienda son gratuitos. Los que tienen precio usan un saldo simulado: nunca se cobra dinero real. 8'],
        ['h', 'Programas disponibles'],
        ['i', 'Apps de Wii U', 'Programas que aparecen en el menú de Wii U, como cualquier otro programa.'],
        ['i', 'Plugins de Aroma', 'Plugins que Aroma carga al iniciar la consola.'],
        ['i', 'Homebrew Launcher', 'Programas clásicos que se abren desde Homebrew Launcher.'],
        ['p', 'El catálogo combina los programas de este servidor de la tienda con los de Homebrew App Store.'],
        ['n', 'En la web de la tienda en el PC puedes ver el catálogo y enviar programas a tu Wii U. 6']
      ] },
      { s: 0, t: 'Pantalla principal', b: [
        ['p', 'Toca la pantalla del Wii U GamePad para usar la tienda. Desliza el dedo hacia arriba y abajo para desplazarte y toca un elemento para elegirlo. También puedes usar la cruceta y el botón A.'],
        ['h', '1 Barra de menú'],
        ['i', 'Inicio de eShop', 'Vuelve a la pantalla de inicio de la tienda.'],
        ['i', 'Mi menú', 'Consulta tu actividad y cambia la configuración. 4'],
        ['i', 'Saldo', 'Muestra tu saldo. Tócalo para añadir fondos. 8'],
        ['i', 'Buscar', 'Busca programas por palabra clave, tipo, género, editor o precio. 5'],
        ['i', 'Atrás', 'Vuelve a la pantalla anterior. En la pantalla de inicio aparece "Cerrar", que cierra la tienda.'],
        ['h', '2 Introducir código de descarga / Clasificaciones / Noticias'],
        ['i', 'Introducir código de descarga', 'Canjea un código para descargar un programa. 10'],
        ['i', 'Clasificaciones', 'Mira los programas más descargados y los actualizados hace poco. 11'],
        ['i', 'Noticias', 'Lee las novedades que publica la tienda.'],
        ['h', '3 Banners e iconos'],
        ['p', 'Muestran listas de programas, categorías destacadas y videos archivados.']
      ] },
      { s: 0, t: 'Mi menú', b: [
        ['p', 'Toca "Mi menú" en la barra de menú para ver tu información o cambiar la configuración.'],
        ['h', 'Ayuda'],
        ['i', 'Manual', 'Abre este manual electrónico.'],
        ['i', 'Acerca de eShop-U', 'Muestra la versión de la tienda y del plugin, y los créditos.'],
        ['h', 'Añadir fondos 8'],
        ['h', 'Lista de deseos'],
        ['p', 'Muestra los programas que añadiste a tu lista de deseos. Toca un icono para ir a su página 6, o "Ver lista" para ver toda la lista.'],
        ['h', 'Enviar valoraciones'],
        ['p', 'Valora los programas que descargaste respondiendo unas preguntas sencillas. Las valoraciones aparecen en la página de cada programa. 6'],
        ['n', 'Solo puedes valorar programas que hayas descargado o que estén en tu tarjeta SD.'],
        ['n', 'Puedes cambiar o borrar tu valoración. En "Tus valoraciones" ves las que enviaste.'],
        ['n', 'En la web del PC las valoraciones solo se pueden leer.'],
        ['h', 'Historial'],
        ['i', 'Tus descargas', 'Mira y vuelve a descargar los programas que conseguiste, y lo que hay ahora en tu tarjeta SD.'],
        ['i', 'Estado de las descargas', 'Muestra la descarga en curso y las que esperan.'],
        ['i', 'Actividad de la cuenta', 'Muestra los fondos añadidos y las compras con el saldo simulado.'],
        ['h', 'Configuración'],
        ['p', 'Toca "Ver todo" para desplegar las opciones.'],
        ['i', 'Idioma', 'Cambia el idioma de la tienda. El cambio se aplica al momento.'],
        ['i', 'Notificaciones', 'Elige si el botón Noticias muestra un punto cuando hay noticias nuevas.'],
        ['i', 'Apariencia', 'Activa el modo oscuro y elige el color de la tienda.'],
        ['i', 'Moneda', 'Elige en qué moneda se muestran los precios y el saldo.'],
        ['i', 'Servidor de la tienda', 'Conéctate a otro servidor de eShop-U con su propio catálogo.'],
        ['i', 'Actualización del plugin', 'Busca e instala la versión nueva del plugin eShop-U.']
      ] },
      { s: 1, t: 'Buscar programas', b: [
        ['p', 'Hay tres formas de buscar programas:'],
        ['h', '1 Por palabra clave'],
        ['p', 'Escribe el nombre del programa u otra palabra y toca "Buscar con estos filtros".'],
        ['h', '2 Con filtros'],
        ['p', 'Elige qué buscar (programas, videos o los dos), el tipo de programa, el género, el editor y el precio. Toca "Seleccionar género" o "Seleccionar editor" para desplegar sus casillas.'],
        ['n', 'Toca "Restablecer todos los filtros" para empezar de nuevo.'],
        ['h', '3 Desde los banners'],
        ['p', 'En la pantalla de inicio, elige un banner destacado o una categoría.'],
        ['h', 'Resultados'],
        ['p', 'Toca un programa para abrir su página, o la casilla de la lista de deseos para añadirlo. 4']
      ] },
      { s: 1, t: 'Página de un programa', b: [
        ['p', 'Toca un programa para ver su página: descripción, capturas, versión, tamaño, autor y valoraciones.'],
        ['n', 'La información que se muestra depende de cada programa.'],
        ['i', 'Descargar', 'Añade el programa a tu cuenta y lo descarga a la tarjeta SD. 9'],
        ['i', 'Actualizar', 'Aparece cuando hay una versión más nueva que la que tienes.'],
        ['i', 'Lista de deseos', 'Añade el programa a tu lista de deseos. 4'],
        ['i', 'Capturas', 'Toca una captura para verla en grande.'],
        ['i', 'Enviar a Wii U', 'En la web del PC, envía el programa a tu consola. La consola lo recibe la próxima vez que abras la tienda.'],
        ['h', 'Valoraciones'],
        ['p', 'Las estrellas de la página muestran la media de las valoraciones de los usuarios. Debajo puedes leer sus comentarios. 13']
      ] },
      { s: 1, t: 'Ver videos', b: [
        ['p', 'En "Videos archivados" puedes ver videos guardados de la antigua Nintendo eShop, ordenados por categoría, o buscarlos por nombre.'],
        ['i', 'Reproducir', 'Toca el video para empezar a verlo.'],
        ['i', 'Calidad', 'Elige calidad alta o baja. La baja carga mejor con conexiones lentas.'],
        ['n', 'Según tu conexión a internet, el video o el sonido pueden cortarse.'],
        ['n', 'Los videos no se guardan en la consola.']
      ] },
      { s: 2, t: 'Añadir fondos', b: [
        ['p', 'Toca el saldo en la barra de menú para abrir la pantalla de añadir fondos.'],
        ['n', 'El saldo es una simulación: no se cobra dinero real. Sirve para los programas con precio de esta tienda.'],
        ['n', 'El saldo se guarda en esta consola. En la web del PC, se guarda en ese navegador.'],
        ['h', 'Con un código de Nintendo eShop Card'],
        ['p', 'Escribe un código de 16 números. Cada código añade una cantidad fija una sola vez.'],
        ['h', 'Con tarjeta de crédito'],
        ['p', 'Elige la cantidad y escribe los datos de una tarjeta de prueba. Puedes guardarla para la próxima vez.'],
        ['n', 'No escribas los datos de una tarjeta real. Si el número parece de una tarjeta real, se rechaza por tu seguridad.'],
        ['n', 'No puedes añadir una cantidad que haga que tu saldo supere el máximo.'],
        ['h', 'Ver datos de la tarjeta de crédito'],
        ['p', 'Consulta o borra la tarjeta guardada.']
      ] },
      { s: 2, t: 'Descargar programas', b: [
        ['p', 'Toca "Descargar" en la página de un programa 6. Primero se añade a tu cuenta y después se descarga.'],
        ['h', 'Dónde se guardan'],
        ['i', 'Apps de Wii U y Homebrew Launcher', 'En la carpeta wiiu/apps de la tarjeta SD.'],
        ['i', 'Plugins de Aroma', 'En la carpeta wiiu/environments/aroma/plugins de la tarjeta SD.'],
        ['n', 'Los plugins nuevos se cargan la próxima vez que reinicies la consola.'],
        ['n', 'Mira el progreso en Mi menú > Estado de las descargas. 4'],
        ['n', 'Puedes volver a descargar gratis los programas que conseguiste, en Mi menú > Tus descargas.'],
        ['n', 'Los programas de la tienda pueden retirarse sin aviso.']
      ] },
      { s: 3, t: 'Introducir códigos de descarga', b: [
        ['p', 'Toca "Introducir código de descarga" en la pantalla de inicio y escribe el código para descargar el programa.'],
        ['h', '¿Qué es un código de descarga?'],
        ['p', 'Un código que da el dueño de este servidor de la tienda para conseguir un programa concreto.'],
        ['n', 'Los códigos de 16 números que no son de esta tienda se usan como códigos de Nintendo eShop Card para añadir fondos simulados. 8']
      ] },
      { s: 3, t: 'Ver clasificaciones', b: [
        ['p', 'Toca "Clasificaciones" en la pantalla de inicio para ver los programas más descargados y los actualizados recientemente.'],
        ['h', '1 Tipo de clasificación'],
        ['p', 'Cambia entre "Lo más descargado" y "Actualizados recientemente".'],
        ['h', '2 Filtrar'],
        ['p', 'Muestra solo una categoría de programas.'],
        ['n', 'Las descargas se cuentan como se explica en "Sobre los datos". 13']
      ] },
      { s: 4, t: 'Preguntas y respuestas', b: [
        ['h', 'Saldo y compras'],
        ['q', '¿Se cobra dinero real?', 'No. El saldo y las tarjetas son una simulación y nunca se cobra nada.'],
        ['q', '¿Cómo pago un programa con precio?', 'Con el saldo simulado. Añade fondos con un código o una tarjeta de prueba. 8'],
        ['q', '¿Por qué se rechazó mi tarjeta?', 'Porque el número parece de una tarjeta real. Usa una tarjeta de prueba.'],
        ['h', 'Programas'],
        ['q', '¿Volver a descargar cuesta algo?', 'No. Es gratis desde Mi menú > Tus descargas.'],
        ['q', '¿Dónde se guardan los programas?', 'En la tarjeta SD de la consola. 9'],
        ['q', 'Descargué un plugin y no funciona.', 'Reinicia la consola para que Aroma lo cargue.'],
        ['q', '¿Puedo instalar juegos comerciales?', 'No. eShop-U solo ofrece homebrew.'],
        ['h', 'Datos'],
        ['q', '¿Cuánto tarda una descarga?', 'Depende del tamaño del programa y de tu conexión. Mira el progreso en Estado de las descargas.'],
        ['h', 'Ayuda'],
        ['q', '¿Dónde pido ayuda?', 'En el servidor de Discord del proyecto o en su página de GitHub. Los enlaces están en la web de eShop-U.']
      ] },
      { s: 4, t: 'Sobre los datos', b: [
        ['p', 'Las valoraciones y los contadores de descargas se calculan así:'],
        ['i', 'Valoraciones', 'La puntuación es la media de las estrellas que dan los usuarios. Se guardan en el servidor de valoraciones junto con el nombre de tu Mii.'],
        ['i', 'Descargas', 'Los programas de Homebrew App Store muestran sus descargas en esa tienda. Los de este servidor cuentan las descargas hechas con eShop-U.'],
        ['i', 'Actividad', 'La tienda avisa a su servidor de acciones básicas, como abrir la tienda o descargar un programa, para que el dueño vea cómo se usa.'],
        ['n', 'Los cambios pueden tardar un poco en verse.']
      ] }
    ]
  },
  en: {
    secs: ['Introduction', 'Viewing Information', 'Getting Software', 'Other Features', 'Various Information'],
    ch: [
      { s: 0, t: 'Before Using', b: [
        ['p', 'Please read this electronic manual to get the most out of eShop-U.'],
        ['p', 'eShop-U is an independent project that reopens the Wii U\'s Nintendo eShop application with a homebrew store. It is not affiliated with Nintendo.'],
        ['h', 'What you need'],
        ['i', 'Aroma', 'The console\'s homebrew environment, with the eShop-U plugin installed.'],
        ['i', 'SD Card', 'Software you download is saved to the console\'s SD card.'],
        ['i', 'Internet connection', 'To browse the store and download software.'],
        ['n', 'Screenshots shown in this manual are examples. Actual screens may vary.']
      ] },
      { s: 0, t: 'What is eShop-U?', b: [
        ['p', 'eShop-U is an online homebrew store for Wii U. You can view information, screenshots, and ratings for each title and download it to your console.'],
        ['n', 'Software in this store is free. Priced titles use a simulated balance: no real money is ever charged. 8'],
        ['h', 'Available Software'],
        ['i', 'Wii U Apps', 'Software that appears on the Wii U Menu like any other title.'],
        ['i', 'Aroma Plugins', 'Plugins that Aroma loads when the console starts.'],
        ['i', 'Homebrew Launcher', 'Classic apps that open from the Homebrew Launcher.'],
        ['p', 'The catalog combines this store server\'s titles with the Homebrew App Store.'],
        ['n', 'On the store website on a PC you can browse the catalog and send titles to your Wii U. 6']
      ] },
      { s: 0, t: 'Main Screen Layout', b: [
        ['p', 'Operate by touching the screen of the Wii U GamePad. Slide your finger up and down to scroll, and touch an item to select it. You can also use the +Control Pad and the A Button.'],
        ['h', '1 Menu Bar'],
        ['i', 'eShop Home', 'Returns to the store\'s home screen.'],
        ['i', 'My Menu', 'View your activity and configure settings. 4'],
        ['i', 'Balance', 'Displays your balance. Touch to add funds. 8'],
        ['i', 'Search', 'Search for software by keyword, type, genre, publisher, or price. 5'],
        ['i', 'Back', 'Goes back to the previous screen. On the home screen, "Close" is displayed; touch it to close the store.'],
        ['h', '2 Enter Download Code / Charts / News'],
        ['i', 'Enter Download Code', 'Redeem a code to download a title. 10'],
        ['i', 'Charts', 'See the most downloaded and recently updated software. 11'],
        ['i', 'News', 'Read the latest news from the store.'],
        ['h', '3 Banners and Icons'],
        ['p', 'Display lists of software, featured categories, and archived videos.']
      ] },
      { s: 0, t: 'My Menu', b: [
        ['p', 'Touch "My Menu" on the menu bar to view details or configure settings.'],
        ['h', 'Help'],
        ['i', 'Manual', 'Opens this electronic manual.'],
        ['i', 'About eShop-U', 'Shows the store and plugin versions, and the credits.'],
        ['h', 'Adding Funds 8'],
        ['h', 'Wish List'],
        ['p', 'Displays titles added to your Wish List. Touch an icon to go to its details page 6, or "View List" to see the whole list.'],
        ['h', 'Submit Reviews'],
        ['p', 'Review titles you have downloaded by answering a few simple questions. Reviews appear on each title\'s details page. 6'],
        ['n', 'You can only review titles you have downloaded or that are on your SD card.'],
        ['n', 'You can change or delete your review. "Your Reviews" lists the ones you sent.'],
        ['n', 'Reviews are read-only on the PC website.'],
        ['h', 'History'],
        ['i', 'Your Downloads', 'View and redownload the titles you got, and what is on your SD card now.'],
        ['i', 'Download Status', 'Shows the current download and the ones waiting.'],
        ['i', 'Account Activity', 'Displays funds added and purchases made with the simulated balance.'],
        ['h', 'Settings'],
        ['p', 'Touch "View All" to expand the options.'],
        ['i', 'Language', 'Change the store\'s display language. The change applies right away.'],
        ['i', 'Notifications', 'Choose whether the News button shows a dot when there is something new.'],
        ['i', 'Appearance', 'Turn on dark mode and choose the store\'s colour.'],
        ['i', 'Currency', 'Choose the currency for prices and your balance.'],
        ['i', 'Store Server', 'Connect to another eShop-U server with its own catalog.'],
        ['i', 'Plugin Update', 'Check for and install a new version of the eShop-U plugin.']
      ] },
      { s: 1, t: 'Searching for Software', b: [
        ['p', 'There are three ways to search for software:'],
        ['h', '1 Search by Keyword'],
        ['p', 'Enter the title of the software or other keywords and touch "Search with these filters".'],
        ['h', '2 Search by Criteria'],
        ['p', 'Choose what to search for (software, videos, or both), the software type, genre, publisher, and price. Touch "Select Genre" or "Select Publisher" to expand their checkboxes.'],
        ['n', 'Touch "Reset All Filters" to start over.'],
        ['h', '3 Search by Banners'],
        ['p', 'Select a featured banner or a category on the home screen.'],
        ['h', 'Search Results'],
        ['p', 'Touch a title to open its details page, or the Wish List checkbox to add it to your Wish List. 4']
      ] },
      { s: 1, t: 'Viewing Software Details', b: [
        ['p', 'Touch a title to open its details page: description, screenshots, version, size, author, and ratings.'],
        ['n', 'Available details vary by software.'],
        ['i', 'Download', 'Adds the title to your account and downloads it to the SD card. 9'],
        ['i', 'Update', 'Appears when there is a newer version than the one you have.'],
        ['i', 'Wish List', 'Adds the title to your Wish List. 4'],
        ['i', 'Screenshots', 'Touch a screenshot to view it full size.'],
        ['i', 'Send to Wii U', 'On the PC website, sends the title to your console. The console receives it the next time you open the store.'],
        ['h', 'About User Ratings'],
        ['p', 'The stars on the details page show the average of user reviews. You can read their comments below. 13']
      ] },
      { s: 1, t: 'Watching Videos', b: [
        ['p', 'In "Archived Videos" you can watch videos saved from the old Nintendo eShop, sorted by category, or search for them by name.'],
        ['i', 'Play', 'Touch the video to start watching.'],
        ['i', 'Quality', 'Choose high or low quality. Low quality loads better on slow connections.'],
        ['n', 'Depending on your internet connection, video or audio playback may stutter.'],
        ['n', 'Videos are not saved to the console.']
      ] },
      { s: 2, t: 'Adding Funds', b: [
        ['p', 'Touch your balance on the menu bar to open the Add Funds screen.'],
        ['n', 'The balance is a simulation: no real money is charged. It is used for this store\'s priced titles.'],
        ['n', 'The balance is saved on this console. On the PC website, it is saved in that browser.'],
        ['h', 'Add Funds using a Nintendo eShop Card Code'],
        ['p', 'Enter a 16-digit code. Each code adds a fixed amount once.'],
        ['h', 'Add Funds using a Credit Card'],
        ['p', 'Choose an amount and enter the details of a test card. You can save it for next time.'],
        ['n', 'Do not enter real card details. A number that looks like a real card is refused for your safety.'],
        ['n', 'You cannot add an amount that would take your balance over the maximum.'],
        ['h', 'View Credit Card Information'],
        ['p', 'View or delete the saved card.']
      ] },
      { s: 2, t: 'Downloading Software', b: [
        ['p', 'Touch "Download" on a title\'s details page 6. It is first added to your account and then downloaded.'],
        ['h', 'Where software is saved'],
        ['i', 'Wii U Apps and Homebrew Launcher', 'In the wiiu/apps folder on the SD card.'],
        ['i', 'Aroma Plugins', 'In the wiiu/environments/aroma/plugins folder on the SD card.'],
        ['n', 'New plugins load the next time you restart the console.'],
        ['n', 'Check progress in My Menu > Download Status. 4'],
        ['n', 'You can redownload titles you got for free in My Menu > Your Downloads.'],
        ['n', 'Titles may be removed from the store without notice.']
      ] },
      { s: 3, t: 'Entering Download Codes', b: [
        ['p', 'Touch "Enter Download Code" on the home screen and enter the code to download the title.'],
        ['h', 'What is a Download Code?'],
        ['p', 'A code given by the owner of this store server to get a specific title.'],
        ['n', '16-digit codes that do not belong to this store are used as Nintendo eShop Card codes to add simulated funds. 8']
      ] },
      { s: 3, t: 'Viewing Charts', b: [
        ['p', 'Touch "Charts" on the home screen to see the most downloaded and recently updated software.'],
        ['h', '1 Select Chart Type'],
        ['p', 'Switch between "Most Downloaded" and "Recently Updated".'],
        ['h', '2 Filter Charts'],
        ['p', 'Show only one category of software.'],
        ['n', 'Downloads are counted as described in "About Data Collection". 13']
      ] },
      { s: 4, t: 'Q&A', b: [
        ['h', 'Balance and Purchases'],
        ['q', 'Is real money charged?', 'No. The balance and cards are a simulation and nothing is ever charged.'],
        ['q', 'How do I pay for a priced title?', 'With the simulated balance. Add funds with a code or a test card. 8'],
        ['q', 'Why was my card refused?', 'Because the number looks like a real card. Use a test card.'],
        ['h', 'About Software'],
        ['q', 'Does redownloading cost anything?', 'No. It is free from My Menu > Your Downloads.'],
        ['q', 'Where is software saved?', 'On the console\'s SD card. 9'],
        ['q', 'I downloaded a plugin and it does not work.', 'Restart the console so Aroma loads it.'],
        ['q', 'Can I install commercial games?', 'No. eShop-U only offers homebrew.'],
        ['h', 'Data Management'],
        ['q', 'How long does a download take?', 'It depends on the size of the software and your connection. Check progress in Download Status.'],
        ['h', 'Support'],
        ['q', 'Where can I get help?', 'On the project\'s Discord server or its GitHub page. The links are on the eShop-U website.']
      ] },
      { s: 4, t: 'About Data Collection', b: [
        ['p', 'Ratings and download counts are calculated as follows:'],
        ['i', 'User Ratings', 'The score is the average of the stars users give. Reviews are stored on the reviews server together with your Mii\'s name.'],
        ['i', 'Downloads', 'Homebrew App Store titles show their downloads from that store. This server\'s titles count downloads made with eShop-U.'],
        ['i', 'Activity', 'The store tells its server about basic actions, such as opening the store or downloading a title, so the owner can see how it is used.'],
        ['n', 'Changes may take a little while to show.']
      ] }
    ]
  }
};
