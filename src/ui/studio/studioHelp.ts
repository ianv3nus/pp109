export const SHORTCUTS: Array<[string, string]> = [
  ['Espacio', 'Reproducir / detener'],
  ['P', 'Punch in / punch out'],
  ['Ctrl + Z', 'Deshacer la última toma'],
  ['Inicio', 'Ir al principio de la cinta'],
  ['M', 'Poner una marca'],
  [', y .', 'Marca anterior / siguiente'],
  ['T', 'Metrónomo'],
  ['F1', 'Esta ayuda'],
];

export const MANUAL: Array<[string, string]> = [
  ['Empezar', 'Conectá la placa (botón de conexión), creá o abrí un proyecto, elegí la entrada de cada canal y armá las pistas que vas a grabar.'],
  ['Grabar', 'REC graba las pistas armadas sobre lo que haya: como en un cassette, lo anterior se borra. Desde Estudio › Toma podés grabar con cuenta previa.'],
  ['Punch in y punch out (regrabar un pedazo)', 'El punch reemplaza solo una parte de una pista, sin tocar el resto. 1) Armá la pista con L → P1 (o la que corresponda) y dejá ese canal en MIC/LINE. 2) Reproducí; en el momento de entrar apretá P o «Entrar / salir». 3) Apretá P otra vez para salir: la cinta sigue andando.'],
  ['Pre-roll (entrar tocando)', 'El pre-roll retrocede unos segundos para que escuches lo anterior y entres a tiempo. 1) Armá la pista y dejá el canal en MIC/LINE. 2) Dejá la cinta parada justo donde querés empezar a grabar (con REW y F.FWD, clic en la línea de tiempo o una marca). 3) Elegí los segundos y apretá «Con pre-roll». 4) Se escucha la cinta; al llegar al punto la app vuelve sola a tu entrada y empieza a grabar. 5) Apretá P para salir. Si algo salió mal: STOP y Ctrl + Z.'],
  ['Bounce estéreo en el mismo cassette', 'Cinta › Bounce. Marcá inicio y final del tramo, el punto de destino (podés usar el cursor) y las dos pistas. Se graba la mezcla con EQ, efectos, envíos, faders y paneos; el master no se imprime. Si el destino es igual al inicio (mismo tramo, en otras pistas), la mezcla sigue el pitch como las demás pistas. Si va a otro lugar de la cinta, queda impreso el pitch que tengas puesto. «Preparar para escucharlo» deja esos canales neutros; «Volver a mis ajustes» recupera tu mezcla. Ctrl + Z deshace el bounce.'],
  ['Copiar y guardar ajustes', 'Clic derecho sobre un canal, sobre el master o en una zona vacía del mixer: copiar, pegar, guardar con nombre y cargar. Clic derecho sobre un knob o fader: copiar, pegar o volver al valor por defecto. Para usarlos otro día: «Guardar en archivo…» y después «Abrir archivo…». Un archivo de canal se puede abrir sobre cualquier otro canal (clic derecho sobre ese canal). No se copian la entrada ni la asignación de pistas.'],
  ['Tap tempo', 'En los efectos con tiempo o velocidad (delays, chorus, trémolo…), abrí sus controles y tocá TAP al pulso de la canción.'],
  ['Versiones anteriores', 'Antes de reemplazar o borrar el audio de una pista, la app guarda una copia en la carpeta «Versiones anteriores» del proyecto. Se conservan las 12 últimas y la primera desde que abriste el programa. Para recuperar una, importala en un canal.'],
  ['Deshacer', 'Solo se deshace la última toma. Deja de estar disponible si después importás audio o hacés un bounce sobre esas pistas, cambiás de cassette o cerrás el programa.'],
  ['Guardar y recuperar', 'Guardá el proyecto en una carpeta. Al terminar cada toma se copia un respaldo aparte: si el programa se cierra antes de guardar, al volver a abrir te ofrece recuperarla. La toma que se esté grabando en ese momento no se respalda.'],
  ['Cortes y retardo', 'Junto a «ASIO» se ve el retardo estimado, y el medidor de carga cuenta los cortes (clic para ponerlo en cero). Buffer 128 tiene la mitad del retardo que 256; si aparecen cortes, volvé a 256. Si la placa no cambia de tamaño, ajustalo en el panel de control de su driver.'],
  ['Metrónomo y afinador', 'Necesitan la placa conectada por ASIO. El clic va solo a la salida; si usás parlantes, el micrófono lo puede tomar.'],
  ['Marcas y repetición', 'Las marcas se guardan con el proyecto. Con dos o más podés repetir el tramo entre ellas. La repetición se apaga sola al grabar.'],
  ['Efectos extra', 'El botón Efectos extra elige dónde crear la carpeta. Copiá ahí los paquetes .js y volvé a abrir el programa. Son código: usá solo los de confianza.'],
];
