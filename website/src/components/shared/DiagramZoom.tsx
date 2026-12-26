import {useId, useState, type ReactNode} from 'react';
import styles from './DiagramZoom.module.css';

export default function DiagramZoom({children}: {children: ReactNode}) {
  const [expanded, setExpanded] = useState(false);
  const region = useId();

  return (
    <div className={styles.diagram}>
      <div className={styles.controls}>
        <button type="button" aria-controls={region} aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Fit to page' : 'Enlarge diagram'}
        </button>
        {expanded && <span>Scroll horizontally to explore</span>}
      </div>
      <div id={region} className={expanded ? styles.expanded : undefined}
        role={expanded ? 'region' : undefined} aria-label={expanded ? 'Enlarged diagram' : undefined}
        tabIndex={expanded ? 0 : undefined}>
        {children}
      </div>
    </div>
  );
}
