/**
 * Mirrors agent-backend/app/ml/schemas.py field-for-field.
 * agent-backend/tests/test_schema_parity.py fails the build if the two drift apart.
 */
export type Severity = 'healthy' | 'warning' | 'critical';
export type RemediationId = 'rollback' | 'patch_retrain' | 'monitor';

export interface SlaThresholds {
  min_precision: number;
  max_psi: number;
  max_null_rate: number;
  owner: string | null;
  previous_stable_version: string | null;
}

export interface PerformanceMetrics {
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  error_rate: number;
  positive_rate: number;
  n: number;
}

export interface FeatureDrift {
  feature: string;
  kind: 'numeric' | 'categorical';
  psi: number;
  test_name: 'KS' | 'Chi2';
  test_statistic: number;
  p_value: number;
  wasserstein: number | null;
  js_divergence: number | null;
  mean_shift: number | null;
  std_shift: number | null;
  null_rate_reference: number;
  null_rate_production: number;
  null_delta: number;
  unseen_categories: string[];
  status: Severity;
  reference_hist: number[];
  production_hist: number[];
  hist_labels: string[];
}

export interface SliceFailure {
  description: string;
  predicates: string[];
  traffic_pct: number;
  n: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  error_rate: number;
  baseline_error_rate: number;
  baseline_precision: number | null;
  /** Share (0-1) of total excess errors explained by this slice */
  error_concentration: number;
  p_value: number;
}

export interface PillarScore {
  name: string;
  weight: number;
  /** 0-1 pillar score */
  score: number;
  points: number;
  deduction: number;
  detail: string;
}

export interface HealthBreakdown {
  score: number;
  pillars: PillarScore[];
}

export interface SlaCheck {
  name: string;
  comparator: '>=' | '<=';
  threshold: number;
  observed: number;
  passed: boolean;
  detail: string;
}

export interface RemediationOption {
  id: RemediationId;
  title: string;
  summary: string;
  risk: 'low' | 'medium' | 'high';
  recommended: boolean;
  subtasks: string[];
  label: string | null;
}

export interface TimelinePoint {
  /** ISO start of the day/hour bucket (UTC) */
  bucket: string;
  label: string;
  n: number;
  precision: number | null;
  recall: number | null;
  predicted_positives: number;
  error_rate: number;
  /** Top failing cohort's share of this bucket's traffic (0-100) */
  cohort_traffic_pct: number | null;
  cohort_error_rate: number | null;
  /** Too few rows for a reliable rate; the chart leaves a gap */
  low_n: boolean;
}

export interface Timeline {
  granularity: 'day' | 'hour';
  time_column: string;
  points: TimelinePoint[];
  reference_precision: number;
  reference_error_rate: number;
  min_precision: number;
  cohort: string | null;
  /** First bucket of a sustained error-rate increase (3 sigma, 2 buckets in a row) */
  onset: string | null;
}

export type IncidentKind = 'none' | 'data_shift_only' | 'performance_regression_only' | 'data_and_performance';

export interface Confidence {
  verdict: 'confirmed' | 'not_confirmed' | 'insufficient_data';
  reference_predicted_positives: number;
  production_predicted_positives: number;
  drop_ci_pp: [number, number] | null;
  reference_precision_ci: [number, number] | null;
  production_precision_ci: [number, number] | null;
  reason: string | null;
}

export interface Receipt {
  schema_version: number;
  engine: string;
  reference_sha256: string;
  production_sha256: string;
  thresholds: SlaThresholds;
  result_sha256: string;
  receipt_sha256: string;
}

export interface DiagnosticReport {
  report_id: string;
  scenario_id: string | null;
  model_name: string;
  model_version: string;
  generated_at: string;
  n_reference: number;
  n_production: number;
  reference_metrics: PerformanceMetrics;
  production_metrics: PerformanceMetrics;
  precision_drop_pct: number;
  severity: Severity;
  health: HealthBreakdown;
  feature_drift: FeatureDrift[];
  slices: SliceFailure[];
  sla: SlaThresholds;
  sla_checks: SlaCheck[];
  sla_breaches: number;
  root_cause: string;
  root_cause_short: string;
  impacted_traffic_pct: number;
  headline: string;
  options: RemediationOption[];
  markdown: string;
  timeline: Timeline | null;
  receipt: Receipt | null;
  confidence: Confidence | null;
  incident_kind: IncidentKind;
}

// ------------------------------------------------------------------ app-level (not in Pydantic report)
export type AgentState = 'none' | 'working' | 'input-required' | 'completed' | 'failed' | 'canceled' | 'submitted';

