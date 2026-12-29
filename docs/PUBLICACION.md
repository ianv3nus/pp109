# Antes de distribuir

## Firma digital del instalador
Sin firma, Windows muestra "Windows protegió su PC". Para firmar hace falta un certificado de
firma de código a tu nombre (pago; lo emite una autoridad certificante). La compilación ya está
preparada: si el certificado es un archivo `.pfx`, cargá en GitHub › Settings › Secrets › Actions:

- `WINDOWS_CERT_BASE64`: el `.pfx` convertido a base64.
- `WINDOWS_CERT_PASSWORD`: su contraseña.

Los certificados que se entregan en un token físico o en un servicio en la nube necesitan otra
configuración. Verificá el formato antes de comprar.

## Nombre y marca propios
Falta decidir el nombre. Cuando esté, hay que cambiar:

- `electron-builder.yml`: `appId`, `productName`, `copyright`, `executableName`, `artifactName`, `shortcutName`.
- El nombre de la ventana y de las carpetas en `desktop/main.ts` y `desktop/effectPacks.ts`.
- Los textos con "TEAC" en la interfaz y los dibujos de marca.

Cambiar `appId` o `productName` hace que Windows lo trate como otra aplicación (otra carpeta de
datos): conviene hacerlo una sola vez, antes de distribuir.
