import { Peer } from 'peerjs';

const PREFIX = 'vrfun-monster-arena-';

// Standard: öffentlicher PeerJS-Server. Optional eigener Server per URL:
// ?peerhost=localhost&peerport=9000&peerpath=/&peersecure=0
function peerOptions() {
  const p = new URLSearchParams(location.search);
  const o = { debug: 1 };
  if (p.get('peerhost')) {
    o.host = p.get('peerhost');
    o.port = Number(p.get('peerport') || 9000);
    o.path = p.get('peerpath') || '/';
    o.secure = p.get('peersecure') === '1';
  }
  return o;
}

export function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

// Host öffnet einen Raum unter dem Code. onConn wird pro verbundenem Client aufgerufen.
export function createHost(code, { onReady, onConn, onError }) {
  const peer = new Peer(PREFIX + code, peerOptions());
  peer.on('open', () => onReady?.());
  peer.on('connection', (c) => c.on('open', () => onConn(c)));
  peer.on('error', (e) => onError?.(e));
  return peer;
}

export function joinHost(code, { onOpen, onClose, onError }) {
  const peer = new Peer(peerOptions());
  peer.on('open', () => {
    const c = peer.connect(PREFIX + code, { reliable: true });
    c.on('open', () => onOpen(c));
    c.on('close', () => onClose?.());
    c.on('error', (e) => onError?.(e));
  });
  peer.on('error', (e) => onError?.(e));
  return peer;
}
