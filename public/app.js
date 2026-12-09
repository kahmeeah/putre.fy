const tvocValue = document.getElementById('tvoc-value');
const eco2Value = document.getElementById('eco2-value');
const tempValue = document.getElementById('temp-value');
const rhValue = document.getElementById('rh-value');
const pressValue = document.getElementById('press-value');
const bioValue = document.getElementById('bio-value');
const statusDisplay = document.getElementById('status');

// connect to WebSocket server
// const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
// const ws = new WebSocket(`${protocol}//${window.location.host}`);

const isLocal = window.location.hostname === "localhost";
const wsHost = isLocal ? "putre-fy.onrender.com" : window.location.host;
const ws = new WebSocket(`wss://${wsHost}`);





// const WS_URL = "wss://putre-fy.onrender.com";
// const ws = new WebSocket(WS_URL);


//show sensor data on html page
function updateSensorUI(sensors) {
  if (!sensors) return;
  if (sensors.tvoc !== undefined) tvocValue.textContent = `${sensors.tvoc} ppb`;
  if (sensors.eco2 !== undefined) eco2Value.textContent = `${sensors.eco2} ppm`;
  if (sensors.temp !== undefined) tempValue.textContent = `${sensors.temp} °C`;
  if (sensors.rh !== undefined) rhValue.textContent = `${sensors.rh} %`;
  if (sensors.press !== undefined) pressValue.textContent = `${sensors.press} hPa`;
  if (sensors.bioMv !== undefined) bioValue.textContent = `${sensors.bioMv} mV`;
}

ws.onopen = () => {
  console.log('Connected to server');
  statusDisplay.textContent = 'Connected';
  statusDisplay.style.color = 'green';
};

ws.onclose = () => {
  console.log('Disconnected from server');
  statusDisplay.textContent = 'Disconnected';
  statusDisplay.style.color = 'red';
};

ws.onerror = (error) => {
  console.error('WebSocket error:', error);
  statusDisplay.textContent = 'Error';
  statusDisplay.style.color = 'red';
};

ws.onmessage = (event) => {
  console.log('Message from server:', event.data);
  try {
    const data = JSON.parse(event.data);

    // handle initial state from server
    if (data.type === 'initialState') {
      updateSensorUI(data.state);
    }

    // handle live incoming readings from the Arduino
    if (data.type === 'sensorData') {
      updateSensorUI(data);
    }
  } catch (error) {
    console.error('Error parsing message:', error);
  }
};