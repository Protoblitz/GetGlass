// A daily reminder through the person's own calendar, and the browser's offer to install the site.
const two = n => String(n).padStart(2, '0');
export function ics(time, link, now = new Date()) {
  const [h, m] = time.split(':').map(Number), day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GetGlass//EN', 'BEGIN:VEVENT', `UID:getglass-daily-${day}${two(h)}${two(m)}`, `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${day}T${two(h)}${two(m)}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:Study on GetGlass', `URL:${link}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Study on GetGlass', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
export let offer = null;
globalThis.addEventListener?.('beforeinstallprompt', e => { e.preventDefault(); offer = e; });
