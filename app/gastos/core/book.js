// The spreadsheets, with the readers of the converter. Apart, so the page doesn't bring them: only the worker needs them.
import { unzip } from '../../convertir/core/zip.js';
import { readXlsx } from '../../convertir/core/sheet/xlsx.js';
import { readOds } from '../../convertir/core/sheet/ods.js';
import { readXls } from '../../convertir/core/sheet/xls.js';
export const bookOf = (bytes) => (bytes[0] === 0xd0 ? readXls(bytes) : unzip(bytes)['content.xml'] ? readOds(bytes) : readXlsx(bytes));
