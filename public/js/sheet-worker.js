// Reads spreadsheets away from the page, so a harmful or broken file can't touch the site or freeze it.
importScripts('/vendor/xlsx.full.min.js');
onmessage = e => {
  try {
    const wb = XLSX.read(e.data, { type: 'array' });
    const sheets = wb.SheetNames.map(n => ({ sheet: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) }));
    postMessage({ sheets: JSON.parse(JSON.stringify(sheets)) });
  } catch (err) { postMessage({ error: String(err && err.message || err) }); }
};
