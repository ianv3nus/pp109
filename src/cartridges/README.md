# Cartuchos

## Paquetes de efectos (`effects/`)
1. Copiar `effects/ejemplo.ts`, cambiar `id`, parámetros y DSP.
2. Agregarlo a `effects/installed.ts`.

Aparece solo en los menús que declare en `slots`, con sus controles. Además de los incluidos al compilar,
la aplicación de escritorio carga al abrirse los `.js` de la carpeta `TEAC 144 Efectos`, creada donde elija el usuario desde "Efectos extra" (uno o varios efectos por archivo).
Si una sesión usa un paquete que no está instalado, ese slot se abre sin efecto.

## Modelos (`models/`)
Ficha de cada portaestudio para la futura aplicación C.A.S.E. Por ahora describe al TEAC 144;
su código de sonido sigue dentro del motor compartido.
