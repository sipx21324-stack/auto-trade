import WebSocket from 'ws';
const ws = new WebSocket('wss://www.lbkex.net/ws/V2/');
let got = 0, pings = 0, closed = false;
ws.on('open', () => {
  console.log('OPEN', new Date().toISOString());
  ws.send(JSON.stringify({ action: 'subscribe', subscribe: 'tick', pair: 'btc_usdt' }));
});
ws.on('message', (raw) => {
  const s = raw.toString();
  if (s.includes('"ping"')) { pings++; ws.send(JSON.stringify({ pong: JSON.parse(s).ping, action: 'pong' })); return; }
  if (s.includes('"pong"')) return;
  got++;
  if (got % 10 === 0) console.log('ticks so far:', got, new Date().toISOString());
});
ws.on('close', (c) => { closed = true; console.log('CLOSED code', c, new Date().toISOString()); });
ws.on('error', (e) => console.log('ERR', e.message));
setTimeout(() => { console.log('FINAL ticks:', got, 'pings:', pings, 'closed:', closed); process.exit(0); }, 30000);
