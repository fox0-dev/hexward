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
  diff: string;
  source: "rule" | "ai";
  model?: string;
}

export interface Finding {
  id: string;
  ruleId: string;
  title: string;
  description: string;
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
  suggestedPatch?: string;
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

export interface DuplicateBlock {
  linesCount: number;
  firstFile: string;
  firstStartLine: number;
  secondFile: string;
  secondStartLine: number;
  preview: string;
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

export interface ScoreBreakdown {
  overall: number;
  grade: "A+" | "A" | "B" | "C" | "D" | "F";
  security: number;
  secrets: number;
  architecture: number;
  dependencies: number;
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
  scannedAt: string;
  score: ScoreBreakdown;
  summary: ScanSummary;
  findings: Finding[];
  hotspots: FileMetric[];
  duplicates: DuplicateBlock[];
  vulnerabilities: DependencyVulnerability[];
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
