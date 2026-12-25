'use strict';

const net = require('net');
const { startBrokerWithControlApi } = require('../broker/local-broker');
const { startSimulatorServer } = require('../simulator/index');
const { startHmiServer } = require('../hmi/server');

const TCP_PORT = Number(process.env.MQTT_TCP_PORT || 1883);
const WS_PORT = Number(process.env.MQTT_WS_PORT || 9001);
const HMI_PORT = Number(process.env.HMI_PORT || 3000);

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(600);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function main() {
  console.log('====================================================================');
  console.log('  MQTT SmartHouse HMI — Virtual Real-Time Fault-Tolerant System');
  console.log('====================================================================');

  let brokerHandle = null;
  const externalBrokerDetected = await isPortOpen(TCP_PORT);

  if (externalBrokerDetected) {
    console.log(`[Launcher] Detected existing MQTT Broker on port ${TCP_PORT} (e.g. Mosquitto). Using it.`);
  } else {
    console.log(`[Launcher] No external broker on :${TCP_PORT}. Starting built-in Mosquitto-compatible Aedes broker...`);
    brokerHandle = await startBrokerWithControlApi();
  }

  const simHandle = startSimulatorServer();
  const hmiServer = startHmiServer();

  console.log('--------------------------------------------------------------------');
  console.log(`  HMI Dashboard   : http://localhost:${HMI_PORT}`);
  console.log(`  MQTT TCP Broker : mqtt://localhost:${TCP_PORT}`);
  console.log(`  MQTT WebSockets : ws://localhost:${WS_PORT}`);
  console.log(`  Simulator API   : http://localhost:3001/api/state`);
  if (brokerHandle) {
    console.log('  Broker Control  : http://localhost:3002/status (Local Aedes mode)');
  }
  console.log('  Press Ctrl+C to stop all services.');
  console.log('--------------------------------------------------------------------');

  const shutdown = async () => {
    console.log('\n[Launcher] Shutting down SmartHouse services...');
    try {
      for (const node of simHandle.sim.nodes.values()) node.shutdown();
      simHandle.server.close();
      hmiServer.close();
      if (brokerHandle) {
        await brokerHandle.broker.stop('launcher_shutdown');
        brokerHandle.controlServer.close();
      }
    } catch (_) {}
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Launcher] Fatal startup error:', err);
  process.exit(1);
});
