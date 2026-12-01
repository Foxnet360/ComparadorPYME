import { InsuranceDomain, type InsuranceDomainType } from '@shared/insuranceDomain';
export { InsuranceDomain, type InsuranceDomainType };
export type { CommercialPolicies, CommercialPolicyItem } from './src/data/commercialPolicies';

export interface Citation {
  text: string;
  source: string;
  page?: number;
  section?: string;
}

export interface CoverageItem {
  name: string;
  value: string;
  description?: string;
  isPositive?: boolean;
  citations?: Citation[];
  deductible?: string;
  // Semantic matching fields
  canonicalName?: string;
  categoryId?: number | null;
  matchConfidence?: number;
  matchMethod?: 'thesaurus' | 'fuzzy' | 'embedding' | 'llm' | null;
  // Value source tracking (anti-hallucination)
  valueSource?: 'extracted' | 'calculated' | 'inferred';
  // Sublimit information (optional)
  sublimit?: string;
  // High-certainty ontology fields (Phase 4)
  rawTextSnippet?: string;
  needsHumanReview?: boolean;
  justification?: string;
  calculatedPage?: number;
  deductibleStructure?: {
    components?: Array<{
      type: string;
      value: number;
      currency?: string;
    }>;
    normalized?: {
      minAmount?: number;
      maxAmount?: number;
      percentage?: number;
      isPercentageBased?: boolean;
    };
    rawText?: string;
  };
}

export type AlertLevel = 'CRITICAL' | 'WARNING' | 'GOOD' | 'INFO';

export interface AlertItem {
  level: AlertLevel;
  title: string;
  description: string;
  clauseReference?: string;
  sourceDocument?: string;
}

export interface ScoringBreakdown {
  coverage: number;
  deductibles: number;
  exclusions: number;
  priceRatio: number;
  sublimits: number;
  warranties: number;
}

export interface QuoteAnalysis {
  id?: string;
  clientName?: string;
  insurerName: string;
  policyName: string;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  paymentTerms?: string;
  deductibles: string;
  coverages: CoverageItem[];
  alerts: AlertItem[];
  scoringBreakdown: ScoringBreakdown;
  clientAnalysis: string;
  technicalAnalysis: string;
  score: number;
  dataQualityScore?: number;
  verificationConfidence?: number;
  isRagAvailable?: boolean;
  extractionConfidence?: number;
  parseConfidence?: number;
  confidenceBreakdown?: {
    coverageCompleteness: number;
    numericParseSuccess: number;
    validationPassRate: number;
    schemaCompliance: number;
  };
  needsReview?: boolean;
  isCritical?: boolean;
  validationFlags?: Array<{
    field: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    message: string;
    code: string;
  }>;
  validationSummary?: string;
  specialConditions?: any[];
  // Advanced analysis fields (optional, backward compatible)
  clauseValidation?: ClauseValidationResult;
  deductibleAnalysis?: DeductibleAnalysis[];
  contextualRisk?: ContextualRisk;
  warrantyCompliance?: WarrantyCompliance;
  legalOpinion?: LegalOpinion[];
  // Dual extraction validation for critical coverages
  dualExtractionValidation?: Array<{
    coverageName: string;
    firstExtraction: { value: string; deductible: string; confidence: number };
    secondExtraction: { value: string; deductible: string; confidence: number };
    discrepancy: number;
    isDiscrepancy: boolean;
    recommendation: string;
  }>;
  // Quote-based audit results (independent of RAG)
  quoteAudit?: {
    deductibleRisks: Array<{
      coverageName: string;
      deductible: string;
      riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      score: number;
      recommendation: string;
    }>;
    missingCoverages: Array<{
      categoryName: string;
      categoryId: number;
      impact: 'HIGH' | 'MEDIUM';
      reason: string;
    }>;
    specialConditions: Array<{
      text: string;
      impact: 'CRITICAL' | 'WARNING' | 'INFO';
      coverageName?: string;
    }>;
    negotiationPoints: Array<{
      type: 'deductible' | 'coverage' | 'price';
      title: string;
      description: string;
      priority: 'HIGH' | 'MEDIUM' | 'LOW';
      potentialSavings?: string;
    }>;
    competitiveAdvantages: Array<{
      type: 'exclusive_coverage' | 'better_price' | 'better_deductible' | 'more_coverages';
      description: string;
    }>;
    profileRecommendations: Array<{
      profile: string;
      priorityCoverages: string[];
      recommendation: string;
      riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    }>;
    overallRiskScore: number;
    summary: string;
  };
  missingCoverages?: Array<string | { name?: string; categoryName?: string }>;
  expenses?: number;
  fees?: number;
  financialBreakdown?: {
    netPremium: number;
    expenses: number;
    subtotal: number;
    iva: number;
    totalPayable: number;
    periodicity?: string;
    currency: string;
  };
  metadata?: QuoteMetadata;
}

