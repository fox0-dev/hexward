export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type Category =
  | "secrets"
  | "sast"
  | "architecture"
  | "duplication"
  | "dependencies";

export interface CodeLine {
  lineNumber: number;
  content: string;
  highlight: boolean;
}

export interface RemediationSuggestion {
  explanation: string;
  simpleExplanation?: string;
  diff: string;
  source: "rule" | "ai";
  model?: string;
  aiFallbackReason?: string;
}

export interface TaintStep {
  stage: "source" | "propagation" | "sink";
  label: string;
  simpleLabel: string;
  detail: string;
  simpleDetail: string;
  line: number;
  code: string;
}

export interface BlastRadiusInfo {
  dependentFiles: number;
  affectedRoutes: number;
  affectedList: string[];
}

export interface PatchTargetInfo {
  startLine: number;
  endLine: number;
  replacement: string;
}

export interface Finding {
  id: string;
  ruleId: string;
  title: string;
  simpleTitle?: string;
  description: string;
  simpleDescription?: string;
  severity: Severity;
  category: Category;
  cwe?: string;
  owasp?: string;
  file: string;
  line: number;
  endLine?: number;
  column?: number;
  snippet: CodeLine[];
  recommendation: string;
  simpleRecommendation?: string;
  suggestedPatch?: string;
  patchTarget?: PatchTargetInfo;
  taintFlow?: TaintStep[];
  blastRadius?: BlastRadiusInfo;
  confidence: "high" | "medium" | "low";
}

export interface FileMetric {
  file: string;
  language: string;
  lines: number;
  codeLines: number;
  maxFunctionComplexity: number;
  maxFunctionName?: string;
  mixedConcerns: boolean;
}

export interface FileTreeEntry {
  file: string;
  language: string;
  lines: number;
  findingsCount: number;
  highestSeverity?: Severity;
  maxComplexity: number;
}

export interface DuplicateBlock {
  linesCount: number;
  firstFile: string;
  firstStartLine: number;
  secondFile: string;
  secondStartLine: number;
  preview: string;
  firstSnippet: CodeLine[];
  secondSnippet: CodeLine[];
}

export interface PackageInventoryItem {
  ecosystem: "npm" | "PyPI";
  name: string;
  version: string;
  manifestFile: string;
  vulnerable: boolean;
}

export interface DependencyVulnerability {
  id: string;
  packageName: string;
  version: string;
  severity: Severity;
  summary: string;
  fixedVersion?: string;
  references: string[];
}

export interface ApiEndpointInfo {
  method: string;
  path: string;
  file: string;
  line: number;
  hasAuthGuard: boolean;
  hasValidation: boolean;
  riskLevel: "high" | "medium" | "ok";
}

export interface CircularDependency {
  files: [string, string];
  cycle: string[];
}

export interface SurfaceReport {
  endpoints: ApiEndpointInfo[];
  cycles: CircularDependency[];
  moduleEdgesCount: number;
}

export interface ScoreBreakdown {
  overall: number;
  grade: "A+" | "A" | "B" | "C" | "D" | "F";
  security: number;
  secrets: number;
  architecture: number;
  dependencies: number;
}

export interface GitTimelinePoint {
  hash: string;
  shortHash: string;
  subject: string;
  simpleLabel: string;
  date: string;
  score: ScoreBreakdown;
}

export interface ScanSummary {
  totalFiles: number;
  totalLines: number;
  durationMs: number;
  bySeverity: Record<Severity, number>;
  byCategory: Record<Category, number>;
  languages: Record<string, number>;
}

export interface ScanReport {
  scanId: string;
  targetName: string;
  targetPath: string;
  gitBranch?: string;
  scannedAt: string;
  score: ScoreBreakdown;
  summary: ScanSummary;
  findings: Finding[];
  hotspots: FileMetric[];
  filesIndex: FileTreeEntry[];
  duplicates: DuplicateBlock[];
  packages: PackageInventoryItem[];
  vulnerabilities: DependencyVulnerability[];
  surface?: SurfaceReport;
  timeline?: GitTimelinePoint[];
}

export interface ScanOptions {
  targetPath: string;
  targetLabel?: string;
  checkDependenciesOnline?: boolean;
  includeTests?: boolean;
  maxFileSizeBytes?: number;
}

export type AiProviderType = "ollama" | "openai" | "gemini";

export interface AiProviderConfig {
  provider: AiProviderType;
  model: string;
  apiKey?: string;
  baseUrl?: string;
}
