import { motion } from 'framer-motion';
import type { AppState } from '../hooks/useMenuGenerator';

interface EmptyStateProps {
  state: AppState;
}

export function EmptyState({ state }: EmptyStateProps) {
  return (
    <div style={styles.container}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        style={styles.content}
      >
        <div style={styles.iconWrap}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--gray-6)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <line x1="3" y1="9" x2="21" y2="9"/>
            <line x1="9" y1="21" x2="9" y2="9"/>
          </svg>
        </div>

        <h2 style={styles.title}>
          {state === 'idle' ? 'NH Menu Generator' :
           state === 'loaded' ? 'Database Loaded' :
           state === 'generating' ? 'Generating Menu...' :
           state === 'error' ? 'Something Went Wrong' :
           'Menu Generated'}
        </h2>

        <p style={styles.description}>
          {state === 'idle' && 'Upload your NH Menu Database (.xlsx) to get started. The generator will create a 28-day rotating menu for nursing home meal services.'}
          {state === 'loaded' && 'Database is loaded and validated. Configure the seed and click Generate to create a new 28-day menu.'}
          {state === 'generating' && 'Processing 28 days across all meal slots and streams...'}
          {state === 'error' && 'Check the errors in the sidebar and fix the database file before retrying.'}
        </p>

        {state === 'idle' && (
          <div style={styles.features}>
            <div style={styles.feature}>
              <span style={styles.featureIcon}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--blue-7)" strokeWidth="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                </svg>
              </span>
              <span>Compatibility rules & repeat-gap enforcement</span>
            </div>
            <div style={styles.feature}>
              <span style={styles.featureIcon}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--blue-7)" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                </svg>
              </span>
              <span>Export to Excel (CC/SS, AC, Combined) & PDF</span>
            </div>
            <div style={styles.feature}>
              <span style={styles.featureIcon}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--blue-7)" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>
                </svg>
              </span>
              <span>Reproducible results via seed control</span>
            </div>
          </div>
        )}

        {state === 'generating' && (
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
            style={styles.loadingSpinner}
          />
        )}
      </motion.div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '40px',
    background: 'var(--bg-primary)',
  },
  content: {
    maxWidth: '440px',
    textAlign: 'center' as const,
  },
  iconWrap: {
    marginBottom: '20px',
  },
  title: {
    fontSize: '20px',
    fontWeight: 600,
    color: 'var(--font-primary)',
    marginBottom: '8px',
  },
  description: {
    fontSize: '14px',
    color: 'var(--font-secondary)',
    lineHeight: '1.6',
    marginBottom: '24px',
  },
  features: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    textAlign: 'left' as const,
  },
  feature: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    fontSize: '13px',
    color: 'var(--font-primary)',
    padding: '8px 12px',
    background: 'var(--bg-secondary)',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border-light)',
  },
  featureIcon: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
  },
  loadingSpinner: {
    width: '32px',
    height: '32px',
    border: '3px solid var(--gray-4)',
    borderTopColor: 'var(--blue-7)',
    borderRadius: '50%',
    margin: '0 auto',
  },
};
