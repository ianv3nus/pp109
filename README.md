# TEAC 144 Autónomo P Escritorio

Versión virtual del portaestudio TEAC 144 para trabajar en una PC Windows. El objetivo es
grabar audio con la menor latencia y consumo de CPU posibles. No reproduce el ruteo original
del aparato: hay simplificaciones y agregados (efectos DSP e inserciones por canal).

## Punto de partida

Commit `105777a` de `ianv3nus/pp109` (23/12/2026), más estos cambios:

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

Para el instalador de Windows con ASIO (necesita Visual Studio 2022 Build Tools y Python):

```sh
bun run build:app
set ASIO_BACKEND=cwasio
set ASIO_TARGET_ELECTRON=1
bun run build:asio
```

El módulo compilado (`native/asio/build/Release/teac144_asio.node`) debe quedar en
`resources/asio/` antes de empaquetar con `electron-builder`. Ver `native/asio/README_ASIO.md`.

## Pendiente

- Probar con la placa real: entradas, latencia y uso de CPU.
- Efectos y envíos: revisar su costo antes de darlos por buenos en tiempo real.
- Recuperar de pp109, una por una, las mejoras del 24/12 (carpeta de proyecto, automatización).
