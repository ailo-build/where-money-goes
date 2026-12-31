# En qué se va tu dinero

Abre el archivo que tu banco te deja descargar y mira en qué se fue tu dinero. El archivo no sale de tu dispositivo.

<sub><a href="README.en.md">English</a></sub>

![Los gastos por tipo y por mes, con datos inventados](docs/screen-es.webp)

## Empezar

Necesitas Node 20 o superior. No hay nada que instalar:

```
npm start
```

Abre la dirección que aparece, casi siempre <http://localhost:8080>.

## Tu propia copia

Son solo archivos, sin servidor ni cuentas. Súbelos a cualquier hosting, incluso dentro de una carpeta de un sitio que ya tengas. En GitHub Pages funciona tal cual.

Después de la primera visita también abre sin conexión. Los navegadores solo lo permiten con `https`.

## Qué puedes cambiar

| Qué | Dónde |
|---|---|
| Cada palabra de la pantalla, en español e inglés | `app/gastos/textos.json` |
| Los colores de la página | `app/base/base.css` y el principio de `app/taller/taller.css` |
| Qué palabras van con cada tipo de gasto | `app/gastos/core/sort.js` |
| Cómo se reconocen las columnas, las fechas y los signos | `app/gastos/core/layout.js` y `app/gastos/core/cells.js` |
| Cómo se lee un estado de cuenta en PDF | `app/gastos/core/paper.js` |
| Lo que se repite, lo que subió y lo que cambió | `app/gastos/core/look.js` |
| El ejemplo inventado | `app/gastos/core/example.js` |

## Conviene saber

- Abre archivos CSV, Excel, OpenDocument, OFX, QFX y PDF. Un PDF escaneado, que es solo una imagen, no se puede leer.
- No se conecta a ningún banco ni pide contraseñas, salvo la que abre un PDF protegido.
- Si algo no queda claro en el archivo, como qué número es el día, lo pregunta. Los renglones que no entendió se muestran y no se suman.
- Tus movimientos se olvidan al cerrar la página, a menos que le pidas recordarlos. Los tipos que corriges sí se recuerdan.
- Cada banco escribe sus archivos a su manera. Las pruebas usan 21 archivos inventados de varios países. Si el tuyo se lee mal, agrega uno parecido en `tests/files.mjs`, con datos ficticios.
- La página no puede hablar con otros sitios.

## Créditos y licencia

Los estados de cuenta en PDF se leen con pdf.js, de [@mozilla](https://github.com/mozilla/pdf.js), y los de Excel se abren con fflate, de [@101arrowz](https://github.com/101arrowz/fflate). La letra es Geist, de [@vercel](https://github.com/vercel/geist-font). Todo lo incluido, con su licencia, está en [THIRD_PARTY.md](THIRD_PARTY.md). Lo demás es MIT.
