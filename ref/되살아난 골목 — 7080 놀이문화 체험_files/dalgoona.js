/* ── games/dalgoona.js ─────────────────────────────
   달고나 (Honeycomb Toffee)
   - Matter.js 기반
   - 격자 형태의 블록들이 Constraints로 연결됨
   - 겉부분(연한색)을 클릭해 깨뜨려 모양만 남기는 게임
   ─────────────────────────────────────────────────── */

window.DalgoonaGame = {
  config: {
    title: "달고나",
    instruction: "모양 바깥쪽의 설탕(연한 색)을 콕콕 찔러 부수세요! 안쪽 모양(진한 색)을 찌르면 깨져서 실패합니다. 겉부분을 모두 떨어뜨리면 성공!"
  },
  engine: null,
  render: null,
  runner: null,
  state: 'playing', // 'playing', 'won', 'lost'
  bodies: [],
  constraints: [],
  mouseConstraint: null,
  particles: [],

  init(canvas) {
    this.state = 'playing';
    this.bodies = [];
    this.constraints = [];
    this.particles = [];

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width;
    canvas.height = height;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 0.6; // 떨어지는 중력

    this.render = Matter.Render.create({
      canvas: canvas,
      engine: this.engine,
      options: {
        width, height,
        wireframes: false,
        background: 'transparent',
        pixelRatio: window.devicePixelRatio || 1
      }
    });

    this._buildDalgoona(width / 2, height / 2 - 20);

    // Mouse control for clicking
    const mouse = Matter.Mouse.create(this.render.canvas);
    this.mouseConstraint = Matter.MouseConstraint.create(this.engine, {
      mouse: mouse,
      constraint: { render: { visible: false } }
    });
    Matter.World.add(this.engine.world, this.mouseConstraint);
    this.render.mouse = mouse;

    // Hook into click event manually
    Matter.Events.on(this.mouseConstraint, 'mousedown', this._handleMouseDown.bind(this));
    
    // Hook into update loop for win condition & particles
    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._drawParticles.bind(this));

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
    
    document.getElementById('score-display').textContent = '상태: 모양을 파내세요!';
  },

  _isHeart(px, py) {
    // Heart equation: (x^2 + y^2 - 1)^3 - x^2 * y^3 <= 0
    let x = px / 60;
    let y = -py / 60; // invert Y
    let eq = Math.pow(x*x + y*y - 1, 3) - x*x * Math.pow(y, 3);
    return eq <= 0;
  },

  _buildDalgoona(cx, cy) {
    const W = 10; // cell size
    const R = 140; // dalgoona radius
    
    // Create grid
    const grid = {};
    for (let y = -R; y <= R; y += W) {
      for (let x = -R; x <= R; x += W) {
        if (x*x + y*y <= R*R) {
          const isShape = this._isHeart(x, y + 10); // offset heart slightly
          
          const body = Matter.Bodies.rectangle(cx + x, cy + y, W, W, {
            isStatic: isShape, // 안쪽 모양은 고정, 바깥은 동적
            friction: 0.8,
            restitution: 0.1,
            label: isShape ? 'shape' : 'crust',
            render: {
              fillStyle: isShape ? '#8a4e25' : '#dcae78',
              strokeStyle: isShape ? '#703e1d' : '#c89b65',
              lineWidth: 1
            }
          });
          grid[`${x},${y}`] = body;
          this.bodies.push(body);
        }
      }
    }
    
    // Add constraints between neighbors
    for (let key in grid) {
      const [xStr, yStr] = key.split(',');
      const x = parseInt(xStr), y = parseInt(yStr);
      const body = grid[key];
      
      const neighbors = [
        grid[`${x+W},${y}`],
        grid[`${x},${y+W}`]
      ];
      
      neighbors.forEach(nb => {
        if (nb) {
          const constraint = Matter.Constraint.create({
            bodyA: body,
            bodyB: nb,
            length: W,
            stiffness: 1, // 매우 단단하게
            render: { visible: false }
          });
          this.constraints.push(constraint);
        }
      });
    }

    Matter.World.add(this.engine.world, this.bodies);
    Matter.World.add(this.engine.world, this.constraints);
  },

  _handleMouseDown(event) {
    if (this.state !== 'playing') return;
    
    const mousePos = event.mouse.position;
    const bodiesUnderMouse = Matter.Query.point(this.bodies, mousePos);
    
    if (bodiesUnderMouse.length > 0) {
      // Find the topmost body
      const body = bodiesUnderMouse[0];
      
      if (body.label === 'shape') {
        this._failGame(mousePos.x, mousePos.y);
      } else if (body.label === 'crust') {
        this._breakCrust(body);
      }
    }
  },

  _breakCrust(body) {
    this._playTink();
    this._spawnParticles(body.position.x, body.position.y, '#dcae78', 5);
    
    // Remove constraints connected to this body
    const toRemoveC = this.constraints.filter(c => c.bodyA === body || c.bodyB === body);
    Matter.World.remove(this.engine.world, toRemoveC);
    this.constraints = this.constraints.filter(c => !toRemoveC.includes(c));
    
    // Remove the body itself
    Matter.World.remove(this.engine.world, body);
    this.bodies = this.bodies.filter(b => b !== body);
  },

  _failGame(x, y) {
    this.state = 'lost';
    this._playFail();
    document.getElementById('score-display').textContent = '상태: 실패... 모양이 깨졌습니다!';
    document.getElementById('score-display').style.color = '#e53935';
    
    // Break the entire shape to show failure
    this._spawnParticles(x, y, '#8a4e25', 20);
    
    // Make all shape bodies dynamic so they fall
    this.bodies.forEach(b => {
      if (b.label === 'shape') {
        Matter.Body.setStatic(b, false);
      }
    });
    
    // Remove some constraints randomly to make it crumble
    const randomConstraints = this.constraints.filter(() => Math.random() < 0.3);
    Matter.World.remove(this.engine.world, randomConstraints);
  },

  _winGame() {
    this.state = 'won';
    this._playWin();
    document.getElementById('score-display').textContent = '상태: 성공! 예쁘게 파냈습니다!';
    document.getElementById('score-display').style.color = '#4caf50';
    
    // Make shape bounce slightly
    this.bodies.forEach(b => {
      if (b.label === 'shape') {
        Matter.Body.setStatic(b, false);
        Matter.Body.setVelocity(b, { x: (Math.random()-0.5)*2, y: -5 });
      }
    });
  },

  _update() {
    if (this.state !== 'playing') return;
    
    const height = this.render.canvas.height;
    let crustCount = 0;
    
    // Check remaining crust blocks that are still on screen
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.position.y > height + 50) {
        // Remove fallen blocks
        Matter.World.remove(this.engine.world, b);
        this.bodies.splice(i, 1);
      } else if (b.label === 'crust') {
        crustCount++;
      }
    }
    
    // If no crust blocks remain, win!
    if (crustCount === 0) {
      this._winGame();
    }
  },

  _spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x, y: y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8 - 2,
        life: 1.0,
        color: color
      });
    }
  },

  _drawParticles() {
    const ctx = this.render.context;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.2; // gravity
      p.life -= 0.03;
      
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 4, 4);
    }
    ctx.globalAlpha = 1.0;
    
    // Draw Needle (Cursor)
    if (this.mouseConstraint.mouse.position.x !== 0) {
      const mx = this.mouseConstraint.mouse.position.x;
      const my = this.mouseConstraint.mouse.position.y;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + 15, my - 30);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e0e0e0';
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(mx + 17, my - 34, 4, 0, Math.PI*2);
      ctx.fillStyle = '#f44336';
      ctx.fill();
    }
  },

  _playTink() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200 + Math.random()*400, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(3000, window.audioCtx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.3, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.05);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.06);
  },

  _playFail() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(100, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, window.audioCtx.currentTime + 0.3);
    gain.gain.setValueAtTime(0.5, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.3);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.3);
  },

  _playWin() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(400, window.audioCtx.currentTime);
    osc.frequency.setValueAtTime(600, window.audioCtx.currentTime + 0.1);
    osc.frequency.setValueAtTime(800, window.audioCtx.currentTime + 0.2);
    gain.gain.setValueAtTime(0.2, window.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0, window.audioCtx.currentTime + 0.4);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.4);
  },

  reset() {
    this.cleanup();
    document.getElementById('score-display').style.color = '#fff';
    // init() needs a canvas that has _wrapEl if we want it to size properly,
    // or we can just pass the canvas. It will reuse the existing one.
    const canvas = document.getElementById('game-canvas');
    if (!canvas._wrapEl) canvas._wrapEl = document.querySelector('.modal-canvas-wrap');
    this.init(canvas);
  },

  cleanup() {
    if (this.engine) {
      Matter.Events.off(this.engine);
      Matter.Events.off(this.render);
      if (this.mouseConstraint) Matter.Events.off(this.mouseConstraint);
      Matter.Render.stop(this.render);
      Matter.Runner.stop(this.runner);
      Matter.World.clear(this.engine.world);
      Matter.Engine.clear(this.engine);
      
      // DO NOT remove the canvas from the DOM, just clear it
      if (this.render.canvas) {
        const ctx = this.render.canvas.getContext('2d');
        ctx.clearRect(0, 0, this.render.canvas.width, this.render.canvas.height);
      }
      
      this.engine = null;
      this.render = null;
      this.runner = null;
      this.mouseConstraint = null;
    }
  }
};
