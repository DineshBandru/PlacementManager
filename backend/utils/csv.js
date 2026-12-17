"use strict";

/**
 * Escapes a single cell value according to RFC 4180 and neutralizes CSV formula injection.
 */
function escapeCsvCell(value) {
  if (value === null || value === undefined) return "";

  let str = String(value);
  // Prevent spreadsheet formula execution when opened in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Converts headers and row arrays into a UTF-8 BOM CSV string for clean Excel compatibility.
 */
function buildCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Sends a downloadable CSV response with safe filename sanitization.
 */
function sendCsv(res, filename, headers, rows) {
  const safeName = String(filename || "export.csv").replace(/[^a-zA-Z0-9._-]/g, "_");
  const csvContent = buildCsv(headers, rows);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  return res.status(200).send(csvContent);
}

module.exports = {
  escapeCsvCell,
  buildCsv,
  sendCsv
};
