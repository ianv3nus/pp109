# Cartuchos

## Paquetes de efectos (`effects/`)
1. Copiar `effects/ejemplo.ts`, cambiar `id`, parámetros y DSP.
2. Agregarlo a `effects/installed.ts`.

Aparece solo en los menús que declare en `slots`, con sus controles. Hoy se incluyen al compilar;
la carga desde una carpeta sin recompilar está pendiente.
Si una sesión usa un paquete que no está instalado, ese slot se abre sin efecto.

## Modelos (`models/`)
Ficha de cada portaestudio para la futura aplicación C.A.S.E. Por ahora describe al TEAC 144;
su código de sonido sigue dentro del motor compartido.