// --- ADVANCED ANALYSIS TYPES (INTEGRACIÓN CLAUSULADOS) ---

export interface ClauseValidationResult {
  hasClauseDocument: boolean;
  verifiedCount: number;
  phantomCount: number;
  mandatoryMissingCount: number;
  optionalMissingCount: number;
  scoreImpact: number;
  results?: Array<{
    coverageName: string;
    status: 'VERIFIED' | 'PHANTOM' | 'MANDATORY_MISSING' | 'OPTIONAL_MISSING';
    isMandatory: boolean;
    alertLevel?: 'CRITICAL' | 'WARNING' | 'INFO';
  }>;
}

export interface DeductibleAnalysis {
  coverageName?: string;
  coverage?: string;
  deductibleText?: string;
  financialExposureCOP?: number;
  smmlvEquivalent?: number;
  marketComparison?: string;
  quoteDeductible?: string;
  clauseDeductible?: string;
  insuredAmount?: number;
  deductibleAmount?: number;
  deductibleRatio?: number;
  hasCap?: boolean;
  capAmount?: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  score?: number;
  recommendation?: string;
}

export interface ContextualRisk {
  exclusions: Array<{
    exclusion: string;
    baseRiskLevel: 'HIGH' | 'MEDIUM' | 'LOW';
    contextualRiskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    explanation: string;
    mitigationSuggestions: string[];
  }>;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  hasProfile: boolean;
}

export interface WarrantyCompliance {
  totalConditions: number;
  overallRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  compliancePercentage: number;
  byType: {
    documental: { count: number; compliant: number; risk: 'LOW' | 'MEDIUM' | 'HIGH' };
    operacional: { count: number; compliant: number; risk: 'LOW' | 'MEDIUM' | 'HIGH' };
    tecnico: { count: number; compliant: number; risk: 'LOW' | 'MEDIUM' | 'HIGH' };
    financiero: { count: number; compliant: number; risk: 'LOW' | 'MEDIUM' | 'HIGH' };
  };
  highRiskConditions: Array<{
    text: string;
    type: string;
    difficulty: 'EASY' | 'MEDIUM' | 'HARD';
    complianceRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  }>;
}

export interface LegalOpinion {
  coverageName: string;
  riskScenario: string;
  clauseInterpretation: string;
  recommendation: string;
  negotiationPoints: Array<{
    point: string;
    rationale: string;
    expectedOutcome: string;
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
  }>;
  citations: Array<{
    text: string;
    section: string;
    pageNumber: number;
    documentName: string;
  }>;
  confidence: number;
}

export interface QuoteMetadata {
  insurer: string;
  cliente?: string | null;
  tipoSeguro?: string | null;
  ubicacionRiesgo?: string | null;
  anoConstruccion?: string | null;
  pisos?: string | null;
  aliado?: string | null;
  actividadOcupacion?: string | null;
  documento?: string | null;
  vigencia?: string | null;
  filename?: string | null;
}

export interface ClientInfoSummary {
  name?: string;
  nit?: string;
  activity?: string;
  activitySector?: string;
  location?: string;
  address?: string;
  city?: string;
  department?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  vigencia?: string;
  tipoSeguro?: string;
  anoConstruccion?: string | number;
  pisos?: string | number;
  seismicZone?: string;
  buildingType?: string;
}

export interface RegulatoryCheckResult {
  ruleId: string;
  title: string;
  legalBasis: string;
  status: 'COMPLIANT' | 'WARNING' | 'NON_COMPLIANT';
  details: string;
}

export interface InsurerCommercialConditions {
  validezOferta?: string;
  formaPago?: string;
  inspeccionPrevia?: string;
  requisitosEmision?: string;
  otrasCondiciones?: string;
  [key: string]: string | undefined;
}

