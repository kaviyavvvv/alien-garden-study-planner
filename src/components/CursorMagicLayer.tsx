import { useEffect, useRef } from 'react';

interface MagicParticle {
  kind: 'leaf' | 'sparkle';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  color: string;
  glow: string;
}

const LEAF_PALETTE = [
  { color: '#4ADE80', glow: 'rgba(74, 222, 128, 0.55)' },
  { color: '#22C55E', glow: 'rgba(34, 197, 94, 0.5)' },
  { color: '#A3E635', glow: 'rgba(163, 230, 53, 0.55)' },
  { color: '#FACC15', glow: 'rgba(250, 204, 21, 0.55)' },
];

const SPARKLE_COLORS = ['#FEF08A', '#FACC15', '#4ADE80', '#FFFFFF', '#FB923C'];

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  color: string,
  glow: string,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;

  // Soft teardrop botanical leaf
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.15);
  ctx.bezierCurveTo(size * 0.95, -size * 0.35, size * 0.85, size * 0.85, 0, size * 1.15);
  ctx.bezierCurveTo(-size * 0.85, size * 0.85, -size * 0.95, -size * 0.35, 0, -size * 1.15);
  ctx.fill();

  // Delicate center vein
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.72);
  ctx.lineTo(0, size * 0.75);
  ctx.stroke();

  ctx.restore();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  color: string,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;

  ctx.beginPath();
  const inner = size * 0.28;
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size : inner;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Lightweight, non-blocking cursor & touch magic layer:
 * - Computers (mouse): soft sunlit spotlight + glowing floating leaf trail.
 * - Phones/tablets (touch): joyful touch sparkles on tap & drag.
 * - Always pointer-events: none; respects Effects Off toggle & prefers-reduced-motion.
 */
export function CursorMagicLayer({ enabled }: { enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (!enabled || typeof window === 'undefined') {
      root.classList.remove('ag-cursor-active');
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.remove('ag-cursor-active');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: MagicParticle[] = [];
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let curX = targetX;
    let curY = targetY;
    let lastSpawn = 0;
    let rafId = 0;
    let active = false;

    const spawnTouchBurst = (x: number, y: number, count: number) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 44) break;
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
        const speed = 1.0 + Math.random() * 2.1;
        particles.push({
          kind: 'sparkle',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.5,
          size: 4 + Math.random() * 4.5,
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 0.1,
          life: 0,
          maxLife: 34 + Math.random() * 18,
          color: SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)],
          glow: '#FEF08A',
        });
      }
    };

    const handleMove = (e: PointerEvent) => {
      const now = performance.now();
      if (e.pointerType === 'mouse') {
        active = true;
        targetX = e.clientX;
        targetY = e.clientY;
        root.classList.add('ag-cursor-active');

        if (now - lastSpawn > 48 && particles.length < 28) {
          lastSpawn = now;
          const swatch = LEAF_PALETTE[Math.floor(Math.random() * LEAF_PALETTE.length)];
          particles.push({
            kind: 'leaf',
            x: e.clientX + (Math.random() - 0.5) * 14,
            y: e.clientY + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 0.9,
            vy: -0.4 - Math.random() * 0.7,
            size: 4.5 + Math.random() * 3.8,
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 0.08,
            life: 0,
            maxLife: 54 + Math.random() * 30,
            color: swatch.color,
            glow: swatch.glow,
          });
        }
      } else if (e.pointerType === 'touch' && now - lastSpawn > 65) {
        lastSpawn = now;
        spawnTouchBurst(e.clientX, e.clientY, 2);
      }
    };

    const handleDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        spawnTouchBurst(e.clientX, e.clientY, 7);
      }
    };

    const handleLeave = () => {
      active = false;
      root.classList.remove('ag-cursor-active');
    };

    const loop = () => {
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;
      if (active) {
        root.style.setProperty('--cursor-x', `${curX.toFixed(1)}px`);
        root.style.setProperty('--cursor-y', `${curY.toFixed(1)}px`);
      }

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.angle += p.spin;
        if (p.kind === 'leaf') {
          p.vx += Math.sin(p.life * 0.12) * 0.025;
        } else {
          p.vy += 0.04;
        }

        const t = 1 - p.life / p.maxLife;
        if (p.kind === 'leaf') {
          drawLeaf(ctx, p.x, p.y, p.size * (0.65 + t * 0.45), p.angle, p.color, p.glow, t * 0.78);
        } else {
          drawSparkle(ctx, p.x, p.y, p.size * (0.4 + t * 0.75), p.angle, p.color, t * 0.92);
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerdown', handleDown, { passive: true });
    document.addEventListener('pointerleave', handleLeave);
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerdown', handleDown);
      document.removeEventListener('pointerleave', handleLeave);
      root.classList.remove('ag-cursor-active');
    };
  }, [enabled]);

  return (
    <>
      <div className="ag-cursor-spotlight" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40"
      />
    </>
  );
}
