/* ==========================================================================
   Hero simulation: client-side prediction and server reconciliation.

   This is a small, honest model of what a server-authoritative shooter does
   every tick, drawn on a canvas. Nothing here is measured from a real game:
   latency is whatever the visitor sets with the slider.

   The model, in four steps:
   1. The client samples an input every tick, applies it to its own copy of
      the player straight away (prediction) and sends it to the server.
   2. The server receives that input half a round trip later, applies it to
      the authoritative player, and sometimes adds something the client could
      not know about (here a knockback from a gadget).
   3. The server sends back its state plus the sequence number of the last
      input it processed.
   4. The client takes that state as the truth, drops the inputs the server
      has already processed and replays the rest on top of it
      (reconciliation). The jump this causes is smoothed over a few frames
      instead of snapping, which is the visual "correction" you see.
   ========================================================================== */

(() => {
  const root = document.querySelector("[data-netsim]");
  if (!root) return;

  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const slider = root.querySelector("input[type=range]");
  const output = root.querySelector("output");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const css = getComputedStyle(document.documentElement);
  const C = {
    client: css.getPropertyValue("--client").trim(),
    server: css.getPropertyValue("--server").trim(),
    line:   css.getPropertyValue("--line").trim(),
    mute:   css.getPropertyValue("--mute").trim(),
    ink:    css.getPropertyValue("--ink").trim(),
    panel:  css.getPropertyValue("--bg-2").trim(),
  };

  /* ---- Simulation parameters ------------------------------------------ */
  const TICK = 1 / 30;        // both sides simulate at 30 Hz
  const SPEED = 0.55;         // track lengths per second
  const KNOCKBACK = 0.16;     // server-only push, in track lengths
  let latency = Number(slider.value) / 1000; // round trip, in seconds

  /* The player lives on a 1D track from 0 to 1. Movement is the same pure
     function on both machines: that is what makes prediction possible. */
  const move = (x, input) => Math.min(1, Math.max(0, x + input * SPEED * TICK));

  /* ---- Client state ---------------------------------------------------- */
  const client = {
    seq: 0,
    predicted: 0.5,     // where the client believes it is
    pending: [],        // inputs sent but not yet acknowledged by the server
    lastServerX: 0.5,   // the last authoritative position it heard about
    smoothError: 0,     // visual offset left over after a correction
    input: 1,
    nextInputChange: 0,
  };

  /* ---- Server state ---------------------------------------------------- */
  const server = { x: 0.5, lastSeq: 0, inbox: [], nextKnockback: 3 };

  /* Packets in flight, kept only so they can be drawn. Each one knows when
     it left, when it lands, and what to do on arrival. */
  const packets = [];
  const send = (from, now, payload, onArrive) => {
    // Small jitter so the stream does not look like a metronome.
    const oneWay = latency / 2 + Math.random() * 0.012;
    packets.push({ from, sent: now, arrives: now + oneWay, payload, onArrive });
  };

  let simTime = 0;

  function clientTick(now) {
    // Scripted "player": changes direction every so often, and turns
    // around at the ends of the track like someone strafing in a corridor.
    if (now >= client.nextInputChange) {
      client.input = Math.random() < 0.25 ? 0 : (Math.random() < 0.5 ? -1 : 1);
      client.nextInputChange = now + 0.5 + Math.random() * 1.1;
    }
    if (client.predicted >= 0.98) client.input = -1;
    if (client.predicted <= 0.02) client.input = 1;

    const cmd = { seq: ++client.seq, input: client.input };
    client.predicted = move(client.predicted, cmd.input); // 1. predict now
    client.pending.push(cmd);
    send("client", now, cmd, (c) => server.inbox.push(c));
  }

  function serverTick(now) {
    // 2. Apply every input that has arrived, in order.
    server.inbox.sort((a, b) => a.seq - b.seq);
    for (const cmd of server.inbox) {
      if (cmd.seq <= server.lastSeq) continue; // late duplicate, ignore
      server.x = move(server.x, cmd.input);
      server.lastSeq = cmd.seq;
    }
    server.inbox.length = 0;

    // Something only the server knows about: a gadget knockback.
    if (now >= server.nextKnockback) {
      const dir = server.x > 0.5 ? -1 : 1;
      server.x = Math.min(1, Math.max(0, server.x + dir * KNOCKBACK));
      server.nextKnockback = now + 3 + Math.random() * 2.5;
      server.flash = now;
    }

    // 3. Send the authoritative state back with the last processed input.
    const state = { x: server.x, ack: server.lastSeq };
    send("server", now, state, onServerState);
  }

  function onServerState(state) {
    // 4. Reconcile: start from the server's truth, replay what it has not
    //    seen yet, and remember how far the screen position has to travel.
    const before = client.predicted + client.smoothError;
    client.lastServerX = state.x;
    client.pending = client.pending.filter((c) => c.seq > state.ack);
    let x = state.x;
    for (const cmd of client.pending) x = move(x, cmd.input);
    client.predicted = x;
    client.smoothError = before - x;
  }

  /* ---- Fixed-step loop ------------------------------------------------- */
  let acc = 0;
  let last = performance.now();
  function step(dt) {
    acc += dt;
    while (acc >= TICK) {
      simTime += TICK;
      clientTick(simTime);
      serverTick(simTime);
      acc -= TICK;
    }
    // Deliver packets whose arrival time has passed.
    for (let i = packets.length - 1; i >= 0; i--) {
      if (packets[i].arrives <= simTime) {
        const p = packets.splice(i, 1)[0];
        p.onArrive(p.payload);
      }
    }
    // Ease the correction away instead of teleporting the player.
    client.smoothError *= Math.pow(0.0005, dt);
  }

  /* ---- Drawing --------------------------------------------------------- */
  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function panel(x, y, w, h, title, color) {
    ctx.fillStyle = C.panel;
    roundRect(x, y, w, h, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    roundRect(x, y, w, h, 8); ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = `500 13px ${css.getPropertyValue("--font-body")}`;
    ctx.fillText(title, x + 14, y + 22);
  }

  function track(x, y, w) {
    ctx.strokeStyle = C.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
  }

  function dot(x, y, r, fill, stroke) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]); }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const pad = 10;
    const ph = H * 0.3;                       // panel height
    const pw = W - pad * 2;
    const serverY = pad;
    const clientY = H - ph - pad;
    const inner = pw - 60;                    // track width inside a panel
    const tx = pad + 30;

    // The wire between the two machines, with packets travelling on it.
    const wireTop = serverY + ph, wireBottom = clientY;
    const upX = W * 0.42, downX = W * 0.58;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(upX, wireBottom); ctx.lineTo(upX, wireTop);
    ctx.moveTo(downX, wireTop); ctx.lineTo(downX, wireBottom);
    ctx.stroke();
    ctx.fillStyle = C.mute;
    ctx.font = `12px ${css.getPropertyValue("--font-body")}`;
    ctx.textAlign = "right"; ctx.fillText("inputs", upX - 10, (wireTop + wireBottom) / 2);
    ctx.textAlign = "left";  ctx.fillText("state", downX + 10, (wireTop + wireBottom) / 2);

    for (const p of packets) {
      const t = Math.min(1, Math.max(0, (simTime - p.sent) / (p.arrives - p.sent)));
      if (p.from === "client") dot(upX, wireBottom - t * (wireBottom - wireTop), 3, C.client);
      else dot(downX, wireTop + t * (wireBottom - wireTop), 3, C.server);
    }

    // Server panel: the only position that counts.
    panel(pad, serverY, pw, ph, "Server, authoritative", C.server);
    const sTrackY = serverY + ph * 0.62;
    track(tx, sTrackY, inner);
    const flash = server.flash && simTime - server.flash < 0.35;
    dot(tx + server.x * inner, sTrackY, flash ? 12 : 9, C.server);
    if (flash) {
      ctx.fillStyle = C.server; ctx.textAlign = "center";
      ctx.fillText("knockback", tx + server.x * inner, sTrackY - 18);
      ctx.textAlign = "left";
    }

    // Client panel: what the player sees on their own screen.
    panel(pad, clientY, pw, ph, "Client, predicted", C.client);
    const cTrackY = clientY + ph * 0.62;
    track(tx, cTrackY, inner);
    dot(tx + client.lastServerX * inner, cTrackY, 9, null, C.server); // last word from server
    dot(tx + (client.predicted + client.smoothError) * inner, cTrackY, 9, C.client);
  }

  /* ---- Run ------------------------------------------------------------- */
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); // clamp after tab switches
    last = now;
    step(dt);
    draw();
    if (running) requestAnimationFrame(frame);
  }

  let running = false;
  function start() {
    if (running || reduceMotion) return;
    running = true; last = performance.now(); requestAnimationFrame(frame);
  }
  function stop() { running = false; }

  slider.addEventListener("input", () => {
    latency = Number(slider.value) / 1000;
    output.value = `${slider.value} ms`;
  });
  output.value = `${slider.value} ms`;

  resize();
  window.addEventListener("resize", () => { resize(); draw(); });

  if (reduceMotion) {
    // Still show a meaningful frame: simulate a couple of seconds silently.
    for (let i = 0; i < 90; i++) step(TICK);
    draw();
    return;
  }

  // Only run while the hero is on screen.
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(canvas);
})();