export type CumplimientoProcessStage = 'AUTO' | 'LICITACION' | 'CONTRATO' | 'OTROSI';

export interface CumplimientoGoverningGap {
  coverageName: string;
  requiredPercentage?: string | null;
  requiredAmount?: string | null;
  requiredValidity?: string | null;
  status: 'COMPLIANT' | 'PARTIAL_GAP' | 'MISSING';
  quotedValue?: string | null;
  notes: string;
}

export interface GoverningDocumentAudit {
  documentName: string;
  stage: CumplimientoProcessStage;
  legalRegime?: string | null;
  processOrContractNumber?: string | null;
  entityName?: string | null;
  contractorName?: string | null;
  contractOrBudgetValue?: number | null;
  contractDuration?: string | null;
  requiredCoverages: Array<{
    name: string;
    percentageOfContract?: string | null;
    minimumAmount?: number | null;
    validityRule?: string | null;
  }>;
  perInsurerStatus: Record<
    string,
    {
      compliantCount: number;
      totalRequired: number;
      gaps: CumplimientoGoverningGap[];
    }
  >;
}

export interface ComparisonReport {
  id?: string;
  quotes: QuoteAnalysis[];
  recommendation: string;
  marketAnalysis: string;
  deductibleComparison: {
    insurer: string;
    deductibleText: string;
  }[];
  matrix?: MatrixRow[]; // Synced backend rows
  quoteMetadata?: QuoteMetadata[]; // Extracted risk details
  commercialConditions?: Record<string, InsurerCommercialConditions>; // Extracted/edited commercial conditions per insurer
  schemaVersion?: 1 | 2 | 3; // 3 = renewal (v2 + baseline + analytics), 2 = V2 granular, 1/missing = legacy V1
  /** Renewal mode only (schemaVersion 3): incumbent baseline + per-candidate analytics. */
  baseline?: RenewalBaseline;
  renewalAnalytics?: CandidateRenewalAnalytics[];
  domain?: string;
  cumplimientoStage?: CumplimientoProcessStage;
  governingAudit?: GoverningDocumentAudit;
  clientInfo?: ClientInfoSummary;
  regulatoryBacking?: {
    domain: string;
    displayName: string;
    tagline: string;
    source?: string;
    primaryLaws: Array<{ code: string; title: string; summary: string }>;
    thesaurusHighlights: string[];
    perQuoteCompliance?: Record<string, RegulatoryCheckResult[]>;
  };
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
  isThinking?: boolean;
  citations?: ChatCitation[];
  source?: 'rag' | 'ontology' | 'fallback' | 'direct';
}

export interface ChatCitation {
  id: string;
  insurerName: string;
  content: string;
  pageNumber: number;
  similarityScore: number;
}

export interface Evidence {
  id: string;
  documentId: string;
  insurerName: string;
  sectionType: string;
  content: string;
  pageNumber: number;
  similarityScore: number;
}

export interface EnrichedAlert {
  title: string;
  description: string;
  level: AlertLevel;
  insurerName: string;
  evidence: Evidence[];
  analysisType: 'rag_enriched' | 'quote_based';
  businessContext?: string;
}

export interface CrossInsurerRisk {
  riskTitle: string;
  riskDescription: string;
  affectedInsurers: string[];
  severity: AlertLevel;
}

export enum AppStatus {
  IDLE = 'IDLE',
  ANALYZING = 'ANALYZING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR',
}

// --- NEW TYPES FOR AUTH & DASHBOARD ---

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  role: 'TECHNICAL' | 'ADMIN' | UserRole;
  allyId?: string;
  allyName?: string;
  agencyName?: string;
  defaultDomain?: InsuranceDomain | string;
  phone?: string;
  avatarUrl?: string;
  intermediaryName?: string;
  registrationNumber?: string;
  address?: string;
  city?: string;
  logoUrl?: string;
  password?: string; // Stored locally
  commercialPolicies?: import('./src/data/commercialPolicies').CommercialPolicies;
  agentDetails?: {
    phone: string;
    field: string; // Ramo
    bio?: string;
    registrationNumber?: string;
    address?: string;
    city?: string;
    logoUrl?: string;
  };
}

