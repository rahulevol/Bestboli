/**
 * Best Boli operations-sheet synchronizer.
 *
 * Paste this file into the Apps Script project bound to the private
 * "Best Boli Listing Operations" spreadsheet, then run installBestBoliSync
 * once. The protected export URLs stay in the hidden "Sync Config" tab and
 * are never committed to this repository.
 */

const BEST_BOLI_SYNC = Object.freeze({
  configSheet: "Sync Config",
  liveSheet: "Live Listings",
  attemptsSheet: "Payment Attempts",
  liveUrlCell: "B2",
  attemptsUrlCell: "B3",
  lastSuccessCell: "B5",
  lastErrorCell: "B6",
  dataStartRow: 5,
  maxRows: 2000,
  maxColumns: 40,
});

function fetchBestBoliCsv_(url) {
  if (typeof url !== "string" || !url.startsWith("https://bestboli.lol/api/ops/listings-export?")) {
    throw new Error("The protected Best Boli export URL is missing from Sync Config.");
  }
  const response = UrlFetchApp.fetch(url, {
    followRedirects: false,
    muteHttpExceptions: true,
    validateHttpsCertificates: true,
  });
  const status = response.getResponseCode();
  if (status !== 200) throw new Error(`Best Boli export returned HTTP ${status}.`);
  const rows = Utilities.parseCsv(response.getContentText().replace(/^\uFEFF/, ""));
  if (!rows.length || !rows[0].length || rows[0][0] !== "Operational Status") {
    throw new Error("Best Boli export returned an unexpected CSV shape.");
  }
  if (rows.length > BEST_BOLI_SYNC.maxRows || rows[0].length > BEST_BOLI_SYNC.maxColumns) {
    throw new Error("Best Boli export exceeded the configured Sheet bounds.");
  }
  return rows;
}

function replaceBestBoliRows_(sheet, rows) {
  const width = Math.max(...rows.map((row) => row.length));
  const normalized = rows.map((row) => row.concat(Array(width - row.length).fill("")));
  const availableRows = sheet.getMaxRows() - BEST_BOLI_SYNC.dataStartRow + 1;
  const clearRows = Math.min(availableRows, BEST_BOLI_SYNC.maxRows);
  const clearColumns = Math.min(sheet.getMaxColumns(), BEST_BOLI_SYNC.maxColumns);
  sheet.getRange(BEST_BOLI_SYNC.dataStartRow, 1, clearRows, clearColumns).clearContent();
  sheet.getRange(BEST_BOLI_SYNC.dataStartRow, 1, normalized.length, width).setValues(normalized);
}

function syncBestBoliPayments() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const config = spreadsheet.getSheetByName(BEST_BOLI_SYNC.configSheet);
  try {
    if (!config) throw new Error("Sync Config tab not found.");
    const liveSheet = spreadsheet.getSheetByName(BEST_BOLI_SYNC.liveSheet);
    const attemptsSheet = spreadsheet.getSheetByName(BEST_BOLI_SYNC.attemptsSheet);
    if (!liveSheet || !attemptsSheet) throw new Error("Best Boli operations tabs are missing.");

    const liveUrl = String(config.getRange(BEST_BOLI_SYNC.liveUrlCell).getValue()).trim();
    const attemptsUrl = String(config.getRange(BEST_BOLI_SYNC.attemptsUrlCell).getValue()).trim();
    const liveRows = fetchBestBoliCsv_(liveUrl);
    const attemptRows = fetchBestBoliCsv_(attemptsUrl);
    replaceBestBoliRows_(liveSheet, liveRows);
    replaceBestBoliRows_(attemptsSheet, attemptRows);
    config.getRange(BEST_BOLI_SYNC.lastSuccessCell).setValue(new Date());
    config.getRange(BEST_BOLI_SYNC.lastErrorCell).clearContent();
  } catch (error) {
    if (config) config.getRange(BEST_BOLI_SYNC.lastErrorCell).setValue(String(error));
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function installBestBoliSync() {
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === "syncBestBoliPayments")
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  syncBestBoliPayments();
  ScriptApp.newTrigger("syncBestBoliPayments").timeBased().everyMinutes(1).create();
}
