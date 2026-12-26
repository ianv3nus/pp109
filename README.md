# TEAC 144 Autónomo P Escritorio

Versión virtual del portaestudio TEAC 144 para trabajar en una PC Windows. El objetivo es
grabar audio con la menor latencia y consumo de CPU posibles. No reproduce el ruteo original
del aparato: hay simplificaciones y agregados (efectos DSP e inserciones por canal).

## Punto de partida

Commit `105777a` de `ianv3nus/pp109` (23/12/2026), más estos cambios:

- **ASIO:** detección de drivers y compilación del módulo tomadas de `fix/desktop-native-only-audio`.

- **Entradas con ASIO:** se abren hasta 6 entradas y cada canal escucha la entrada elegida.
- **Cabezal y cinta:** nunca en tiempo real. Se imprimen en cada toma al parar de grabar
  (grabación y reproducción) y de nuevo en la pista destino de un bounce. El mixdown no agrega
  color: en la vida real lo pondría el aparato y la cinta donde se graba la mezcla.
- **Proyecto:** al abrir, el escritorio pregunta en qué carpeta guardar; la sesión y el audio van solo ahí.
- **Panel:** botón verde de placa en línea (conectar/desconectar), aspecto original al abrir
  (ECO opcional), sectores grabados en la línea de tiempo y clip que se borra con un clic.
- Se quitó `asio-diagnostic.log`, que tenía datos personales.
- Se declararon las dependencias de las pruebas.

## Uso

Requiere Node 22 y Bun.

```sh
bun install
bun run dev                        # versión web
bun run dev:electron               # escritorio
bunx vitest run                    # pruebas
```

El instalador y el portable de Windows, con ASIO incluido, se generan solos en GitHub Actions
al subir cambios a `teac-144-escritorio`. Se publican en Releases solo si el mensaje del commit
incluye `[release]` (o al lanzar el flujo a mano).
Para compilar a mano (Visual Studio 2022 Build Tools y Python): `npm run dist:win`.

En escritorio, el botón de conectar audio arranca ASIO (256 muestras) y, si no puede, usa WebAudio.

## Pendiente

- Probar con la placa real: entradas, latencia y uso de CPU.
- Efectos y envíos: revisar su costo antes de darlos por buenos en tiempo real.
- Recuperar de pp109, si hace falta, la automatización del 24/12.
