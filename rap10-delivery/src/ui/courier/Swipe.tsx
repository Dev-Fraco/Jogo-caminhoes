import { useRef, useState } from 'react';
import { Icon } from './icons';

/**
 * "Deslize para confirmar": evita toque sem querer no bolso ou na moto.
 * Também aceita teclado (Enter/espaço no botão) para acessibilidade.
 */
export function Swipe({ label, onConfirm, tone = 'brand' }: { label: string; onConfirm: () => void; tone?: 'brand' | 'green' }) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [done, setDone] = useState(false);
  const max = () => (track.current ? track.current.clientWidth - 64 : 240);

  const end = () => {
    if (start.current === null) return;
    start.current = null;
    if (x >= max() * 0.85) {
      setX(max());
      setDone(true);
      setTimeout(() => {
        onConfirm();
        setX(0);
        setDone(false);
      }, 180);
    } else setX(0);
  };

  return (
    <div
      ref={track}
      className={`swipe ${tone} ${done ? 'done' : ''}`}
      onPointerMove={(e) => start.current !== null && setX(Math.min(max(), Math.max(0, e.clientX - start.current)))}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="swipe-fill" style={{ width: x + 64 }} />
      <span className="swipe-label" style={{ opacity: 1 - x / (max() || 1) }}>{label}</span>
      <button
        type="button"
        className="swipe-knob"
        aria-label={label}
        style={{ transform: `translateX(${x}px)`, transition: start.current === null ? 'transform .25s' : 'none' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          start.current = e.clientX - x;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onConfirm();
          }
        }}
      >
        {done ? <Icon.check /> : <Icon.chevron />}
      </button>
    </div>
  );
}
