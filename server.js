const http = require("http");
const { WebSocketServer } = require("ws");

const express = require("express");
const app = express();
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);


const wss = new WebSocketServer({ server });

let latestData = {
  type: "sensorData",
  tvoc: 0,
  eco2: 400,
  temp: 0,
  rh: 0,
  press: 0,
  bioMv: 0,
};

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "initialState", state: latestData }));

  ws.on("message", (rawMessage) => {
    try {
      const msg = JSON.parse(rawMessage.toString());
      if (msg.type === "ping") return;

      if (msg.type === "sensorData") {
        latestData = msg;
        const outgoing = JSON.stringify(msg);
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === 1) {
            client.send(outgoing);
          }
        });
      }
    } catch (err) {
      console.error("Invalid JSON:", err.message);
    }
  });

   ws.on('close', () => {
    console.log('Client disconnected');
    clients.delete(ws);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
  
});

server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});