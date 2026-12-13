// Read contributionCalendar from the GitHub GraphQL API. Only aggregated
// counts and dates are rendered, never repository names or credentials.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const calendar = JSON.parse(readFileSync(0, 'utf8'));
const days = calendar.weeks.flatMap((week) => week.contributionDays);
assert(days.length >= 365 && days.length <= 371, 'Expected a year of contributions');
for (const [i, day] of days.entries()) {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isFinite(Date.parse(day.date)));
  assert(Number.isSafeInteger(day.contributionCount) && day.contributionCount >= 0);
  if (i) assert.equal(Date.parse(day.date) - Date.parse(days[i - 1].date), 86400000);
}

// GitHub may count both versions after a force push. On the affected dates
// compare only Markpad's contribution subtotal with its actual author dates.
// Never add contributions. Retire the correction once GitHub has recounted.
const importVisible = days[0].date <= '2026-06-23';
let duplicates = 0;
// The import ended on June 23 by author date. All 126 later commits retained
// their dates. Skip the correction if the historical window changes.
if (calendar.markpadDates?.length === 126 && Array.isArray(calendar.markpad)) {
  const actual = new Map([['2026-06-24', 0]]);
  for (const date of calendar.markpadDates) actual.set(date, (actual.get(date) ?? 0) + 1);
  const reported = new Map(
    calendar.markpad.map(({ occurredAt, commitCount }) => [occurredAt.slice(0, 10), commitCount]),
  );
  for (const day of days) {
    if (!actual.has(day.date)) continue;
    const count = reported.get(day.date) ?? 0;
    const excess = count - actual.get(day.date);
    const limit = day.date === '2026-06-24' ? 642 : actual.get(day.date);
    if (Number.isInteger(count) && excess > 0 && excess <= limit && count <= day.contributionCount) {
      day.contributionCount -= excess;
      duplicates += excess;
    }
  }
}
if (duplicates) console.error('Excluded ' + duplicates + ' stale Markpad revisions.');

const number = (n) => n.toLocaleString('en-US');
const format = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const dateLabel = (date) => format.format(new Date(date));
const total = days.reduce((sum, d) => sum + d.contributionCount, 0);
const active = days.filter((d) => d.contributionCount).length;
const peak = days.reduce((max, d) => (d.contributionCount >= max.contributionCount ? d : max));
const lastWeek = days.slice(-7).reduce((sum, d) => sum + d.contributionCount, 0);
let streak = 0,
  longest = 0;
for (const day of days) {
  streak = day.contributionCount ? streak + 1 : 0;
  longest = Math.max(longest, streak);
}
const range = dateLabel(days[0].date) + ' – ' + dateLabel(days.at(-1).date);
const summary = number(total) + ' contributions across ' + active + ' active days, ' + range;
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="500" viewBox="0 0 1100 500" role="img" aria-labelledby="title desc">',
  '<title id="title">' + summary + '</title>',
  '<desc id="desc">Daily GitHub activity. Bar heights use a logarithmic scale. Peak of ' +
    peak.contributionCount +
    ' on ' +
    peak.date +
    '.</desc>',
  '<style>text{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;fill:#b5c4d6;font-size:16px}.value{font-size:34px;font-weight:bold;fill:#f0f6fc}.total{fill:#63e6a6}.month{font-size:15px;fill:#9eafc1}</style>',
  '<rect width="1100" height="500" rx="18" fill="#0d1117"/>',
];
function text(x, y, label, cls = '', anchor = 'start') {
  svg.push(
    '<text class="' +
      cls +
      '" x="' +
      x +
      '" y="' +
      y +
      '" text-anchor="' +
      anchor +
      '">' +
      label +
      '</text>',
  );
}
for (const [x, value, label] of [
  [38, number(total), 'Contributions'],
  [302, active, 'Active days'],
  [555, longest + (longest === 1 ? ' day' : ' days'), 'Longest streak'],
  [815, number(lastWeek), 'Last 7 days'],
]) {
  text(x, 51, value, x === 38 ? 'value total' : 'value');
  text(x, 78, label);
}

// Project week and weekday along different axes. Scale only the display
// height so even a very busy day cannot flatten the rest of the year.
const offset = new Date(days[0].date).getUTCDay();
const weeks = Math.ceil((offset + days.length) / 7);
const stepX = 925 / weeks,
  stepY = 133 / weeks;
// Use log2(1 + count) for true zero days and bound the tallest block below the headings.
const unit = Math.min(10, 87 / Math.log2(1 + Math.max(1, peak.contributionCount)));
const thresholds = [0, 1, 5, 15, 30];
const palette = [
  ['#242d38', '#161e29', '#1d2632'],
  ['#145841', '#0b302b', '#0e4437'],
  ['#18955b', '#10513e', '#116846'],
  ['#32c679', '#137450', '#20975f'],
  ['#74edab', '#1ca066', '#32c37a'],
];
const rounded = (n) => Math.round(n * 10) / 10;
function path(x, y, d, fill) {
  svg.push('<path fill="' + fill + '" d="M' + rounded(x) + ' ' + rounded(y) + d + 'z"/>');
}

for (const [i, { date, contributionCount: n }] of days.entries()) {
  const w = Math.floor((offset + i) / 7),
    dow = (i + offset) % 7;
  const x = 128 + w * stepX - dow * 12,
    y = 185 + w * stepY + dow * 12;
  const [top, left, right] = palette[thresholds.findLastIndex((k) => n >= k)];
  const h = 3 + Math.round(unit * Math.log2(1 + n));
  const a = rounded(stepX * 0.94),
    b = rounded(stepY * 0.94);
  svg.push(
    '<g><title>' + date + ' · ' + n + (n === 1 ? ' contribution' : ' contributions') + '</title>',
  );
  path(x - 11, y + 11, 'l' + a + ' ' + b + 'v-' + h + 'l-' + a + ' -' + b, left);
  path(x + a, y + b, 'l-11 11v-' + h + 'l11 -11', right);
  path(x, y - h, 'l' + a + ' ' + b + 'l-11 11l-' + a + ' -' + b, top);
  svg.push('</g>');
  if (date.endsWith('-01')) {
    text(
      51 + stepX * w,
      296 + stepY * w,
      new Date(date).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
      'month',
      'middle',
    );
  }
}
if (importVisible) text(38, 399, 'Imported Markpad work uses estimated author dates.', 'month');
if (duplicates) text(38, 421, 'Duplicate Markpad revisions excluded.', 'month');
text(38, 470, range);
text(1060, 470, 'Daily contributions · Log scale', '', 'end');
// The legend uses fixed ranges. Colour keeps the same meaning all year.
for (const [i, bin] of ['0', '1–4', '5–14', '15–29', '30+'].entries()) {
  const left = [365, 420, 492, 577, 676][i];
  svg.push(
    '<rect x="' + left + '" y="457" width="14" height="14" rx="3" fill="' + palette[i][0] + '"/>',
  );
  text(left + 21, 470, bin);
}
svg.push('</svg>');
console.log(svg.join('\n'));
