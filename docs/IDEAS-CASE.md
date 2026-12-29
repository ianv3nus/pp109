# Ideas pendientes: TEAC 144 como cartucho de C.A.S.E.

Notas de diseño acordadas en conversación. Nada de esto está implementado todavía.

## Arquitectura
- Consola madre: audio, transporte, pistas, mezcla y guardado.
- Cartucho de modelo: previo, EQ, cinta y cabezal, controles y aspecto. Declara qué es intercambiable en C.A.S.E. (previo y EQ; cinta y cabezal no).
- Subcartuchos de efectos (propios): cargables en modelos individuales y en C.A.S.E. Ej.: banco Geloso (cinta, alambre, amplificador modificado), pedales.
- C.A.S.E. suma además efectos que los modelos individuales no traen.
- Apps móviles solo para modelos individuales. VST (channel strip por modelo y colección de previos/EQ) para el final.

## Orden propuesto
1. Formato de efectos: HECHO para efectos extra (ver src/cartridges). Los existentes siguen como estaban.
2. TEAC 144 como primer cartucho: hecha la ficha; falta separar su código de sonido del motor compartido.
3. Carga de cartuchos desde carpeta.
En cada paso: mismo audio antes y después, y las sesiones guardadas siguen abriendo.

## Cintas
- Cada cartucho trae las recomendadas por su manual; las experimentales (cromo, comunes) como subcartucho opcional.
- Cambiar de cinta en la sesión activa: guardar cada toma limpia y regenerar el color desde ella, sin acumular.
- C-90 frente a C-60: algo más de wow & flutter, print-through y menos margen. Sutil, sin glitches.
- Descartado: estiramiento y degradación por reproducción. Es una contra del formato que no se quiere reproducir (se mencionó solo como contexto del origen del proyecto).

## Otras
- Batería electrónica / caja de ritmos que escribe en una pista libre; modo en vivo más adelante.
