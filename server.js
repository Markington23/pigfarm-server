const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const os = require('os');
const path = require('path');

const app = express();
const server = http.createServer(app);

// WebSocket server — path /ws so Railway can route it properly
const wss = new WebSocket.Server({ noServer: true });

// Handle WebSocket upgrade manually so it works on Railway
server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

const DATA_FILE = path.join(__dirname, 'pigfarm_data.json');
const PORT = process.env.PORT || 3000;

// CORS — allow connections from any origin
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.json({ limit: '20mb' }));
app.use(express.static(__dirname));

function emptyData() {
  return {
    pigs: [], batches: [], breedingRecords: [], mortalityRecords: [],
    financeRecords: [], feedLogs: [], feedStockKg: 0, pricePerKg: 0,
    feedCostPerKg: 0,
    counters: { pigCounter:1, breedCounter:1, deathCounter:1,
                financeCounter:1, batchCounter:1, feedLogCounter:1 },
    lastUpdated: new Date().toISOString()
  };
}

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE))
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch(e) {}
  return emptyData();
}

function saveData(data) {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); }
  catch(e) { console.error('Save error:', e.message); }
}

let farmData = loadData();

function broadcast(data, exclude) {
  const msg = JSON.stringify({ type: 'sync', data });
  wss.clients.forEach(client => {
    if (client !== exclude && client.readyState === WebSocket.OPEN)
      client.send(msg);
  });
}

// REST API
app.get('/api/data', (req, res) => res.json(farmData));

app.post('/api/data', (req, res) => {
  if (!req.body || !Array.isArray(req.body.pigs))
    return res.status(400).json({ error: 'Invalid data' });
  farmData = req.body;
  farmData.lastUpdated = new Date().toISOString();
  saveData(farmData);
  broadcast(farmData, null);
  res.json({ ok: true, lastUpdated: farmData.lastUpdated });
});

app.get('/api/stats', (req, res) => {
  res.json({
    pigs: (farmData.pigs||[]).filter(p=>!p.dead).length,
    batches: (farmData.batches||[]).length,
    pregnancies: (farmData.breedingRecords||[]).filter(r=>r.status==='pregnant').length,
    lastUpdated: farmData.lastUpdated || 'never'
  });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'desktop.html')));

// WebSocket connections
wss.on('connection', (socket, req) => {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  console.log('Client connected:', ip);
  socket.send(JSON.stringify({ type: 'sync', data: farmData }));

  socket.on('message', raw => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'sync' && msg.data && Array.isArray(msg.data.pigs)) {
        farmData = msg.data;
        farmData.lastUpdated = new Date().toISOString();
        saveData(farmData);
        broadcast(farmData, socket);
        console.log('Synced — ', farmData.pigs.filter(p=>!p.dead).length, 'pigs');
      }
    } catch(e) {}
  });

  socket.on('close', () => console.log('Disconnected:', ip));
});

function getLocalIP() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets))
    for (const net of nets[name])
      if (net.family === 'IPv4' && !net.internal) return net.address;
  return 'localhost';
}

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║        🐷 PigFarm Manager - Server Running        ║');
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  Local   : http://localhost:${PORT}                   ║`);
  console.log(`║  Network : http://${ip}:${PORT}              ║`);
  console.log('╚══════════════════════════════════════════════════╝\n');
});

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const DATA_FILE = path.join(__dirname, 'pigfarm_data.json');
const PORT = process.env.PORT || 3000;

// CORS — allow phone browser and any client to connect
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.json({ limit: '20mb' }));
app.use(express.static(__dirname));

// ── Data helpers ─────────────────────────────────────────────────
function emptyData() {
  return {
    pigs: [], batches: [], breedingRecords: [], mortalityRecords: [],
    financeRecords: [], feedLogs: [], feedStockKg: 0, pricePerKg: 0,
    feedCostPerKg: 0,
    counters: { pigCounter:1, breedCounter:1, deathCounter:1,
                financeCounter:1, batchCounter:1, feedLogCounter:1 },
    lastUpdated: new Date().toISOString()
  };
}

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE))
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch(e) { console.error('Load error:', e.message); }
  return emptyData();
}

function saveData(data) {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); }
  catch(e) { console.error('Save error:', e.message); }
}

let farmData = loadData();

// ── Broadcast to all WebSocket clients ───────────────────────────
function broadcast(data, exclude) {
  const msg = JSON.stringify({ type: 'sync', data });
  wss.clients.forEach(client => {
    if (client !== exclude && client.readyState === WebSocket.OPEN)
      client.send(msg);
  });
}

// ── REST API ─────────────────────────────────────────────────────
app.get('/api/data', (req, res) => res.json(farmData));

app.post('/api/data', (req, res) => {
  if (!req.body || !Array.isArray(req.body.pigs))
    return res.status(400).json({ error: 'Invalid data' });
  farmData = req.body;
  farmData.lastUpdated = new Date().toISOString();
  saveData(farmData);
  broadcast(farmData, null);
  res.json({ ok: true, lastUpdated: farmData.lastUpdated });
});

app.get('/api/stats', (req, res) => {
  res.json({
    pigs: (farmData.pigs||[]).filter(p=>!p.dead).length,
    batches: (farmData.batches||[]).length,
    pregnancies: (farmData.breedingRecords||[]).filter(r=>r.status==='pregnant').length,
    lastUpdated: farmData.lastUpdated || 'never'
  });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'desktop.html')));

// ── WebSocket ────────────────────────────────────────────────────
wss.on('connection', (socket, req) => {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  console.log('Client connected:', ip);
  socket.send(JSON.stringify({ type: 'sync', data: farmData }));

  socket.on('message', raw => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'sync' && msg.data && Array.isArray(msg.data.pigs)) {
        farmData = msg.data;
        farmData.lastUpdated = new Date().toISOString();
        saveData(farmData);
        broadcast(farmData, socket);
        console.log('Synced from', ip, '—', farmData.pigs.filter(p=>!p.dead).length, 'pigs');
      }
    } catch(e) {}
  });

  socket.on('close', () => console.log('Disconnected:', ip));
});

// ── Start ────────────────────────────────────────────────────────
function getLocalIP() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets))
    for (const net of nets[name])
      if (net.family === 'IPv4' && !net.internal) return net.address;
  return 'localhost';
}

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║        🐷 PigFarm Manager - Local Server          ║');
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  Desktop : http://localhost:${PORT}                   ║`);
  console.log(`║  Same WiFi: http://${ip}:${PORT}              ║`);
  console.log('║                                                   ║');
  console.log('║  For remote access run: npx ngrok http 3000      ║');
  console.log('╚══════════════════════════════════════════════════╝\n');
});