export interface Client {
  id: string;
  name: string; // Razón Social o Nombre del Edificio/Conjunto
  nit: string; // Identificación Tributaria
  contactPerson?: string;
  email?: string;
  phone?: string;
  industry?: string;
  // Georeferencing & Extended Copropiedad fields
  address?: string;
  city?: string;
  department?: string;
  latitude?: number;
  longitude?: number;
  seismicZone?: 'Alta' | 'Intermedia' | 'Baja';
  buildingType?: 'Residencial' | 'Comercial' | 'Mixta';
  towersCount?: number;
  unitsCount?: number;
  floorsCount?: number;
  constructionYear?: number;
  hasElevators?: boolean;
  hasPowerPlant?: boolean;
  // Domain-specific Rich Attributes (enrichment for AI analysis)
  domainDetails?: {
    commercialAssetsValue?: number;
    employeeCount?: number;
    activitySector?: string;
    fireProtectionSystem?: string;
    securityGuard247?: boolean;
    constructionType?: string;
    transitCargoType?: string;
    maxDispatchValue?: number;
    frequentRoutes?: string;
    machineryReplacementValue?: number;
    hasPreventiveMaintenance?: boolean;
  };
}

export type QuoteStatus = 'DRAFT' | 'SENT' | 'SOLD' | 'LOST';

export interface HistoryEntry {
  id: string;
  userId?: string; // Owner of the record
  clientId?: string;
  date: string;
  clientName: string;
  insurers: string[];
  bestOption: string;
  premiumValue: number;
  status: QuoteStatus;
  fullReport?: ComparisonReport; // Added to allow reviewing
}

export interface DashboardStats {
  totalQuotes: number;
  conversionRate: number; // Percentage
  totalPremiumSold: number;
  activeProspects: number;
  monthName: string; // Context for the stats
}

// Clause Library Types
export interface ClauseSections {
  exclusiones?: string;
  deducibles?: string;
  garantias?: string;
}

export interface ClauseDocument {
  id: string;
  aseguradora: string;
  producto: string;
  version: string;
  hash: string;
  textoCompleto: string;
  secciones: ClauseSections;
  tokensEstimados: number;
  fechaCreacion: string;
  fechaActualizacion: string;
  activo: boolean;
}

export interface ClauseSummary {
  id: string;
  aseguradora: string;
  producto: string;
  version: string;
  tokensEstimados: number;
  tieneSecciones: boolean;
  fechaActualizacion: string;
}

export interface InsurerSummary {
  aseguradora: string;
  count: number;
}

// --- MATRIX COMPARISON TYPES ---

export type MatrixRowType = 'header' | 'data' | 'spacer';

export interface MatrixCell {
  value: string;
  isExcluded: boolean;
  isWinner: boolean;
  notes?: string;
  pageNumber?: number;
  confidence?: number;
  rawTextSnippet?: string;
  needsHumanReview?: boolean;
  calculatedPage?: number;
  justification?: string;
  canonicalName?: string;
  matchMethod?: 'thesaurus' | 'fuzzy' | 'embedding' | 'llm' | null;
  rawName?: string;
  /** Renewal mode (schemaVersion 3): this cell belongs to the baseline column. */
  isBaseline?: boolean;
  /** Cumplimiento mode: this cell belongs to the governing document reference column (Pliego / Contrato). */
  isGoverningReference?: boolean;
}

export interface MatrixRow {
  type: MatrixRowType;
  id: string;
  label: string;
  sectionId: number;
  cells: MatrixCell[];
  /** Cumplimiento mode: row includes a leading governing document reference cell. */
  isGoverningReference?: boolean;
}

// --- RBAC & EXECUTIVE ANALYTICS TYPES ---

export type UserRole = 'super_admin' | 'ally_admin' | 'ally_technical';

export interface Ally {
  id: string;
  name: string;
  nit?: string;
  contact_email?: string;
  phone?: string;
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  logoUrl?: string;
  settings?: {
    commercial_policies?: import('./src/data/commercialPolicies').CommercialPolicies;
    logo_url?: string;
    logoUrl?: string;
    [key: string]: unknown;
  };
  commercialPolicies?: import('./src/data/commercialPolicies').CommercialPolicies;
  createdAt?: string;
}

export interface ExtendedUserProfile extends Omit<UserProfile, 'role'> {
  role: UserRole;
  allyId?: string;
  allyName?: string;
  agencyName?: string;
  defaultDomain?: InsuranceDomain | string;
  phone?: string;
}

