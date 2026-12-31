# Where your money goes

Open the file your bank lets you download and see where your money went. The file never leaves your device.

<sub><a href="README.md">Español</a></sub>

![Spending by type and by month, with made-up data](docs/screen-en.webp)

## Start

You need Node 20 or newer. There is nothing to install:

```
npm start
```

Open the address it prints, usually <http://localhost:8080>.

## Your own copy

It's just plain files, with no server or accounts. Upload them to any web host, even inside a folder of a site you already have. It works as is on GitHub Pages.

After the first visit it also opens without a connection. Browsers allow that only with `https`.

## What you can change

| What | Where |
|---|---|
| Every word on the screen, in Spanish and English | `app/gastos/textos.json` |
| The colors of the page | `app/base/base.css` and the top of `app/taller/taller.css` |
| Which words go with each type of spending | `app/gastos/core/sort.js` |
| How columns, dates and signs are recognized | `app/gastos/core/layout.js` and `app/gastos/core/cells.js` |
| How a PDF statement is read | `app/gastos/core/paper.js` |
| What repeats, what went up and what changed | `app/gastos/core/look.js` |
| The made-up example | `app/gastos/core/example.js` |

## Good to know

- It opens CSV, Excel, OpenDocument, OFX, QFX and PDF files. A scanned PDF, which is only a picture, can't be read.
- It doesn't connect to any bank and asks for no passwords, except the one that opens a locked PDF.
- If something isn't clear in the file, like which number is the day, it asks. Lines it couldn't understand are shown and left out of the totals.
- Your transactions are forgotten when you close the page, unless you ask it to remember them. The types you correct are remembered.
- Banks write their files in many ways. The tests use 21 made-up files from several countries. If yours isn't read right, add a similar one to `tests/files.mjs`, using fake data.
- The page is not allowed to talk to other sites.

## Credits and license

PDF statements are read with pdf.js by [@mozilla](https://github.com/mozilla/pdf.js), and Excel files are unpacked with fflate by [@101arrowz](https://github.com/101arrowz/fflate). The font is Geist, by [@vercel](https://github.com/vercel/geist-font). Everything included, with its license, is in [THIRD_PARTY.md](THIRD_PARTY.md). The rest is MIT.
