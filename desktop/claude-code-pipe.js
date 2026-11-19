/*
 * The MCP server Claude Code starts for Jell-E's tools (desktop/claude-code.js):
 * just a pipe. It joins its stdin and stdout to Jell-E's tool server, a named
 * pipe (a socket file elsewhere) given as its argument, and Jell-E does the
 * rest. Run by Electron as plain Node (ELECTRON_RUN_AS_NODE).
 */
'use strict';

const net = require('net');

const socket = net.connect(process.argv[2]);
process.stdin.pipe(socket);
socket.pipe(process.stdout);
socket.on('error', () => process.exit(1));
socket.on('close', () => process.exit(0));
process.stdin.on('end', () => socket.end());
