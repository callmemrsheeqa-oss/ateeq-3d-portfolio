import { useState } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';

const nodes = [
  { label: 'Explore', x: 44, y: 116, title: 'Discover the problem', detail: 'Identify a meaningful question in mathematics, finance or business.' },
  { label: 'Model', x: 137, y: 51, title: 'Mathematical modeling', detail: 'Translate the question into variables, constraints and mathematical relationships.' },
  { label: 'Learn', x: 230, y: 99, title: 'Machine learning', detail: 'Use data, statistical reasoning and predictive models to investigate the problem.' },
  { label: 'Build', x: 323, y: 47, title: 'Digital artifacts', detail: 'Turn the model into an interactive application, dashboard or AI assistant.' },
  { label: 'Validate', x: 416, y: 79, title: 'Evidence and evaluation', detail: 'Check results, document limitations and refine the solution.' },
];
const path = 'M44 116 C80 116 96 51 137 51 S190 99 230 99 S282 47 323 47 S375 79 416 79';

export function HeroIntelligenceGraph() {
  const [active, setActive] = useState(0);
  const { reducedMotion } = useDeviceCapabilities();
  return (
    <div className="glass-panel relative mt-7 overflow-hidden rounded-2xl p-4 sm:p-5">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(var(--border-accent) 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
      <div className="relative flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] tracking-widest text-[var(--accent-ink)]">FROM THEORY TO IMPACT</span>
        <span className="flex items-center gap-2 font-mono text-[10px] text-[var(--text-secondary)]"><span className="h-2 w-2 rounded-full bg-[var(--accent-ink)] motion-safe:animate-pulse" />INTERACTIVE</span>
      </div>
      <svg viewBox="0 0 460 164" className="relative mt-2 w-full" role="img" aria-label="Five connected stages: Explore, Model, Learn, Build and Validate">
        <defs><linearGradient id="hero-intelligence-gradient"><stop stopColor="var(--accent-ink)" /><stop offset="1" stopColor="var(--accent-secondary-ink)" /></linearGradient></defs>
        <path d={path} fill="none" stroke="var(--border-accent)" strokeWidth="2" strokeDasharray="5 7" />
        <motion.path d={path} fill="none" stroke="url(#hero-intelligence-gradient)" strokeWidth="2.5" initial={reducedMotion ? false : {pathLength:0,opacity:0}} animate={{pathLength:1,opacity:1}} transition={{duration:reducedMotion?0:2.2,ease:'easeInOut'}} />
        {!reducedMotion && <circle r="4" fill="var(--accent-secondary-ink)"><animateMotion dur="5s" repeatCount="indefinite" path={path} /></circle>}
        {nodes.map((n,i)=><motion.g key={n.label} initial={reducedMotion?false:{opacity:0}} animate={{opacity:1}} transition={{delay:reducedMotion?0:i*.23,duration:.4}}>
          {active===i && <circle cx={n.x} cy={n.y} r="22" fill="none" stroke="var(--accent-secondary-ink)" strokeWidth="1.5" opacity=".7" />}
          <circle cx={n.x} cy={n.y} r="16" fill="var(--bg-surface)" stroke={active===i?'var(--accent-secondary-ink)':'var(--accent-ink)'} strokeWidth="2" />
          <text x={n.x} y={n.y+4} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--text-primary)">{i+1}</text>
          <text x={n.x} y={n.y+(i%2===1?-26:32)} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--text-secondary)">{n.label}</text>
        </motion.g>)}
      </svg>
      <div className="relative grid grid-cols-5 gap-1" aria-label="Explore workflow stages">
        {nodes.map((n,i)=><button key={n.label} type="button" aria-pressed={active===i} onClick={()=>setActive(i)} className={'rounded-md border px-1 py-2 text-[10px] font-medium sm:text-xs '+(active===i?'border-[var(--accent-ink)] bg-[var(--bg-surface-hover)] text-[var(--accent-ink)]':'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]')}>{n.label}</button>)}
      </div>
      <div className="relative mt-3 min-h-[78px] border-t border-[var(--border-subtle)] pt-3" aria-live="polite">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{nodes[active].title}</p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{nodes[active].detail}</p>
        <Link to="/projects" className="mt-2 inline-block text-xs font-medium text-[var(--accent-ink)] hover:underline">Explore my work →</Link>
      </div>
    </div>
  );
}