export interface AnalystPerformance {
  analystId: string;
  analystName: string;
  totalComparisons: number;
  soldCount: number;
  conversionRate: number;
  totalPremium: number;
  avgTimeMinutes: number;
  topDomain: string;
}

export interface ExecutiveAnalyticsData {
  role: UserRole;
  allyId?: string;
  allyName?: string;
  agencyName?: string;
  defaultDomain?: InsuranceDomain | string;
  phone?: string;
  totalComparisons: number;
  soldCount: number;
  conversionRate: number;
  totalPremium: number;
  activeProspects: number;
  avgProcessTimeMinutes: number;
  domainDistribution: Array<{
    domainId: string;
    domainName: string;
    count: number;
    percentage: number;
  }>;
  insurerDistribution: Array<{ insurerName: string; count: number; percentage: number }>;
  analystPerformance?: AnalystPerformance[];
  aiBenchmarks?: {
    overallAccuracy: number;
    thesaurusExactRate: number;
    fuzzyMatchRate: number;
    embeddingMatchRate: number;
    avgApiLatencyMs: number;
    totalInputTokens?: number;
    totalOutputTokens?: number;
    avgCostPerComparisonUSD?: number;
    avgCostPerComparisonCOP?: number;
    totalEstimatedCostUSD?: number;
    allyTokenBreakdown?: Array<{
      allyName: string;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUSD: number;
    }>;
  };
  daasMetrics?: {
    totalSnapshots: number;
    activeDomains: number;
    activeInsurers: number;
    monthlyIngestionRate: number;
    avgMarketScore: number;
  };
  marketBenchmark?: {
    domain: string;
    sampleSize: number;
    avgPremiumAnnual: number;
    medianPremiumAnnual: number;
    percentile25: number;
    percentile75: number;
    topInsurers: Array<{
      insurerName: string;
      quoteCount: number;
      avgPrice: number;
    }>;
    calculatedAt?: string;
  };
  isSimulated?: boolean;
}

// --- RENEWAL PORTFOLIO (renovacion-polizas) ---
// Mirrors the backend portfolio API (PR-2/PR-4). Ownership is always derived
// from the session server-side; these shapes never carry userId.