export interface AuditEntry {
  ts: string;
  actor: 'system' | 'agent' | 'human';
  event: string;
}

export interface ActionResultView {
  action: string;
  ok: boolean;
  detail: string;
  skipped: boolean;
}

export interface ModelCardRef {
  pageId: string | null;
  title: string | null;
  url: string | null;
}

export interface IssueState {
  issueKey: string;
  taskId: string | null;
  state: AgentState;
  message?: string;
  report: DiagnosticReport | null;
  audit: AuditEntry[];
  actions: ActionResultView[];
  decision?: RemediationId | null;
  modelCard?: ModelCardRef | null;
  precedent?: Precedent | null;
  updated?: string;
}

export interface MonitoredModel {
  pageId: string;
  title: string;
  url: string;
  modelName: string;
  modelVersion: string;
  sla: SlaThresholds;
  scenarioId: string | null;
  healthScore: number | null;
  severity: Severity | null;
  lastCheck: string | null;
  slaBreaches: number | null;
  openIssues: { key: string; summary: string; url: string }[];
  /** Breaching its SLA while no open issue mentions it (derived; see services/attention.ts). */
  unwatched?: boolean;
}

export interface OpenIncidentResult {
  key: string;
  url: string;
  /** false when an open issue for this model already existed and was reused. */
  created: boolean;
}

export interface SeedResult {
  created: boolean;
  modelCards: { title: string; url: string }[];
  issues: { key: string; summary: string; url: string; modelCardUrl: string; scenario: string }[];
  notes: string[];
}

export interface ScenarioInfo {
  id: string;
  modelName: string;
  modelVersion: string;
  description: string;
  sla: SlaThresholds;
}

export interface ProjectOverview {
  models: MonitoredModel[];
  summary: { monitored: number; activeBreaches: number; openDriftTickets: number; meanHealth: number | null; unwatchedBreaches?: number };
  seeded: boolean;
}

export interface CsvRequest {
  reference: string;
  production: string;
  model_name: string;
  model_version: string;
  min_precision: number;
  max_psi: number;
  max_null_rate: number;
}

// ------------------------------------------------------------------ audit ledger / Teamwork Graph / status
export interface LedgerEntryView {
  index: number;
  timestamp: string;
  issueKey: string;
  actor: string;
  eventType: string;
  payloadHash: string;
  prevHash: string;
  entryHash: string;
}

export interface ChainVerificationView {
  valid: boolean;
  entryCount: number;
  headHash: string;
  verifiedAt: string;
  brokenAt?: number;
  reason?: string;
}

export interface TamperDrillView {
  ran: boolean;
  tamperedIndex?: number;
  detected: boolean;
  brokenAt?: number;
  reason?: string;
  originalValid: boolean;
}

export interface LedgerViewResult {
  entries: LedgerEntryView[];
  verification: ChainVerificationView;
}

export interface BlastRadiusView {
  source: 'teamwork-graph-live' | 'jira-fallback';
  owningTeams: { name: string; memberCount: number | null }[];
  recommendedReviewers: { accountId?: string; displayName: string; reason: string }[];
  twgConnectivity: { reachable: boolean; detail: string };
}

export interface IntegrationStatus {
  agent: { reachable: boolean; detail?: string };
  twg: { reachable: boolean; detail: string };
  ledger: { entries: number; issues: number; allValid: boolean };
}

/** Earlier incidents and pages about the same model, as found in Jira and Confluence (facts only). */
export interface Precedent {
  model: string;
  headline: string | null;
  incidents: { key: string; summary: string; status: string; done: boolean; decision: RemediationId | null; created: string | null; url?: string;
    /** Date gap to the next incident on this model; only dates and keys, never a verdict on the decision. */
    next?: { key: string; days: number; isThis: boolean } | null }[];
  pages: { title: string; url: string }[];
  byDecision: Partial<Record<RemediationId, string[]>>;
  errors?: string[];
}

export interface SelfTestResult {
  trials_per_kind: number;
  synthetic: boolean;
  faults: { n: number; detected: number; localized: number };
  controls: { n: number; false_alarms: number };
  by_kind: Record<string, { n: number; flagged: number; localized?: number }>;
  /** Present for a live run; absent for the recorded benchmark shown in the replay. */
  seconds?: number;
}

export interface FixComparison {
  verdict: 'verified_fixed' | 'improved_not_fixed' | 'not_fixed' | 'not_comparable' | 'inconclusive';
  precision_before: number;
  precision_after: number;
  breaches_before: number;
  breaches_after: number;
  reasons: string[];
}
