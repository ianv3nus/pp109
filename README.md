# TEAC 144 Autónomo P Escritorio

Versión virtual del portaestudio TEAC 144 para trabajar en una PC Windows. El objetivo es
grabar audio con la menor latencia y consumo de CPU posibles. No reproduce el ruteo original
del aparato: hay simplificaciones y agregados (efectos DSP e inserciones por canal).

## Punto de partida

Commit `105777a` de `ianv3nus/pp109` (23/12/2026), más estos cambios:

- **ASIO:** detección de drivers y compilación del módulo tomadas de `fix/desktop-native-only-audio`.

- **Entradas con ASIO:** se abren hasta 6 entradas y cada canal escucha la entrada elegida.
- **Cabezal y cinta:** desactivados en tiempo real; se aplican en el mixdown, sobre una copia de la cinta.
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
al subir cambios a `teac-144-escritorio`, y quedan en la sección Releases.
Para compilar a mano (Visual Studio 2022 Build Tools y Python): `npm run dist:win`.

En escritorio, el botón de conectar audio arranca ASIO (256 muestras) y, si no puede, usa WebAudio.

## Pendiente

- Probar con la placa real: entradas, latencia y uso de CPU.
- Efectos y envíos: revisar su costo antes de darlos por buenos en tiempo real.
- Recuperar de pp109, una por una, las mejoras del 24/12 (carpeta de proyecto, automatización).
