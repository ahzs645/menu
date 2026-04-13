import { motion } from 'framer-motion';
import type { GeneratorLogs } from '../engine/types';

interface LogsPanelProps {
  logs: GeneratorLogs;
  onClose: () => void;
}

export function LogsPanel({ logs, onClose }: LogsPanelProps) {
  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 30, stiffness: 300 }}
      style={styles.panel}
    >
      <div style={styles.header}>
        <h3 style={styles.title}>Generator Logs</h3>
        <button onClick={onClose} style={styles.closeBtn}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <div style={styles.content}>
        {logs.violations.length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionLabel}>
              <span style={styles.dotDanger} />
              Violations ({logs.violations.length})
            </div>
            {logs.violations.map((msg, i) => (
              <div key={i} style={styles.logItem}>
                <span style={styles.logDanger}>!</span>
                <span>{msg}</span>
              </div>
            ))}
          </div>
        )}

        {logs.info.length > 0 && (
          <div style={styles.section}>
            <div style={styles.sectionLabel}>
              <span style={styles.dotInfo} />
              Info ({logs.info.length})
            </div>
            {logs.info.map((msg, i) => (
              <div key={i} style={styles.logItem}>
                <span style={styles.logInfo}>i</span>
                <span>{msg}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '420px',
    maxWidth: '100%',
    background: 'var(--bg-primary)',
    borderLeft: '1px solid var(--border-medium)',
    boxShadow: 'var(--shadow-strong)',
    display: 'flex',
    flexDirection: 'column',
    zIndex: 100,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 16px',
    borderBottom: '1px solid var(--border-light)',
    flexShrink: 0,
  },
  title: {
    fontSize: '14px',
    fontWeight: 600,
    margin: 0,
    color: 'var(--font-primary)',
  },
  closeBtn: {
    width: '28px',
    height: '28px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--font-secondary)',
    transition: 'background 150ms',
  },
  content: {
    flex: 1,
    overflow: 'auto',
    padding: '12px 16px',
  },
  section: {
    marginBottom: '20px',
  },
  sectionLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--font-secondary)',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginBottom: '8px',
  },
  dotDanger: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'var(--red-9)',
  },
  dotInfo: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'var(--blue-7)',
  },
  logItem: {
    display: 'flex',
    gap: '8px',
    padding: '6px 8px',
    fontSize: '12px',
    lineHeight: '1.5',
    color: 'var(--font-primary)',
    borderBottom: '1px solid var(--border-light)',
  },
  logDanger: {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    background: 'var(--bg-danger)',
    color: 'var(--font-danger)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '10px',
    fontWeight: 700,
    flexShrink: 0,
  },
  logInfo: {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    background: 'var(--bg-accent-primary)',
    color: 'var(--blue-7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '10px',
    fontWeight: 700,
    flexShrink: 0,
  },
};
