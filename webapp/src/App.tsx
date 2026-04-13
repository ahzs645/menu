import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useMenuGenerator } from './hooks/useMenuGenerator';
import { Sidebar } from './components/Sidebar';
import { MenuTable } from './components/MenuTable';
import { EmptyState } from './components/EmptyState';
import { LogsPanel } from './components/LogsPanel';

function App() {
  const gen = useMenuGenerator();
  const [showLogs, setShowLogs] = useState(false);

  return (
    <div style={styles.layout}>
      <Sidebar
        state={gen.state}
        seed={gen.seed}
        viewMode={gen.viewMode}
        loadSummary={gen.loadSummary}
        loadErrors={gen.loadErrors}
        violationCount={gen.logs?.violations.length ?? 0}
        infoCount={gen.logs?.info.length ?? 0}
        hasGrid={gen.grid != null}
        onFileUpload={gen.handleFileUpload}
        onGenerate={gen.handleGenerate}
        onSeedChange={gen.setSeed}
        onViewModeChange={gen.setViewMode}
        onExportExcel={gen.handleExportExcel}
        onExportPdf={gen.handleExportPdf}
        onShowLogs={() => setShowLogs(true)}
      />

      <main style={styles.main}>
        {gen.grid && gen.data ? (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
            <MenuTable
              grid={gen.grid}
              items={gen.data.items}
              cycleEvents={gen.data.cycle_events}
              viewMode={gen.viewMode}
              selectedWeek={gen.selectedWeek}
              onWeekChange={gen.setSelectedWeek}
            />
            {gen.state === 'generating' && (
              <div style={styles.regeneratingOverlay}>
                <div style={styles.regeneratingSpinner} />
              </div>
            )}
          </div>
        ) : (
          <EmptyState state={gen.state} />
        )}

        <AnimatePresence>
          {showLogs && gen.logs && (
            <LogsPanel logs={gen.logs} onClose={() => setShowLogs(false)} />
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: {
    display: 'flex',
    height: '100vh',
    width: '100vw',
    overflow: 'hidden',
  },
  main: {
    flex: 1,
    position: 'relative' as const,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  regeneratingOverlay: {
    position: 'absolute' as const,
    inset: 0,
    background: 'rgba(255,255,255,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  regeneratingSpinner: {
    width: '28px',
    height: '28px',
    border: '3px solid var(--gray-4)',
    borderTopColor: 'var(--blue-7)',
    borderRadius: '50%',
    animation: 'spin 0.6s linear infinite',
  },
};

export default App;
