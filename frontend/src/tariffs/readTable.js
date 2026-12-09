/** Read a CSV or Excel file in the browser into { columns, rows }. Nothing leaves the browser until the user saves. */
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}

function toObjects(matrix) {
  const [head, ...body] = matrix;
  const columns = (head || []).map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
  const rows = body.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] == null ? '' : String(r[i]).trim()])));
  return { columns, rows };
}

export async function readTable(file) {
  if (/\.(xlsx|xlsm)$/i.test(file.name)) {
    const { default: readXlsx } = await import('read-excel-file/browser');
    return toObjects(await readXlsx(file));
  }
  return toObjects(parseCsv(await file.text()));
}
