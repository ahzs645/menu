import { useState, useRef, type DragEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { AppState } from '../hooks/useMenuGenerator';
import type { ViewMode } from '../engine/types';

interface SidebarProps {
  state: AppState;
  seed: number;
  viewMode: ViewMode;
  loadSummary: string[];
  loadErrors: string[];
  violationCount: number;
  infoCount: number;
  hasGrid: boolean;
  onFileUpload: (file: File) => void;
  onGenerate: () => void;
  onSeedChange: (seed: number) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onExportExcel: (mode?: ViewMode) => void;
  onExportPdf: (mode?: ViewMode) => void;
  onShowLogs: () => void;
}

export function Sidebar({
  state, seed, viewMode, loadSummary, loadErrors, violationCount, infoCount,
  hasGrid,
  onFileUpload, onGenerate, onSeedChange, onViewModeChange,
  onExportExcel, onExportPdf, onShowLogs,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      onFileUpload(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFileUpload(file);
  };

  return (
    <aside style={styles.sidebar}>
      {/* Logo */}
      <div style={styles.logo}>
        <div style={styles.logoIcon}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 2h18a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/>
            <path d="M9 2v20"/><path d="M2 9h7"/><path d="M2 15h7"/>
          </svg>
        </div>
        <span style={styles.logoText}>NH Menu Generator</span>
      </div>

      <div style={styles.divider} />

      {/* Upload Section */}
      <div style={styles.section}>
        <div style={styles.sectionLabel}>Database</div>
        <div
          style={{ ...styles.dropzone, ...(isDragOver ? styles.dropzoneActive : {}) }}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--gray-8)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          <span style={styles.dropzoneText}>
            {state === 'idle' ? 'Drop .xlsx or click to upload' : 'Replace database'}
          </span>
        </div>
      </div>

      {/* Load Summary */}
      <AnimatePresence>
        {loadSummary.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={styles.section}
          >
            {loadSummary.map((msg, i) => (
              <div key={i} style={styles.summaryItem}>
                <span style={styles.checkmark}>&#10003;</span> {msg}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Errors */}
      <AnimatePresence>
        {loadErrors.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={styles.section}
          >
            <div style={styles.errorBox}>
              {loadErrors.map((err, i) => (
                <div key={i} style={styles.errorItem}>{err}</div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Generate Controls */}
      <AnimatePresence>
        {(state === 'loaded' || state === 'generated' || state === 'generating') && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            style={styles.section}
          >
            <div style={styles.sectionLabel}>Generator</div>

            <div style={styles.fieldGroup}>
              <label style={styles.fieldLabel}>Seed</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => onSeedChange(Number(e.target.value))}
                style={styles.input}
              />
            </div>

            <button
              onClick={onGenerate}
              disabled={state === 'generating'}
              style={{
                ...styles.button,
                ...styles.buttonPrimary,
                ...(state === 'generating' ? styles.buttonDisabled : {}),
              }}
            >
              {state === 'generating' ? (
                <span style={styles.spinner} />
              ) : null}
              {state === 'generating' ? 'Generating...' : state === 'generated' ? 'Regenerate' : 'Generate Menu'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ flex: 1 }} />

      {/* View & Export */}
      <AnimatePresence>
        {(state === 'generated' || (state === 'generating' && hasGrid)) && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            style={styles.section}
          >
            <div style={styles.sectionLabel}>View</div>
            <div style={styles.viewToggle}>
              {(['cc_ss', 'ac', 'combined'] as ViewMode[]).map((mode) => (
                <button
                  key={mode}
                  onClick={() => onViewModeChange(mode)}
                  style={{
                    ...styles.viewBtn,
                    ...(viewMode === mode ? styles.viewBtnActive : {}),
                  }}
                >
                  {mode === 'cc_ss' ? 'CC/SS' : mode === 'ac' ? 'AC' : 'Comb.'}
                </button>
              ))}
            </div>

            {/* Logs button */}
            {(violationCount > 0 || infoCount > 0) && (
              <button onClick={onShowLogs} style={styles.logsBtn}>
                {violationCount > 0 && (
                  <span style={styles.badge}>{violationCount} violation{violationCount !== 1 ? 's' : ''}</span>
                )}
                {infoCount > 0 && (
                  <span style={styles.badgeInfo}>{infoCount} info</span>
                )}
              </button>
            )}

            <div style={styles.divider} />

            <div style={styles.sectionLabel}>Export</div>
            <button
              onClick={() => onExportExcel(viewMode)}
              style={{ ...styles.button, ...styles.buttonOutline }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>
                <line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>
              </svg>
              Excel ({viewMode === 'cc_ss' ? 'CC/SS' : viewMode === 'ac' ? 'AC' : 'Comb.'})
            </button>
            <button
              onClick={() => onExportExcel()}
              style={{ ...styles.button, ...styles.buttonOutline }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              Excel (All 3)
            </button>
            <button
              onClick={() => onExportPdf(viewMode)}
              style={{ ...styles.button, ...styles.buttonOutline }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              PDF ({viewMode === 'cc_ss' ? 'CC/SS' : viewMode === 'ac' ? 'AC' : 'Comb.'})
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: 'var(--sidebar-width)',
    minWidth: 'var(--sidebar-width)',
    maxWidth: 'var(--sidebar-width)',
    height: '100%',
    borderRight: '1px solid var(--border-light)',
    background: 'var(--bg-secondary)',
    display: 'flex',
    flexDirection: 'column',
    padding: '0',
    overflow: 'auto',
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '12px 12px',
    height: 'var(--header-height)',
  },
  logoIcon: {
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--blue-7)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  logoText: {
    fontWeight: 'var(--font-weight-semibold)' as unknown as number,
    fontSize: 'var(--font-size-sm)',
    color: 'var(--font-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  divider: {
    height: '1px',
    background: 'var(--border-light)',
    margin: '0 12px',
  },
  section: {
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    minWidth: 0,
    overflow: 'hidden',
  },
  sectionLabel: {
    fontSize: 'var(--font-size-xs)',
    fontWeight: 'var(--font-weight-semibold)' as unknown as number,
    color: 'var(--font-secondary)',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginBottom: '2px',
  },
  dropzone: {
    border: '1.5px dashed var(--border-medium)',
    borderRadius: 'var(--radius-md)',
    padding: '16px 12px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    cursor: 'pointer',
    transition: 'border-color var(--duration-fast), background var(--duration-fast)',
    background: 'transparent',
  },
  dropzoneActive: {
    borderColor: 'var(--blue-7)',
    background: 'var(--bg-accent-primary)',
  },
  dropzoneText: {
    fontSize: 'var(--font-size-xs)',
    color: 'var(--font-secondary)',
    textAlign: 'center' as const,
  },
  summaryItem: {
    fontSize: 'var(--font-size-xs)',
    color: 'var(--font-secondary)',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
  },
  checkmark: {
    color: 'var(--green-9)',
    fontWeight: 600,
  },
  errorBox: {
    background: 'var(--bg-danger)',
    borderRadius: 'var(--radius-sm)',
    padding: '8px',
  },
  errorItem: {
    fontSize: 'var(--font-size-xs)',
    color: 'var(--font-danger)',
    marginBottom: '4px',
  },
  fieldGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  fieldLabel: {
    fontSize: 'var(--font-size-xs)',
    color: 'var(--font-secondary)',
    minWidth: '32px',
  },
  input: {
    flex: 1,
    height: '32px',
    padding: '0 8px',
    border: '1px solid var(--border-medium)',
    borderRadius: 'var(--radius-sm)',
    fontSize: 'var(--font-size-sm)',
    color: 'var(--font-primary)',
    background: 'var(--bg-primary)',
    outline: 'none',
    fontFamily: 'var(--font-family)',
    transition: 'border-color var(--duration-fast)',
  },
  button: {
    height: '32px',
    padding: '0 12px',
    borderRadius: 'var(--radius-sm)',
    fontSize: 'var(--font-size-xs)',
    fontWeight: 500,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    border: 'none',
    transition: 'all var(--duration-fast)',
    fontFamily: 'var(--font-family)',
    width: '100%',
  },
  buttonPrimary: {
    background: 'var(--blue-7)',
    color: 'white',
  },
  buttonOutline: {
    background: 'transparent',
    border: '1px solid var(--border-medium)',
    color: 'var(--font-primary)',
  },
  buttonDisabled: {
    opacity: 0.6,
    cursor: 'not-allowed',
  },
  spinner: {
    width: '14px',
    height: '14px',
    border: '2px solid rgba(255,255,255,0.3)',
    borderTopColor: 'white',
    borderRadius: '50%',
    animation: 'spin 0.6s linear infinite',
  },
  viewToggle: {
    display: 'flex',
    gap: '2px',
    background: 'var(--bg-quaternary)',
    borderRadius: 'var(--radius-sm)',
    padding: '2px',
    minWidth: 0,
    overflow: 'hidden',
  },
  viewBtn: {
    flex: '1 1 0%',
    minWidth: 0,
    height: '28px',
    padding: '0 6px',
    border: 'none',
    borderRadius: 'var(--radius-xs)',
    fontSize: 'var(--font-size-xs)',
    fontWeight: 500,
    cursor: 'pointer',
    background: 'transparent',
    color: 'var(--font-secondary)',
    transition: 'all var(--duration-fast)',
    fontFamily: 'var(--font-family)',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  viewBtnActive: {
    background: 'var(--bg-primary)',
    color: 'var(--font-primary)',
    boxShadow: 'var(--shadow-light)',
  },
  logsBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 8px',
    background: 'transparent',
    border: '1px solid var(--border-light)',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    fontFamily: 'var(--font-family)',
  },
  badge: {
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--font-danger)',
    background: 'var(--bg-danger)',
    padding: '1px 6px',
    borderRadius: 'var(--radius-pill)',
  },
  badgeInfo: {
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--blue-7)',
    background: 'var(--bg-accent-primary)',
    padding: '1px 6px',
    borderRadius: 'var(--radius-pill)',
  },
};
