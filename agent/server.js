/** Tiny dashboard: `node server.js` — http://localhost:3000 (no dependencies). */
const http = require("http");
const { AgentController } = require("./controller");

const agent = new AgentController();
const PORT = Number(process.env.PORT || 3000);

const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Sentinel — HSK Agent</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px}
pre{background:#111;color:#0f0;padding:12px;border-radius:8px;white-space:pre-wrap}
input,button{font-size:16px;padding:8px}</style></head>
<body><h1>Sentinel — AI Trading Agent on HSK Chain</h1>
<p>Live vault status, positions and PnL. Send chat commands below.</p>
<pre id="status">loading…</pre>
<form onsubmit="send(event)"><input id="cmd" placeholder="status | pnl | set risk 0.8 | pause" size="40">
<button>Send</button></form>
<pre id="out"></pre>
<script>
async function refresh(){ const r = await fetch('/api/status'); document.getElementById('status').textContent = JSON.stringify(await r.json(), null, 2); }
async function send(e){ e.preventDefault(); const c = document.getElementById('cmd').value;
  const r = await fetch('/api/command', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({command:c})});
  document.getElementById('out').textContent = await r.text(); refresh(); }
refresh(); setInterval(refresh, 10000);
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(page);
    }
    if (req.url === "/api/status" && req.method === "GET") {
      try {
        await agent.refresh();
      } catch (e) {
        /* offline: report last known state */
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(agent.status(), null, 2));
    }
    if (req.url === "/api/command" && req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", async () => {
        const { command } = JSON.parse(body || "{}");
        const out = await agent.chatCommand(command || "help");
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end(out);
      });
      return;
    }
    res.writeHead(404);
    res.end("not found");
  } catch (err) {
    res.writeHead(500);
    res.end(err.message);
  }
});

server.listen(PORT, () => console.log(`Sentinel dashboard at http://localhost:${PORT}`));
