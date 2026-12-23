import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  MAX_UPLOAD_BYTES,
  formatRowsAsCsv,
  formatValidationErrorsCsv,
  validateLargeFileStreaming,
  type CsvIssueCode,
  type CsvScanProgress,
  type CsvValidationReport,
} from '../engine/csvValidator';
import {
  buildLargeCsvBlobParts,
  buildSampleCsv,
  runChunkedSyntheticCsvScan,
} from '../engine/telemetry';
import {
  METRIC_LABELS,
  SCENARIO_IDS,
  SCENARIO_META,
  type InvestigationRun,
  type MetricRow,
  type ScenarioId,
} from '../engine/types';

interface DatasetUploadViewProps {
  scenario: ScenarioId;
  count: number;
  seed: number;
  onChangeScenario: (s: ScenarioId) => void;
  onChangeCount: (n: number) => void;
  onChangeSeed: (n: number) => void;
  onRunInvestigation: () => void;
  onAnalyzeValidatedRows: (
    rows: MetricRow[],
    meta: {
      fileName: string;
      totalScanned: number;
      validCount: number;
      skippedErrors: number;
      rectifiedCount: number;
      anomalousRows: number;
      downsampledFrom: number | null;
    },
  ) => void;
  history: InvestigationRun[];
  currentRun: InvestigationRun | null;
  onSelectRun: (run: InvestigationRun) => void;
  onDeleteRun: (key: string) => void;
}

const ISSUE_LABELS: Record<CsvIssueCode, string> = {
  FILE_TOO_LARGE: 'File Too Large',
  EMPTY_FILE: 'Empty File',
  PARSE_ERROR: 'Parse Error',
  MISSING_REQUIRED_COLUMN: 'Missing Column',
  COLUMN_MISMATCH: 'Column Mismatch',
  MISSING_VALUE: 'Missing Value',
  INVALID_NUMBER: 'Invalid Number',
  NEGATIVE_VALUE: 'Negative Value',
  OUT_OF_RANGE: 'Out of Range',
  INVALID_TIMESTAMP: 'Bad Timestamp',
  DUPLICATE_TIMESTAMP: 'Duplicate Time',
  DECIMAL_ERROR_COUNT: 'Decimal Count',
  EXTRA_COLUMNS: 'Extra Columns',
  BLANK_LINE_SKIPPED: 'Blank Line',
  TOO_FEW_VALID_ROWS: 'Too Few Rows',
};

