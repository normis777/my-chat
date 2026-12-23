const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    fs.readFile(path.join(__dirname, 'client.html'), (err, data) => {
      if (err) { res.writeHead(404); res.end('client.html not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  } else {
    res.writeHead(404); res.end();
  }
});

const wss = new WebSocket.Server({ server });
const rooms = new Map();
const history = new Map();

function broadcast(room, msg, except) {
  const members = rooms.get(room);
  if (!members) return;
  const data = JSON.stringify(msg);
  for (const ws of members) {
    if (ws !== except && ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

function addToHistory(room, msg) {
  if (!history.has(room)) history.set(room, []);
  const arr = history.get(room);
  arr.push(msg);
  if (arr.length > 100) arr.shift();
}

wss.on('connection', ws => {
  let myRoom = null;
  let myName = null;
  let myId = Math.random().toString(36).slice(2, 10);

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'join') {
      myRoom = String(msg.room || 'general').toLowerCase().slice(0, 30) || 'general';
      myName = String(msg.name || 'Гость').slice(0, 30) || 'Гость';

      if (!rooms.has(myRoom)) rooms.set(myRoom, new Set());
      rooms.get(myRoom).add(ws);

      ws.send(JSON.stringify({ type: 'welcome', id: myId, room: myRoom }));
      const hist = history.get(myRoom) || [];
      for (const h of hist) ws.send(JSON.stringify(h));

      const sys = { type: 'system', text: myName + ' присоединился', ts: Date.now() };
      addToHistory(myRoom, sys);
      broadcast(myRoom, sys);
      broadcast(myRoom, { type: 'members', count: rooms.get(myRoom).size });
      return;
    }

    if (!myRoom) return;

    if (msg.type === 'message') {
      const text = String(msg.text || '').trim().slice(0, 2000);
      if (!text) return;
      const out = { type: 'message', from: myId, name: myName, text, ts: Date.now() };
      addToHistory(myRoom, out);
      broadcast(myRoom, out);
    } else if (msg.type === 'typing') {
      broadcast(myRoom, { type: 'typing', from: myId, name: myName }, ws);
    }
  });

  ws.on('close', () => {
    if (!myRoom || !rooms.has(myRoom)) return;
    rooms.get(myRoom).delete(ws);
    if (rooms.get(myRoom).size === 0) {
      rooms.delete(myRoom);
      setTimeout(() => { if (!rooms.has(myRoom)) history.delete(myRoom); }, 5 * 60 * 1000);
    } else {
      const sys = { type: 'system', text: myName + ' покинул чат', ts: Date.now() };
      addToHistory(myRoom, sys);
      broadcast(myRoom, sys);
      broadcast(myRoom, { type: 'members', count: rooms.get(myRoom).size });
    }
  });
});

server.listen(PORT, () => {
  console.log('▶ http://localhost:' + PORT);
});