export interface PortfolioClient {
  id: string;
  name: string;
  tax_id?: string | null;
  contact?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export type PolicyProvenance = 'analysis' | 'incumbent_pdf' | 'manual';

export interface PortfolioPolicy {
  id: string;
  client_id: string;
  ramo: string;
  insurer: string;
  policy_number?: string | null;
  premium?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  provenance?: PolicyProvenance;
  coverages?: unknown[] | null;
  deductibles?: unknown[] | null;
  source_analysis_id?: string | null;
  ramo_details?: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export type RenewalState = 'detected' | 'notified' | 'in_review' | 'quoted' | 'closed';

export type RenewalOutcome = 'renewed_same_insurer' | 'renewed_competitor' | 'lost';

export interface PortfolioRenewal {
  id: string;
  policy_id: string;
  cycle_start: string;
  state: RenewalState;
  outcome?: RenewalOutcome | null;
  final_premium?: number | null;
  loss_reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RenewalEvent {
  id: string;
  renewal_id: string;
  from_state: RenewalState | null;
  to_state: RenewalState;
  actor_id?: string | null;
  payload?: Record<string, unknown>;
  created_at: string;
}

export interface RenewalTransitionInput {
  to: RenewalState;
  outcome?: RenewalOutcome;
  final_premium?: number;
  loss_reason?: string;
}

export interface CampaignConfig {
  windows: number[];
  enabled: boolean;
}

// --- RENEWAL COMPARISON (schemaVersion 3) ---
// v3 = v2 + baseline column (MatrixCell.isBaseline) + renewalAnalytics block.
// Present ONLY on renewal analyses; NEW-mode reports never carry these (XC-3).

/** Analysis discriminator (R5.1). Absent/omitted behaves as 'new' (XC-3). */
export type AnalysisMode = 'new' | 'renewal';

/** Links a renewal-mode analysis to its portfolio rows (R5.4). */
export interface RenewalAnalysisContext {
  policyId: string;
  renewalId: string;
}

export interface RenewalBaselineCoverage {
  name: string;
  value: string | null;
  deductible: string | null;
}

export interface RenewalBaseline {
  insurerName: string;
  priceAnnual: number | null;
  coverages: RenewalBaselineCoverage[];
}

export interface RenewalGapAnalysis {
  coveragesLost: string[];
  coveragesGained: string[];
  deductibleWorsening: string[];
  newExclusions: string[];
}

export interface RenewalPremiumDelta {
  absolute: number | null;
  percentage: number | null;
  direction: 'increase' | 'decrease' | 'equal' | 'unknown';
}

export interface CandidateRenewalAnalytics {
  insurer: string;
  gaps: RenewalGapAnalysis;
  premiumDelta: RenewalPremiumDelta;
  friction: string[];
}

// --- CUMPLIMIENTO PRE-POLICY (SLIP), CHECKLIST & CASE PERSISTENCE ---

export type CumplimientoCaseType = 'LICITACION' | 'CONTRATO' | 'OTROSI';

export type CumplimientoCaseStatus =
  | 'DRAFT'
  | 'READY_TO_QUOTE'
  | 'QUOTED'
  | 'VALIDATED'
  | 'ISSUED'
  | 'MODIFICATION_PENDING'
  | 'CLOSED';

export type CumplimientoLegalRegime = 'ESTATAL_LEY_80' | 'PARTICULAR' | 'REGIMEN_ESPECIAL';

export type CumplimientoContractType =
  | 'PRESTACION_SERVICIOS'
  | 'OBRA'
  | 'SUMINISTRO'
  | 'ORDEN_DE_COMPRA'
  | 'ORDEN_DE_SERVICIO'
  | 'CONVENIO'
  | 'LICITACION'
  | 'OTRO';

export type CumplimientoPersonType = 'NATURAL' | 'JURIDICA' | 'CONSORCIO' | 'UNION_TEMPORAL';

export type CumplimientoDurationUnit = 'DIAS_HABILES' | 'DIAS_CALENDARIO' | 'MESES' | 'ANIOS';

export type CumplimientoDisplayCurrency = 'COP' | 'USD' | 'BOTH';

export type CumplimientoCoveragePhase = 'PRECONTRACTUAL' | 'CONTRACTUAL' | 'POST_CONTRACTUAL';

export interface CumplimientoConsortiumMember {
  name: string;
  nit: string;
  participationPercent: number;
}

export interface CumplimientoRequiredCoverageItem {
  id: string;
  name: string;
  canonicalName?: string | null;
  phase?: CumplimientoCoveragePhase | null;
  percentageOfContract?: string | null;
  percentageNumeric?: number | null;
  minimumAmount?: number | null;
  baseValidity?: string | null;
  additionalValidity?: string | null;
  additionalTermValue?: number | null;
  additionalTermUnit?: CumplimientoDurationUnit | null;
  validityRule?: string | null;
  estimatedStartDate?: string | null;
  estimatedEndDate?: string | null;
  isMandatory: boolean;
  notes?: string | null;
  rawTextSnippet?: string | null;
  pageNumber?: number | null;
}

export interface CumplimientoRceAdditionalCoverage {
  code: string;
  label: string;
  included: boolean;
  sublimitSmmlv?: number | null;
  sublimitCop?: number | null;
  notes?: string | null;
}

export interface CumplimientoRceRequirement {
  required: boolean;
  basicPloIncluded?: boolean;
  amountDescription?: string | null;
  amountCop?: number | null;
  amountSmmlv?: number | null;
  suggestedMinSmmlv?: number | null;
  subcoverages: string[];
  additionalCoverages?: CumplimientoRceAdditionalCoverage[];
  maxDeductibleRule?: string | null;
  validityRule?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

export interface CumplimientoModificationDetails {
  modificationType: 'ADICION' | 'PRORROGA' | 'ACLARACION' | 'SUSPENSION' | 'CESION';
  basePolicyNumber?: string | null;
  addedValue?: number | null;
  newTotalContractValue?: number | null;
  newEndDate?: string | null;
  extensionTerm?: string | null;
  justification?: string | null;
}

export interface CumplimientoDecreto1082Alert {
  id: string;
  ruleCode: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  coverageName?: string | null;
  message: string;
  recommendation?: string | null;
}

export interface CumplimientoPrepolicyData {
  caseType: CumplimientoCaseType;
  legalRegime: CumplimientoLegalRegime;
  contractType: CumplimientoContractType;
  contractNumber: string;
  secopProcessNumber?: string | null;
  objectDescription: string;
  contractValue: number | null;
  includesIva?: boolean | null;
  advancePaymentPercent?: number | null;
  advancePaymentAmount?: number | null;
  contractDuration: string;
  durationValue?: number | null;
  durationUnit?: CumplimientoDurationUnit | null;
  includeSaturdays?: boolean;
  contractSignatureDate?: string | null;
  contractStartDate?: string | null;
  contractStartDateSource?: 'CONTRATO' | 'FIRMA' | 'HOY';
  contractEndDate?: string | null;
  displayCurrency?: CumplimientoDisplayCurrency;
  trmValue?: number | null;
  trmDate?: string | null;
  smmlvValue?: number;
  liquidationTerm?: string | null;
  paymentTerms?: string | null;
  penalClause?: string | null;
  finesClause?: string | null;
  contractor: {
    name: string;
    nit: string;
    personType: CumplimientoPersonType;
    address?: string | null;
    phone?: string | null;
    city?: string | null;
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    ciiuCode?: string | null;
    consortiumMembers?: CumplimientoConsortiumMember[];
  };
  beneficiary: {
    name: string;
    nit: string;
    address?: string | null;
    phone?: string | null;
    city?: string | null;
  };
  requiredCoverages: CumplimientoRequiredCoverageItem[];
  rceRequirement?: CumplimientoRceRequirement;
  modificationDetails?: CumplimientoModificationDetails | null;
  decreto1082Alerts: CumplimientoDecreto1082Alert[];
  extractionWarnings?: string[];
  specialObservations?: string | null;
}

export type CumplimientoChecklistStatus = 'pending' | 'received' | 'verified' | 'na';

export interface CumplimientoChecklistItem {
  id: string;
  code: string;
  category: 'BASE' | 'JURIDICA' | 'NATURAL' | 'CONSORCIO' | 'SARLAFT' | 'POST_EMISION';
  label: string;
  required: boolean;
  status: CumplimientoChecklistStatus;
  issueDate?: string | null;
  maxAgeDays?: number | null;
  expiryWarning?: string | null;
  notes?: string | null;
}

export interface CumplimientoFieldCheck {
  fieldKey: string;
  fieldLabel: string;
  block: 'PARTES' | 'CONTRATO' | 'AMPAROS' | 'RCE' | 'CLAUSULADO';
  expectedValue: string;
  foundValue: string;
  status: 'MATCH' | 'MISMATCH' | 'MISSING' | 'REVIEW';
  severity: 'INFO' | 'WARNING' | 'BLOCKING';
  insurerName?: string | null;
  detail?: string | null;
}

export interface CumplimientoQuoteEconomicRow {
  insurerName: string;
  fileName: string;
  premiumAnnual: number | null;
  ratePercent: number | null;
  minimumPremiumApplied?: boolean | null;
  paymentTerms?: string | null;
  counterGuarantee?: string | null;
  blockingGapsCount: number;
  reviewCount: number;
  overallStatus: 'COMPLIANT' | 'PARTIAL_GAP' | 'REJECTED_RISK';
}

export type CumplimientoValidationTarget = 'COTIZACION' | 'BORRADOR_POLIZA' | 'ANEXO_MODIFICACION';

export interface CumplimientoValidationRecord {
  id: string;
  validatedAt: string;
  validationTarget: CumplimientoValidationTarget;
  quoteFileNames: string[];
  clauseIdsUsed: string[];
  overallStatus: 'COMPLIANT' | 'PARTIAL_GAP' | 'REJECTED_RISK';
  summary: string;
  fieldChecks: CumplimientoFieldCheck[];
  economicComparison: CumplimientoQuoteEconomicRow[];
  correctionMessage: string;
}

export interface CumplimientoCase {
  id: string;
  user_id: string;
  org_id: string | null;
  client_id: string | null;
  parent_case_id: string | null;
  policy_id: string | null;
  case_type: CumplimientoCaseType;
  status: CumplimientoCaseStatus;
  title: string;
  legal_regime: CumplimientoLegalRegime | null;
  contract_type: string | null;
  contract_number: string | null;
  contractor_name: string | null;
  contractor_nit: string | null;
  entity_name: string | null;
  entity_nit: string | null;
  contract_value: number | null;
  governing_document_names: string[];
  prepolicy_data: CumplimientoPrepolicyData;
  checklist_data: CumplimientoChecklistItem[];
  validation_history: CumplimientoValidationRecord[];
  created_at: string;
  updated_at: string;
}