const ISSUES_PER_PAGE = 15;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const DatasetUploadView: React.FC<DatasetUploadViewProps> = ({
  scenario,
  count,
  seed,
  onChangeScenario,
  onChangeCount,
  onChangeSeed,
  onRunInvestigation,
  onAnalyzeValidatedRows,
  history,
  currentRun,
  onSelectRun,
  onDeleteRun,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState('');
  const [sevFilter, setSevFilter] = useState<string>('all');

  // Streaming large CSV validation & auto-rectification state
  const [autoRectify, setAutoRectify] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isBuildingDownload, setIsBuildingDownload] = useState(false);
  const [scanningLabel, setScanningLabel] = useState('');
  const [scanProgress, setScanProgress] = useState<CsvScanProgress | null>(null);
  const [validationReport, setValidationReport] = useState<CsvValidationReport | null>(null);

  const [issueSeverityFilter, setIssueSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [issueCodeFilter, setIssueCodeFilter] = useState<CsvIssueCode | 'all'>('all');
  const [issueSearch, setIssueSearch] = useState('');
  const [issuePage, setIssuePage] = useState(1);

  const resetReportFilters = () => {
    setIssueSeverityFilter('all');
    setIssueCodeFilter('all');
    setIssueSearch('');
    setIssuePage(1);
  };

  const scrollToReport = () => {
    window.setTimeout(() => {
      reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    resetReportFilters();
    setIsScanning(true);
    setScanningLabel(`Streaming ${file.name} (${formatBytes(file.size)})...`);
    setScanProgress({
      scanned: 0,
      bytesRead: 0,
      totalBytes: file.size,
      errorsFound: 0,
      rectifiedSoFar: 0,
      warningsFound: 0,
      rowsPerSec: 0,
    });

    try {
      const report = await validateLargeFileStreaming(file, {
        autoRectify,
        onProgress: (p) => setScanProgress(p),
      });
      setValidationReport(report);

      if (report.ok && !report.hasErrors && report.totalWarnings === 0) {
        onAnalyzeValidatedRows(report.analysisRows, {
          fileName: report.fileName,
          totalScanned: report.totalRowsScanned,
          validCount: report.cleanOutputRowCount,
          skippedErrors: 0,
          rectifiedCount: report.rectifiedIssueCount,
          anomalousRows: report.totalAnomalousRowsDetected,
          downsampledFrom: report.downsampledFrom,
        });
      } else {
        scrollToReport();
      }
    } finally {
      setIsScanning(false);
      setScanningLabel('');
      setScanProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRunMillionRowDemo = async () => {
    resetReportFilters();
    setIsScanning(true);
    setScanningLabel('Streaming 1,000,000 CSV rows with anomaly faults & error auto-rectification...');
    setScanProgress({
      scanned: 0,
      bytesRead: 0,
      totalBytes: 66_000_000,
      errorsFound: 0,
      rectifiedSoFar: 0,
      warningsFound: 0,
      rowsPerSec: 0,
    });

    try {
      const report = await runChunkedSyntheticCsvScan({
        totalRows: 1_000_000,
        includeErrors: true,
        autoRectify,
        fileName: 'nexora_1000000_rows_telemetry.csv',
        onProgress: (p) => setScanProgress(p),
      });
      setValidationReport(report);
      scrollToReport();
    } finally {
      setIsScanning(false);
      setScanningLabel('');
      setScanProgress(null);
    }
  };

  const handleDownloadBlob = (parts: string[], fileName: string) => {
    const blob = new Blob(parts, { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadMillionCsv = () => {
    setIsBuildingDownload(true);
    window.setTimeout(() => {
      try {
        const parts = buildLargeCsvBlobParts(1_000_000, true);
        handleDownloadBlob(parts, 'nexora_1000000_rows_with_errors.csv');
      } finally {
        setIsBuildingDownload(false);
      }
    }, 30);
  };

  const handleExportErrorReport = () => {
    if (!validationReport) return;
    handleDownloadBlob(
      [formatValidationErrorsCsv(validationReport)],
      `rectification_audit_${validationReport.fileName.replace(/\.[^.]+$/, '')}.csv`,
    );
  };

  const handleExportCleanCsv = () => {
    if (!validationReport || validationReport.cleanSampleCsvRows.length === 0) return;
    handleDownloadBlob(
      [formatRowsAsCsv(validationReport.cleanSampleCsvRows)],
      `rectified_clean_${validationReport.fileName.replace(/\.[^.]+$/, '')}.csv`,
    );
  };

  const handleAnalyzeDataset = () => {
    if (!validationReport || !validationReport.ok) return;
    onAnalyzeValidatedRows(validationReport.analysisRows, {
      fileName: validationReport.fileName,
      totalScanned: validationReport.totalRowsScanned,
      validCount: validationReport.cleanOutputRowCount,
      skippedErrors: validationReport.autoRectified ? 0 : validationReport.errorRowCount,
      rectifiedCount: validationReport.rectifiedIssueCount,
      anomalousRows: validationReport.totalAnomalousRowsDetected,
      downsampledFrom: validationReport.downsampledFrom,
    });
  };

  const filteredIssues = useMemo(() => {
    if (!validationReport) return [];
    const q = issueSearch.trim().toLowerCase();
    return validationReport.issues.filter((item) => {
      if (issueSeverityFilter !== 'all' && item.severity !== issueSeverityFilter) return false;
      if (issueCodeFilter !== 'all' && item.code !== issueCodeFilter) return false;
      if (q) {
        const hay = `${item.line} ${item.column} ${item.code} ${item.rawValue} ${item.rectifiedValue} ${item.repairMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [validationReport, issueSeverityFilter, issueCodeFilter, issueSearch]);

  const totalIssuePages = Math.max(1, Math.ceil(filteredIssues.length / ISSUES_PER_PAGE));
  const safeIssuePage = Math.min(issuePage, totalIssuePages);
  const pagedIssues = filteredIssues.slice(
    (safeIssuePage - 1) * ISSUES_PER_PAGE,
    safeIssuePage * ISSUES_PER_PAGE,
  );

  const issueCodeEntries = useMemo(() => {
    if (!validationReport) return [];
    return (Object.entries(validationReport.issueCountsByCode) as Array<[CsvIssueCode, number]>)
      .filter(([, cnt]) => cnt > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [validationReport]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...history].reverse().filter((item) => {
      if (sevFilter !== 'all' && item.diagnosis.severity !== sevFilter) return false;
      if (q && !`${item.label} ${item.diagnosis.component} ${item.diagnosis.cause}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [history, search, sevFilter]);

  const progressPct =
    scanProgress && scanProgress.totalBytes > 0
      ? Math.min(100, Math.round((scanProgress.bytesRead / scanProgress.totalBytes) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--purple)]">
          Streaming Big-Data Ingestion · 1,000,000+ Row Validator &amp; Auto-Rectifier
        </p>
        <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--fg)]">
          Dataset Upload &amp; Simulator
        </h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Upload Dropzone */}
        <section className="glass-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">
              Upload Massive CSV / JSON
            </h2>
            <span className="font-mono-data rounded-md border border-[var(--line)] bg-black/30 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
              Up to 512 MB · 1,000,000+ rows
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Streams millions of rows in 2 MB chunks, extracts exact global anomaly evidence, and automatically rectifies detected errors inline.
          </p>

          {/* Auto-Rectify Toggle */}
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <Wrench className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span className="text-xs font-medium text-[var(--fg)]">
                Auto-Rectify All Errors on Upload
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoRectify}
              onClick={() => setAutoRectify((v) => !v)}
              className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                autoRectify
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 bg-white/5 text-[var(--mute)]'
              }`}
            >
              {autoRectify ? 'ON · Fix All' : 'OFF · Strict'}
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
              dragging
                ? 'border-[var(--accent-primary)] bg-white/[0.08]'
                : 'border-[var(--line-strong)] bg-black/30'
            }`}
          >
            {isScanning ? (
              <div className="w-full max-w-md py-2">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-[var(--accent-primary)]" />
                <p className="mt-2.5 text-sm font-semibold text-[var(--fg)]">{scanningLabel}</p>

                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-150"
                    style={{
                      width: `${progressPct}%`,
                      background: 'linear-gradient(90deg, var(--accent-primary), var(--accent-secondary))',
                    }}
                  />
                </div>

                {scanProgress && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono-data text-[11px] text-[var(--fg-soft)]">
                    <span>{progressPct}%</span>
                    <span className="text-[var(--accent-primary)]">
                      {scanProgress.scanned.toLocaleString()} rows
                    </span>
                    <span className="text-emerald-300">
                      {scanProgress.rectifiedSoFar.toLocaleString()} rectified
                    </span>
                    <span className="text-[var(--mute)]">
                      {scanProgress.rowsPerSec.toLocaleString()} rows/s
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Upload className="h-7 w-7 text-[var(--accent-primary)]" />
                <p className="mt-2 text-sm font-medium text-[var(--fg)]">
                  Drop 1,000,000+ row CSV or JSON file here
                </p>
                <p className="mt-1 text-xs text-[var(--mute)]">
                  O(1) memory streaming · {MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit · Zero data loss on anomaly spikes
                </p>

                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => void handleFile(e.target.files?.[0])}
                />

                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="nexora-gradient-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Browse File
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRunMillionRowDemo()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Test 1M Rows + Auto-Fix
                  </button>
                  <button
                    type="button"
                    disabled={isBuildingDownload}
                    onClick={handleDownloadMillionCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--electric)] disabled:opacity-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {isBuildingDownload ? 'Building 1M CSV...' : 'Download 1M CSV'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadBlob([buildSampleCsv()], 'nexora_ai_sample_60.csv')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--electric)] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Sample (60)
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Built-in Scenario Simulator */}
        <section className="glass-card rounded-2xl p-5">
          <h2 className="font-display text-base font-semibold text-[var(--fg)]">
            Generate Built-In Fault Scenario
          </h2>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Test any fault mode deterministically with seeded telemetry generation.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="upload-scenario" className="block text-xs font-medium text-[var(--fg-soft)]">
                Scenario
              </label>
              <select
                id="upload-scenario"
                value={scenario === 'custom_upload' ? 'database_latency' : scenario}
                onChange={(e) => onChangeScenario(e.target.value as ScenarioId)}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-black/45 px-3 py-2 text-xs text-[var(--fg)]"
              >
                {SCENARIO_IDS.map((id) => (
                  <option key={id} value={id}>
                    {SCENARIO_META[id].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="upload-count" className="block text-xs font-medium text-[var(--fg-soft)]">
                  Data points (20–500)
                </label>
                <input
                  id="upload-count"
                  type="number"
                  min={20}
                  max={500}
                  value={count}
                  onChange={(e) => onChangeCount(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-black/45 px-3 py-2 font-mono-data text-xs text-[var(--fg)]"
                />
              </div>
              <div>
                <label htmlFor="upload-seed" className="block text-xs font-medium text-[var(--fg-soft)]">
                  Seed (0–99999)
                </label>
                <input
                  id="upload-seed"
                  type="number"
                  min={0}
                  max={99999}
                  value={seed}
                  onChange={(e) => onChangeSeed(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-black/45 px-3 py-2 font-mono-data text-xs text-[var(--fg)]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onRunInvestigation}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--line-strong)] bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-[var(--fg)] transition-colors hover:border-[var(--accent-primary)] hover:bg-white/[0.1] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Run Scenario Investigation
            </button>
          </div>
        </section>
      </div>

      {/* Streaming Validation, Auto-Rectification & Global Anomaly Evidence Panel */}
      {validationReport && (
        <div ref={reportRef} className="scroll-mt-24">
          <section
            aria-label="CSV validation and rectification report"
            className={`glass-card rounded-2xl p-5 border ${
              !validationReport.ok
                ? 'border-rose-400/55'
                : validationReport.autoRectified
                  ? 'border-emerald-400/60'
                  : validationReport.hasErrors
                    ? 'border-amber-400/55'
                    : 'border-emerald-400/55'
            }`}
          >
            {/* Header Banner */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {!validationReport.ok ? (
                  <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-300" />
                )}
                <div>
                  <p className="font-mono-data text-[11px] font-semibold uppercase tracking-wider text-[var(--mute)]">
                    Streaming Validation &amp; Auto-Rectification · {validationReport.fileName}
                  </p>
                  <h2 className="font-display mt-0.5 text-lg font-bold text-[var(--fg)]">
                    {!validationReport.ok
                      ? 'Upload Blocked — Critical Errors Need Rectification'
                      : validationReport.autoRectified
                        ? `Scanned ${validationReport.totalRowsScanned.toLocaleString()} Rows · Auto-Rectified ${validationReport.rectifiedIssueCount.toLocaleString()} Issue(s) (100%)`
                        : `Scanned ${validationReport.totalRowsScanned.toLocaleString()} Rows · ${validationReport.errorRowCount.toLocaleString()} Error Row(s) Flagged`}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--soft)]">
                    {validationReport.autoRectified
                      ? `All ${validationReport.cleanOutputRowCount.toLocaleString()} rows are now clean, validated, and ready. Extracted global anomaly evidence across the full file and preserved peak spikes into 500 analysis points.`
                      : validationReport.ok
                        ? `Extracted global anomaly evidence from ${validationReport.cleanOutputRowCount.toLocaleString()} clean rows.`
                        : 'Enable Auto-Rectify All Errors or fix the flagged header/file issues below.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {validationReport.ok && (
                  <button
                    type="button"
                    onClick={handleAnalyzeDataset}
                    className="nexora-gradient-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Analyze Anomaly Evidence
                  </button>
                )}
                {validationReport.issues.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportErrorReport}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--accent-primary)] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Rectification CSV
                  </button>
                )}
                {validationReport.cleanSampleCsvRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCleanCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-alt)] px-3 py-2 text-xs font-semibold text-[var(--fg)] hover:border-emerald-400 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Clean Sample CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setValidationReport(null)}
                  aria-label="Clear validation report"
                  className="rounded-lg border border-white/10 p-2 text-[var(--mute)] hover:text-[var(--fg)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 6 Streaming Summary Metric Cards */}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'File Size', val: formatBytes(validationReport.fileSizeBytes), color: 'text-[var(--fg)]' },
                { label: 'Rows Scanned', val: validationReport.totalRowsScanned.toLocaleString(), color: 'text-[var(--accent-primary)]' },
                { label: 'Issues Rectified', val: validationReport.rectifiedIssueCount.toLocaleString(), color: 'text-emerald-300' },
                { label: 'Clean Output', val: validationReport.cleanOutputRowCount.toLocaleString(), color: 'text-emerald-300' },
                { label: 'Anomaly Rows', val: validationReport.totalAnomalousRowsDetected.toLocaleString(), color: validationReport.totalAnomalousRowsDetected > 0 ? 'text-rose-400' : 'text-[var(--mute)]' },
                { label: 'Throughput', val: `${validationReport.rowsPerSec.toLocaleString()}/s`, color: 'text-[var(--purple)]' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5"
                >
                  <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--mute)]">
                    {stat.label}
                  </div>
                  <div className={`font-mono-data mt-1 text-base font-bold ${stat.color}`}>
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Global Anomaly Evidence Extracted Across Full 1M+ File */}
            {validationReport.globalEvidence.length > 0 && (
              <div className="mt-5 rounded-xl border border-[var(--line-strong)] bg-black/30 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--fg)]">
                      Global Anomaly Evidence Extracted (Full {validationReport.totalRowsScanned.toLocaleString()}-Row Scan)
                    </h3>
                    <p className="text-[11px] text-[var(--mute)]">
                      Exact peak readings preserved across every chunk before feeding the 3D Neural Core &amp; Gemini AI root-cause diagnosis.
                    </p>
                  </div>
                  {validationReport.primaryAnomalyMetric && (
                    <span className="font-mono-data rounded-md border border-rose-400/45 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200">
                      Primary Signal: {validationReport.primaryAnomalyMetric}
                    </span>
                  )}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {validationReport.globalEvidence.map((ev) => {
                    const isPrimary = ev.metric === validationReport.primaryAnomalyMetric;
                    return (
                      <div
                        key={ev.metric}
                        className={`rounded-lg border p-3 ${
                          isPrimary
                            ? 'border-rose-400/55 bg-rose-500/[0.08]'
                            : 'border-white/10 bg-black/25'
                        }`}
                      >
                        <div className="text-[10px] font-semibold text-[var(--mute)] truncate">
                          {METRIC_LABELS[ev.metric]}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1.5 font-mono-data">
                          <span className={`text-sm font-bold ${isPrimary ? 'text-rose-300' : 'text-[var(--fg)]'}`}>
                            {ev.maxValue}
                          </span>
                          <span className="text-[10px] text-[var(--mute)]">
                            ({ev.spikeRatio}× base)
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] font-mono-data text-[var(--soft)] truncate">
                          Line #{ev.peakLine.toLocaleString()} · {ev.peakComponent}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[var(--mute)]">
                          Base {ev.baselineMean} · {ev.anomalyRowCount.toLocaleString()} spikes
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Rectification Audit Filter Chips & Table */}
            {validationReport.issues.length > 0 && (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIssueCodeFilter('all');
                      setIssuePage(1);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      issueCodeFilter === 'all'
                        ? 'border-[var(--accent-primary)] bg-white/10 text-[var(--fg)]'
                        : 'border-white/10 bg-black/25 text-[var(--mute)] hover:text-[var(--fg)]'
                    }`}
                  >
                    All Repairs ({(validationReport.totalErrors + validationReport.totalWarnings).toLocaleString()})
                  </button>
                  {issueCodeEntries.map(([code, cnt]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setIssueCodeFilter(code);
                        setIssuePage(1);
                      }}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        issueCodeFilter === code
                          ? 'border-[var(--accent-primary)] bg-white/10 text-[var(--fg)]'
                          : 'border-white/10 bg-black/25 text-[var(--soft)] hover:border-white/25'
                      }`}
                    >
                      {ISSUE_LABELS[code] ?? code} ({cnt.toLocaleString()})
                    </button>
                  ))}
                </div>

                {/* Search + Severity Filter */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mute)]" />
                      <input
                        type="search"
                        value={issueSearch}
                        onChange={(e) => {
                          setIssueSearch(e.target.value);
                          setIssuePage(1);
                        }}
                        placeholder="Search line #, column, value..."
                        className="w-60 rounded-lg border border-[var(--line)] bg-black/45 py-1.5 pr-3 pl-8 text-xs text-[var(--fg)]"
                      />
                    </div>
                    <select
                      value={issueSeverityFilter}
                      onChange={(e) => {
                        setIssueSeverityFilter(e.target.value as 'all' | 'error' | 'warning');
                        setIssuePage(1);
                      }}
                      aria-label="Filter issues by severity"
                      className="rounded-lg border border-[var(--line)] bg-black/45 px-2.5 py-1.5 text-xs text-[var(--fg)]"
                    >
                      <option value="all">Errors &amp; warnings</option>
                      <option value="error">Errors only ({validationReport.totalErrors.toLocaleString()})</option>
                      <option value="warning">Warnings only ({validationReport.totalWarnings.toLocaleString()})</option>
                    </select>
                  </div>

                  <p className="text-[11px] text-[var(--mute)]">
                    Showing {pagedIssues.length} of {filteredIssues.length.toLocaleString()} logged repair(s)
                    {validationReport.issuesTruncated ? ' (capped at 5,000 details)' : ''}
                  </p>
                </div>

                {/* Paginated Line-by-Line Before → After Rectification Table */}
                <div className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-black/25">
                  <table className="w-full min-w-[820px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[var(--mute)]">
                        <th className="px-3 py-2 font-medium">Line #</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Column</th>
                        <th className="px-3 py-2 font-medium">Issue</th>
                        <th className="px-3 py-2 font-medium">Original → Rectified</th>
                        <th className="px-3 py-2 font-medium">Auto-Repair Method</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {pagedIssues.map((it) => (
                        <tr key={it.id} className="hover:bg-white/[0.03]">
                          <td className="px-3 py-2 font-mono-data text-[var(--accent-primary)] whitespace-nowrap">
                            {it.line > 0 ? `#${it.line.toLocaleString()}` : 'FILE'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`font-mono-data text-[10px] font-bold uppercase ${
                                it.rectified
                                  ? 'text-emerald-300'
                                  : it.severity === 'error'
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                              }`}
                            >
                              {it.rectified ? 'RECTIFIED' : it.severity}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono-data text-[var(--fg-soft)] whitespace-nowrap">
                            {it.column}
                          </td>
                          <td className="px-3 py-2 text-[var(--fg)] whitespace-nowrap">
                            {ISSUE_LABELS[it.code] ?? it.code}
                          </td>
                          <td className="px-3 py-2 font-mono-data whitespace-nowrap">
                            <span className="text-rose-300">{it.rawValue}</span>
                            <ArrowRight className="mx-1 inline h-3 w-3 text-[var(--mute)]" />
                            <span className="text-emerald-300">{it.rectifiedValue}</span>
                          </td>
                          <td className="px-3 py-2 text-[var(--fg-soft)]">
                            {it.repairMethod}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {totalIssuePages > 1 && (
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--mute)]">
                      Page {safeIssuePage} of {totalIssuePages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeIssuePage <= 1}
                        onClick={() => setIssuePage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-[var(--fg)] disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={safeIssuePage >= totalIssuePages}
                        onClick={() => setIssuePage((p) => Math.min(totalIssuePages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-[var(--fg)] disabled:opacity-40 cursor-pointer"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Preview Table */}
      {currentRun && (
        <section className="glass-card rounded-2xl p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                Active Dataset Preview
              </h2>
              <p className="text-xs text-[var(--mute)]">
                {currentRun.label} · {currentRun.rows.length} peak-preserved analysis points · showing last 8 points
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[var(--mute)]">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Component</th>
                  <th className="py-2 pr-3 text-right font-medium">CPU %</th>
                  <th className="py-2 pr-3 text-right font-medium">Mem %</th>
                  <th className="py-2 pr-3 text-right font-medium">API ms</th>
                  <th className="py-2 pr-3 text-right font-medium">DB ms</th>
                  <th className="py-2 text-right font-medium">HTTP Err</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono-data">
                {currentRun.rows.slice(-8).map((row, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.03]">
                    <td className="py-2 pr-3 text-[var(--mute)] whitespace-nowrap">{row.t.slice(11, 19)}Z</td>
                    <td className="py-2 pr-3 text-[var(--electric)]">{row.component}</td>
                    <td className="py-2 pr-3 text-right">{row.cpu_usage_pct}</td>
                    <td className="py-2 pr-3 text-right">{row.memory_usage_pct}</td>
                    <td className="py-2 pr-3 text-right">{row.api_response_time_ms}</td>
                    <td className="py-2 pr-3 text-right">{row.db_response_time_ms}</td>
                    <td className="py-2 text-right">{row.http_error_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* History Manager */}
      <section className="glass-card rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[var(--fg)]">
            Saved Investigation History ({history.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mute)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search runs..."
                className="rounded-lg border border-[var(--line)] bg-black/45 py-1.5 pr-3 pl-8 text-xs text-[var(--fg)]"
              />
            </div>
            <select
              value={sevFilter}
              onChange={(e) => setSevFilter(e.target.value)}
              aria-label="Filter history by severity"
              className="rounded-lg border border-[var(--line)] bg-black/45 px-2.5 py-1.5 text-xs text-[var(--fg)]"
            >
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="none">Healthy</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {filteredHistory.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--mute)]">
              No saved runs match your current filter.
            </p>
          ) : (
            filteredHistory.map((item) => {
              const isSelected = currentRun?.key === item.key;
              return (
                <div
                  key={item.key}
                  className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                    isSelected ? 'bg-[var(--electric)]/[0.06] -mx-2 px-2 rounded-lg' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectRun(item)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--fg)]">{item.label}</span>
                      <span className="text-[11px] text-[var(--mute)]">
                        {item.diagnosis.component} · {Math.round(item.diagnosis.confidence * 100)}%
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          item.diagnosis.severity === 'critical' || item.diagnosis.severity === 'high'
                            ? 'text-rose-400'
                            : item.diagnosis.severity === 'medium' || item.diagnosis.severity === 'low'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {item.diagnosis.severity}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--mute)]">
                      {item.llm?.headline ?? item.diagnosis.cause}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRun(item.key)}
                    aria-label={`Delete ${item.label}`}
                    className="rounded-lg border border-white/10 p-1.5 text-[var(--mute)] hover:border-rose-400/50 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
