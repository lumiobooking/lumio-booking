/**
 * rt428 — Alberta, the NWT and British Columbia stopped changing clocks on 2026-03-08 (IANA tzdb
 * 2026c): America/Edmonton is UTC-6 and America/Vancouver UTC-7 all year. A runtime with an older time-zone database (older phones and browsers, an older
 * Node on the server) still puts the winter at UTC-7, so a Calgary salon's times move by an hour
 * whenever two devices disagree (An Sen: "khách vẫn bị lệch giờ book 1h").
 *
 * This patch does nothing on a runtime that already knows. On one that does not, every format in
 * those zones for an instant from 2026-03-08 on uses the fixed offset;
 * earlier instants keep the old rules. resolvedOptions() still names the salon's zone.
 * The same source runs in the browser (inline in <head>, before any app code) and on the server.
 */
export const TZ_FIX_SOURCE = `(function (g, force) {
  try {
    var I = g.Intl, D = I && I.DateTimeFormat;
    if (!D || D.__lumioAlberta) return;
    // Alberta, the NWT and British Columbia stopped changing clocks on 2026-03-08 (tzdb 2026c):
    // Alberta/NWT stay UTC-6 and BC stays UTC-7 all year. Older phones, browsers and servers still
    // fall back in winter, which moves every time by an hour.
    var ZONES = { 'America/Edmonton': 'Etc/GMT+6', 'America/Yellowknife': 'Etc/GMT+6', 'America/Inuvik': 'Etc/GMT+6', 'Canada/Mountain': 'Etc/GMT+6',
      'America/Vancouver': 'Etc/GMT+7', 'Canada/Pacific': 'Etc/GMT+7' };
    var FROM = Date.UTC(2026, 2, 8, 9);
    var hour = function (tz) { return parseInt(new D('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date(Date.UTC(2026, 11, 1, 12))), 10); };
    if (!force && hour('America/Edmonton') === 6 && hour('America/Vancouver') === 5) return; // this runtime already knows
    var hit = function (o) { return o && typeof o.timeZone === 'string' && ZONES.hasOwnProperty(o.timeZone); };
    var swap = function (o) { var c = {}; for (var k in o) c[k] = o[k]; c.timeZone = ZONES[o.timeZone]; return c; };
    var ms = function (d) { return d === undefined ? Date.now() : (d instanceof Date ? d.getTime() : +d); };
    function Patched(locales, options) {
      if (!hit(options)) return new D(locales, options);
      var orig = new D(locales, options), fixed = new D(locales, swap(options));
      var pick = function (d) { var t = ms(d); return t >= FROM ? fixed : orig; };
      return {
        format: function (d) { return pick(d).format(d === undefined ? new Date() : d); },
        formatToParts: function (d) { return pick(d).formatToParts(d === undefined ? new Date() : d); },
        formatRange: function (a, b) { return pick(a).formatRange(a, b); },
        formatRangeToParts: function (a, b) { return pick(a).formatRangeToParts(a, b); },
        resolvedOptions: function () { return orig.resolvedOptions(); },
      };
    }
    Patched.supportedLocalesOf = D.supportedLocalesOf;
    Patched.prototype = D.prototype;
    Patched.__lumioAlberta = true;
    I.DateTimeFormat = Patched;
    var P = Date.prototype;
    ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].forEach(function (name) {
      var f = P[name];
      P[name] = function (locales, options) {
        if (hit(options) && this.getTime() >= FROM) return f.call(this, locales, swap(options));
        return f.call(this, locales, options);
      };
    });
  } catch (e) { /* never break the page over this */ }
})`;

let done = false;
/** Install once in this process (server side, or a test). */
export function installTzFix(force = false): void {
  if (done && !force) return;
  done = true;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  (new Function('return ' + TZ_FIX_SOURCE)() as (g: unknown, f: boolean) => void)(globalThis, force);
}

/** For the root layout: an inline script that runs before the app's own code. */
export const TZ_FIX_SCRIPT = `(${TZ_FIX_SOURCE})(window, false);`;
