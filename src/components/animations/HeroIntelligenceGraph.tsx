import { useId, useState } from 'react';

const modes = [
  {name:'Harmonic', formula:'x = sin(3t + φ), y = sin(2t)', description:'Explore the geometry of coupled oscillations.'},
  {name:'Orbit', formula:'r = 1 + 0.35 cos(kt + φ)', description:'Explore radial symmetry and periodic functions.'},
  {name:'Spiral', formula:'r = at, θ = kt + φ', description:'Explore how growth and rotation shape a curve.'},
];

export function HeroIntelligenceGraph() {
  const id = useId().replace(/:/g, '');
  const [mode, setMode] = useState(0);
  const [frequency, setFrequency] = useState(5);
  const [phase, setPhase] = useState(0);
  const [paused, setPaused] = useState(false);
  const points = Array.from({length: 361}, (_, i) => {
    const t = i / 360 * Math.PI * 2;
    const p = phase * Math.PI / 180;
    let x: number, y: number;
    if (mode === 0) {
      x = 99 * Math.sin(frequency * t + p);
      y = 99 * Math.sin(2 * t);
    } else if (mode === 1) {
      const r = 78 * (1 + .35 * Math.cos(frequency * t + p));
      x = r * Math.cos(t); y = r * Math.sin(t);
    } else {
      const r = 108 * i / 360;
      x = r * Math.cos(frequency * t + p); y = r * Math.sin(frequency * t + p);
    }
    return [160 + x, 125 + y];
  });
  const path = points.map(([x,y],i) => (i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
  return (
    <section className="glass-panel mt-7 overflow-hidden rounded-2xl p-4 sm:p-5" aria-label="Interactive mathematical laboratory">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="font-mono text-[10px] tracking-widest text-[var(--accent-ink)]">SIGNATURE EXPERIENCE / 01</p><h2 className="mt-1 text-xl font-semibold">The Mathematics Lab</h2></div>
        <button type="button" onClick={()=>setPaused(v=>!v)} className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs">{paused?'Play motion':'Pause motion'}</button>
      </div>
      <div className="relative mt-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-base)]">
        <svg viewBox="0 0 320 250" className="block max-h-[290px] w-full" role="img" aria-label={modes[mode].description}>
          <defs>
            <pattern id={id+'grid'} width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="var(--text-secondary)" opacity=".3"/></pattern>
            <linearGradient id={id+'gradient'} x1="0%" y1="0%" x2="100%" y2="100%"><stop stopColor="var(--accent-ink)"/><stop offset="1" stopColor="var(--accent-secondary-ink)"/></linearGradient>
          </defs>
          <rect width="320" height="250" fill={'url(#'+id+'grid)'}/>
          {[40,80,112].map(r=><circle key={r} cx="160" cy="125" r={r} fill="none" stroke="var(--border-subtle)" strokeDasharray="3 5"/>)}
          <path d="M20 125H300 M160 8V242" stroke="var(--text-secondary)" opacity=".3"/>
          <text x="300" y="118" fontSize="9" fill="var(--text-secondary)">x</text><text x="166" y="12" fontSize="9" fill="var(--text-secondary)">y</text>
          <path d={path} fill="none" stroke={'url(#'+id+'gradient)'} strokeWidth="8" opacity=".12" strokeLinejoin="round"/>
          <path d={path} fill="none" stroke={'url(#'+id+'gradient)'} strokeWidth="1.6" strokeLinejoin="round"/>
          <path d={path} pathLength={100} fill="none" stroke="var(--accent-secondary-ink)" strokeWidth="3.5" strokeDasharray="2 98" strokeLinecap="round" className={paused?'math-lab-flow paused':'math-lab-flow'}/>
          <circle cx="160" cy="125" r="3" fill="var(--accent-ink)"/>
        </svg>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {modes.map((m,i)=><button key={m.name} type="button" aria-pressed={mode===i} onClick={()=>setMode(i)} className={'rounded-lg border px-2 py-2 text-xs '+(mode===i?'border-[var(--accent-ink)] text-[var(--accent-ink)] bg-[var(--bg-surface-hover)]':'border-[var(--border-subtle)] text-[var(--text-secondary)]')}>{m.name}</button>)}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-4">
        <label className="text-xs text-[var(--text-secondary)]">Frequency / k <strong className="float-right text-[var(--accent-ink)]">{frequency}</strong><input type="range" min="1" max="9" value={frequency} onChange={e=>setFrequency(Number(e.target.value))} className="mt-2 block w-full accent-[var(--accent-ink)]"/></label>
        <label className="text-xs text-[var(--text-secondary)]">Phase / φ <strong className="float-right text-[var(--accent-ink)]">{phase}°</strong><input type="range" min="0" max="360" value={phase} onChange={e=>setPhase(Number(e.target.value))} className="mt-2 block w-full accent-[var(--accent-ink)]"/></label>
      </div>
      <p className="mt-3 font-mono text-xs text-[var(--accent-ink)]">{mode===0?'x = sin(kt + φ), y = sin(2t)':modes[mode].formula}</p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">{modes[mode].description} Change the parameters to shape the equation in real time.</p>
    </section>
  );
}
