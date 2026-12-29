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
  ['Grabar', 'REC graba las pistas armadas sobre lo que haya: como en un cassette, lo anterior se borra. Desde Estudio › Toma podés grabar con cuenta previa o entrar con pre-roll.'],
  ['Deshacer', 'Solo se deshace la última toma. Deja de estar disponible si después importás audio o hacés un bounce sobre esas pistas, cambiás de cassette o cerrás el programa.'],
  ['Guardar y recuperar', 'Guardá el proyecto en una carpeta. Mientras grabás se va copiando un respaldo aparte: si el programa o la placa se cortan, al volver a abrir te ofrece recuperar la toma. Se pueden perder los últimos segundos.'],
  ['Metrónomo y afinador', 'Necesitan la placa conectada por ASIO. El clic va solo a la salida; si usás parlantes, el micrófono lo puede tomar.'],
  ['Marcas y repetición', 'Las marcas se guardan con el proyecto. Con dos o más podés repetir el tramo entre ellas. La repetición se apaga sola al grabar.'],
  ['Efectos extra', 'El botón Efectos extra elige dónde crear la carpeta. Copiá ahí los paquetes .js y volvé a abrir el programa. Son código: usá solo los de confianza.'],
];
