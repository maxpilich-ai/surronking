// A request that is still in progress when a stop is asked for: it sends an
// empty contact form (which stage refuses and does not save) slowly, over about
// 3 seconds, then reads the answer at full speed. Prints the answer's status and
// how long it took. Stage only.
//   node notes/2026-12-09-start-by-itself/slow-request.mjs
import http from 'node:http';

const body = `name=&email=&message=${'x'.repeat(290)}`;
const started = Date.now();
const req = http.request('http://localhost:8081/contact', {
  method: 'POST',
  headers: { Origin: 'http://localhost:8081', 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
}, (res) => {
  res.resume();
  res.on('end', () => console.log(`slow request: answered ${res.statusCode} after ${((Date.now() - started) / 1000).toFixed(1)} s`));
});
req.on('error', (error) => console.log(`slow request: FAILED after ${((Date.now() - started) / 1000).toFixed(1)} s: ${error.message}`));
let sent = 0;
const timer = setInterval(() => {
  req.write(body.slice(sent, sent + 30));
  sent += 30;
  if (sent >= body.length) { clearInterval(timer); req.end(); }
}, 300);
