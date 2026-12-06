import { DurableObject } from 'cloudflare:workers';
import {
  CyberFighterSim,
  getFighterSpec,
  isStageId,
  type FightEvent,
  type FighterId,
  type StageId,
} from '../shared/fighter-sim';

type PlayerConn = {
  slot: 0 | 1;
  ws: WebSocket;
  nick: string;
  fighterId: FighterId;
  inputMask: number;
  wantsRematch: boolean;
};

function cleanNick(raw: string | null): string {
  const s = (raw || '').trim().replace(/\s+/g, ' ');
  if (s.length >= 2 && s.length <= 14 && /^[A-Za-z0-9_.\- ]+$/.test(s)) return s;
  return 'PLAYER';
}

export class FightRoomDO extends DurableObject {
  private players: [PlayerConn | null, PlayerConn | null] = [null, null];
  private roomCode = '';
  private stage: StageId = 'rooftop';
  private sim: CyberFighterSim | null = null;
  private loopId: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
  }

  private send(ws: WebSocket, data: unknown) {
    try {
      if (ws.readyState === 1) ws.send(JSON.stringify(data));
    } catch {
      /* ignore closed socket */
    }
  }

  private broadcast(data: unknown) {
    const payload = JSON.stringify(data);
    for (const p of this.players) {
      if (!p) continue;
      try {
        if (p.ws.readyState === 1) p.ws.send(payload);
      } catch {
        /* ignore */
      }
    }
  }

  private lobbyPayload() {
    return {
      type: 'lobby',
      room: this.roomCode,
      stage: this.stage,
      players: this.players.map((p) =>
        p ? { slot: p.slot, nick: p.nick, fighterId: p.fighterId, rematch: p.wantsRematch } : null,
      ),
    };
  }

  private stopLoop() {
    if (this.loopId !== null) {
      clearInterval(this.loopId);
      this.loopId = null;
    }
  }

  private startMatch() {
    const p0 = this.players[0];
    const p1 = this.players[1];
    if (!p0 || !p1) return;

    this.stopLoop();
    p0.inputMask = 0;
    p1.inputMask = 0;
    p0.wantsRematch = false;
    p1.wantsRematch = false;

    this.sim = new CyberFighterSim(
      { nick: p0.nick, fighterId: p0.fighterId },
      { nick: p1.nick, fighterId: p1.fighterId },
      this.stage,
    );

    this.broadcast({
      type: 'match_start',
      room: this.roomCode,
      stage: this.stage,
      snap: this.sim.getSnapshot(),
    });

    // Authoritative 60 Hz sim broadcast at 30 Hz (2 steps per 33ms tick = crisp & bandwidth-light)
    this.loopId = setInterval(() => {
      if (!this.sim || !this.players[0] || !this.players[1]) {
        this.stopLoop();
        return;
      }
      const evs: FightEvent[] = [];
      const m0 = this.players[0].inputMask;
      const m1 = this.players[1].inputMask;
      evs.push(...this.sim.step(m0, m1));
      if (this.sim.phase !== 'match_over') {
        evs.push(...this.sim.step(m0, m1));
      }
      this.broadcast({
        type: 'state',
        snap: this.sim.getSnapshot(),
        events: evs,
      });
      if (this.sim.phase === 'match_over') {
        this.stopLoop();
      }
    }, 33);
  }

  private removePlayer(slot: 0 | 1) {
    if (!this.players[slot]) return;
    this.players[slot] = null;
    this.stopLoop();
    this.sim = null;
    this.broadcast({ type: 'opponent_left', slot });
    this.broadcast(this.lobbyPayload());
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const room = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (room.length < 4) {
      return new Response('Invalid room code', { status: 400 });
    }

    const slot: 0 | 1 | -1 = this.players[0] === null ? 0 : this.players[1] === null ? 1 : -1;
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    if (slot === -1) {
      this.send(server, { type: 'error', code: 'room_full' });
      try {
        server.close(4001, 'Room full');
      } catch {
        /* ignore */
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!this.roomCode) this.roomCode = room;
    const nick = cleanNick(url.searchParams.get('nick'));
    const fighterId = getFighterSpec(url.searchParams.get('fighter')).id;
    const reqStage = url.searchParams.get('stage');
    if (slot === 0 && isStageId(reqStage)) this.stage = reqStage;

    const conn: PlayerConn = {
      slot,
      ws: server,
      nick,
      fighterId,
      inputMask: 0,
      wantsRematch: false,
    };
    this.players[slot] = conn;

    this.send(server, {
      type: 'welcome',
      slot,
      room: this.roomCode,
      stage: this.stage,
    });
    this.broadcast(this.lobbyPayload());

    server.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || ev.data.length > 512) return;
      let msg: { type?: string; m?: number; fighter?: string; stage?: string; t?: number };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === 'in' && typeof msg.m === 'number') {
        conn.inputMask = (msg.m | 0) & 127;
      } else if (msg.type === 'ping' && typeof msg.t === 'number') {
        this.send(server, { type: 'pong', t: msg.t });
      } else if (msg.type === 'config' && (!this.sim || this.sim.phase === 'match_over')) {
        if (msg.fighter) conn.fighterId = getFighterSpec(msg.fighter).id;
        if (slot === 0 && isStageId(msg.stage)) this.stage = msg.stage;
        this.broadcast(this.lobbyPayload());
      } else if (msg.type === 'rematch' && this.sim?.phase === 'match_over') {
        conn.wantsRematch = true;
        this.broadcast(this.lobbyPayload());
        if (this.players[0]?.wantsRematch && this.players[1]?.wantsRematch) {
          this.startMatch();
        }
      }
    });

    server.addEventListener('close', () => this.removePlayer(slot));
    server.addEventListener('error', () => this.removePlayer(slot));

    // Auto-start match as soon as both P1 and P2 are inside the room!
    if (this.players[0] && this.players[1]) {
      this.startMatch();
    }

    return new Response(null, { status: 101, webSocket: client });
  }
}
