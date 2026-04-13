import { useState, useCallback, useEffect } from 'react';
import type { DataBundle, Grid, GeneratorLogs, ViewMode } from '../engine/types';
import { loadDatabase, loadDatabaseFromJson } from '../engine/load';
import { generate } from '../engine/generate';
import { exportExcel, exportAllExcel } from '../engine/exportExcel';
import { exportPdf } from '../engine/exportPdf';
import embeddedDb from '../engine/database.json';

export type AppState = 'idle' | 'loaded' | 'generating' | 'generated' | 'error';

export function useMenuGenerator() {
  const [state, setState] = useState<AppState>('idle');
  const [data, setData] = useState<DataBundle | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [logs, setLogs] = useState<GeneratorLogs | null>(null);
  const [seed, setSeed] = useState(42);
  const [viewMode, setViewMode] = useState<ViewMode>('cc_ss');
  const [loadSummary, setLoadSummary] = useState<string[]>([]);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [selectedWeek, setSelectedWeek] = useState(1);

  // Auto-load embedded database on mount
  useEffect(() => {
    try {
      const result = loadDatabaseFromJson(embeddedDb as Record<string, unknown[][]>);
      setLoadSummary(result.summary);
      setLoadErrors(result.errors);

      if (result.data) {
        setData(result.data);
        setState('loaded');
      } else {
        setState('error');
      }
    } catch (err) {
      setLoadErrors([String(err)]);
      setState('error');
    }
  }, []);

  const handleFileUpload = useCallback(async (file: File) => {
    try {
      setState('idle');
      setGrid(null);
      setLogs(null);

      const buffer = await file.arrayBuffer();
      const result = loadDatabase(buffer);

      setLoadSummary(result.summary);
      setLoadErrors(result.errors);

      if (result.data) {
        setData(result.data);
        setState('loaded');
      } else {
        setState('error');
      }
    } catch (err) {
      setLoadErrors([String(err)]);
      setState('error');
    }
  }, []);

  const handleGenerate = useCallback(() => {
    if (!data) return;
    setState('generating');

    setTimeout(() => {
      try {
        const result = generate(data, seed);
        setGrid(result.grid);
        setLogs(result.logs);
        setState('generated');
      } catch (err) {
        setLoadErrors([`Generation failed: ${String(err)}`]);
        setState('error');
      }
    }, 50);
  }, [data, seed]);

  const handleExportExcel = useCallback((mode?: ViewMode) => {
    if (!grid || !data) return;
    if (mode) {
      exportExcel(grid, data.items, data.variants, data.cycle_events, seed, mode);
    } else {
      exportAllExcel(grid, data.items, data.variants, data.cycle_events, seed);
    }
  }, [grid, data, seed]);

  const handleExportPdf = useCallback((mode?: ViewMode) => {
    if (!grid || !data) return;
    const m = mode || viewMode;
    exportPdf(grid, data.items, data.variants, data.cycle_events, seed, m);
  }, [grid, data, seed, viewMode]);

  return {
    state, data, grid, logs, seed, viewMode, loadSummary, loadErrors,
    selectedWeek,
    setSeed, setViewMode, setSelectedWeek,
    handleFileUpload, handleGenerate, handleExportExcel, handleExportPdf,
  };
}
