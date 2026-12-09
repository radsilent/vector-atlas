/**
 * Export utilities for Data Explorer (CSV and JSON).
 */

/**
 * Escape a CSV cell value (handles commas, quotes, newlines).
 */
function escapeCSVCell(value) {
  if (value == null) return '';
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Export rows to CSV and return a Blob.
 * @param {Array<Record<string, unknown>>} rows
 * @param {string[]} columns
 * @param {Record<string, string>} [columnLabels] - Optional map of column id -> display label
 */
export function exportToCSV(rows, columns, columnLabels = {}) {
  const headers = columns.map((col) => escapeCSVCell(columnLabels[col] ?? col));
  const csvRows = [
    headers.join(','),
    ...rows.map((row) =>
      columns.map((col) => escapeCSVCell(row[col])).join(',')
    ),
  ];
  const bom = '\uFEFF'; // UTF-8 BOM for Excel
  return new Blob([bom + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

/**
 * Export rows to JSON and return a Blob.
 */
export function exportToJSON(rows) {
  return new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
}

/**
 * Trigger a download of a Blob with the given filename.
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
