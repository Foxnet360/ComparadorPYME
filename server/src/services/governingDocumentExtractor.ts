import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { env } from '../config/env';
import logger from '../config/logger';
import { getGenAI } from './geminiClient';
import { parseJsonWithRepair } from './jsonRepair';
import { pdfExtractor } from './pdfExtractor';
import { ParsedQuote } from './quoteParser';
import { sanitizeForPostgres } from '../utils/stringUtils';
import { extractTextFromDocx } from '../utils/docxExtractor';
import {
  COLOMBIA_SMMLV_2026,
  addContractTerm,
  resolveContractStartDate,
} from '../utils/colombianCalendar';
import { evaluateDecreto1082Rules } from './cumplimientoAuditService';
import type { CumplimientoProcessStage } from '../types';
import type {
  CumplimientoCaseType,
  CumplimientoPrepolicyData,
  CumplimientoRequiredCoverageItem,
} from '../types/cumplimientoCase';
import {
  type GoverningRequiredCoverage,
  type GoverningDocumentSpec,
  DEFAULT_RCE_ADDITIONAL_COVERAGES,
  normalizeStage,
  extractNumericPercentage,
  buildGoverningReferenceQuote,
  auditQuotesAgainstGoverningSpec,
  resolveCumplimientoStage,
  applyCumplimientoPostProcessing,
  normalizeCaseType,
  normalizeLegalRegime,
  normalizeContractType,
  normalizePersonType,
  normalizeDurationUnit,
  inferCoveragePhase,
  ensureQualityContractualAndPostSplit,
  buildNormalizedRce,
  boundDocumentText,
  parsePositiveCopField,
  normalizeIsoDateString,
  extractDurationValueFromText,
  extractCopFromSnippet,
} from './governingDocumentHelpers';

export type { GoverningRequiredCoverage, GoverningDocumentSpec };
export {
  DEFAULT_RCE_ADDITIONAL_COVERAGES,
  buildGoverningReferenceQuote,
  auditQuotesAgainstGoverningSpec,
  resolveCumplimientoStage,
  applyCumplimientoPostProcessing,
};

const GOVERNING_DOC_SCHEMA = {
  type: Type.OBJECT,
  description:
    'Exigencias de garantías extraídas de un Pliego de Condiciones, Minuta de Contrato u Otrosí',
  properties: {
    detectedStage: {
      type: Type.STRING,
      description: 'LICITACION | CONTRATO | OTROSI',
    },
    legalRegime: {
      type: Type.STRING,
      description: 'ESTATAL_LEY_80 | PARTICULAR | REGIMEN_ESPECIAL',
      nullable: true,
    },
    processOrContractNumber: { type: Type.STRING, nullable: true },
    entityName: { type: Type.STRING, nullable: true },
    contractorName: { type: Type.STRING, nullable: true },
    contractOrBudgetValue: { type: Type.NUMBER, nullable: true },
    contractDuration: { type: Type.STRING, nullable: true },
    requiredCoverages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Nombre del amparo exigido' },
          canonicalName: { type: Type.STRING, nullable: true },
          percentageOfContract: {
            type: Type.STRING,
            description: 'Ej: 10%, 20%, 100% del anticipo, 5%, 200 SMMLV',
            nullable: true,
          },
          minimumAmount: {
            type: Type.NUMBER,
            description: 'Monto mínimo calculado o explícito en COP si aplica',
            nullable: true,
          },
          validityRule: {
            type: Type.STRING,
            description:
              'Vigencia exigida (ej: Plazo + 3 años, 5 años desde recibo final, 120 días desde cierre)',
            nullable: true,
          },
          isMandatory: { type: Type.BOOLEAN, nullable: true },
          notes: { type: Type.STRING, nullable: true },
          rawTextSnippet: { type: Type.STRING, nullable: true },
          pageNumber: { type: Type.NUMBER, nullable: true },
        },
        required: ['name'],
      },
    },
  },
  required: ['detectedStage', 'requiredCoverages'],
};

/**
 * Extract contractual guarantee requirements from one or more Governing Documents
 * (Pliego de Condiciones, Minuta de Contrato, Otrosí) using native PDF text + Gemini.
 */
export async function extractGoverningRequirements(
  pdfPaths: string[],
  requestedStage: CumplimientoProcessStage = 'AUTO'
): Promise<GoverningDocumentSpec> {
  const docNames = pdfPaths.map((p) => path.basename(p)).join(', ') || 'Documento Rector';
  const combinedTexts: string[] = [];

  for (const pdfPath of pdfPaths) {
    if (!fs.existsSync(pdfPath)) continue;
    try {
      const extracted = await pdfExtractor.extractTextFromPdf(pdfPath);
      if (extracted?.text) {
        combinedTexts.push(extracted.text.slice(0, 45000));
      }
    } catch {
      // Non-fatal: continue with other files or return fallback skeleton
    }
  }

  const fallbackSpec: GoverningDocumentSpec = {
    documentName: docNames,
    stage: requestedStage,
    requiredCoverages: [],
  };

  if (combinedTexts.length === 0) {
    return fallbackSpec;
  }

  try {
    const ai = getGenAI();
    const stageHint =
      requestedStage !== 'AUTO'
        ? `Etapa indicada por el analista: ${requestedStage}.`
        : 'Detecta automáticamente si el documento es LICITACION (Pliego), CONTRATO (Minuta) u OTROSI.';

    const prompt = `Eres un auditor jurídico especialista en Contratación Estatal (Ley 80/1993, Decreto 1082/2015) y Contratación Privada en Colombia.
Analiza el siguiente DOCUMENTO RECTOR (Pliego de Condiciones, Minuta de Contrato u Otrosí) y extrae EXCLUSIVAMENTE las exigencias de pólizas, garantías, porcentajes, cuantías y vigencias solicitadas al proponente/contratista.

${stageHint}

REGLAS ESTRICTAS:
1. En "requiredCoverages" lista cada amparo exigido por el documento (ej: Seriedad de la Oferta, Cumplimiento del Contrato, Buen Manejo y Correcta Inversión del Anticipo, Pago de Salarios y Prestaciones Sociales, Estabilidad y Calidad de la Obra, Calidad del Bien o Servicio, Responsabilidad Civil Extracontractual Derivada).
2. Registra el porcentaje exacto exigido ("percentageOfContract", ej. "10%", "20%", "100% del anticipo", "5%", o "200 SMMLV").
3. Si el documento indica el presupuesto oficial o valor total del contrato ("contractOrBudgetValue"), calcula o extrae el monto mínimo en COP ("minimumAmount") para cada amparo porcentual.
4. Extrae la vigencia exigida exacta en "validityRule" (ej: "120 días desde el cierre", "Plazo de ejecución + 6 meses liquidación", "Plazo de ejecución + 3 años", "5 años desde acta de recibo final").
5. No inventes requisitos que no estén en el texto.

TEXTO DEL DOCUMENTO RECTOR:
${combinedTexts.join('\n\n--- SIGUIENTE DOCUMENTO ---\n\n').slice(0, 60000)}`;

    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: [{ text: prompt }],
      config: {
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: GOVERNING_DOC_SCHEMA as unknown,
      },
    });

    const parsed = parseJsonWithRepair(response.text || '');
    if (!parsed.success || !parsed.data || typeof parsed.data !== 'object') {
      return fallbackSpec;
    }

    const data = parsed.data as Record<string, unknown>;
    const rawCoverages = Array.isArray(data.requiredCoverages) ? data.requiredCoverages : [];

    return {
      documentName: docNames,
      stage:
        requestedStage !== 'AUTO'
          ? requestedStage
          : normalizeStage(data.detectedStage as string | undefined, 'AUTO'),
      legalRegime: typeof data.legalRegime === 'string' ? data.legalRegime : null,
      processOrContractNumber:
        typeof data.processOrContractNumber === 'string' ? data.processOrContractNumber : null,
      entityName: typeof data.entityName === 'string' ? data.entityName : null,
      contractorName: typeof data.contractorName === 'string' ? data.contractorName : null,
      contractOrBudgetValue:
        typeof data.contractOrBudgetValue === 'number' ? data.contractOrBudgetValue : null,
      contractDuration: typeof data.contractDuration === 'string' ? data.contractDuration : null,
      requiredCoverages: rawCoverages
        .filter(
          (c): c is Record<string, unknown> =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof (c as { name?: unknown }).name === 'string' &&
            (c as { name: string }).name.trim().length > 0
        )
        .map((c) => ({
          name: String(c.name).trim(),
          canonicalName: typeof c.canonicalName === 'string' ? c.canonicalName : null,
          percentageOfContract:
            typeof c.percentageOfContract === 'string' ? c.percentageOfContract : null,
          minimumAmount: typeof c.minimumAmount === 'number' ? c.minimumAmount : null,
          validityRule: typeof c.validityRule === 'string' ? c.validityRule : null,
          isMandatory: c.isMandatory !== false,
          notes: typeof c.notes === 'string' ? c.notes : null,
          rawTextSnippet: typeof c.rawTextSnippet === 'string' ? c.rawTextSnippet : null,
          pageNumber: typeof c.pageNumber === 'number' ? c.pageNumber : null,
        })),
    };
  } catch {
    return fallbackSpec;
  }
}

export async function prepareGoverningReferenceContext(
  governingFiles: Array<{ path?: string }>,
  requestedStage: CumplimientoProcessStage
): Promise<{ spec?: GoverningDocumentSpec; referenceQuote?: ParsedQuote }> {
  const govPaths = governingFiles
    .map((f) => f.path)
    .filter((p): p is string => Boolean(p && fs.existsSync(p)));
  if (govPaths.length === 0) return {};

  const spec = await extractGoverningRequirements(govPaths, requestedStage);
  const referenceQuote =
    spec.requiredCoverages.length > 0 ? buildGoverningReferenceQuote(spec) : undefined;
  return { spec, referenceQuote };
}

export async function buildCumplimientoContext(
  domain: string,
  governingFiles: Array<{ path?: string }>,
  rawStage: unknown
): Promise<{
  cumplimientoStage: CumplimientoProcessStage;
  governingSpec?: GoverningDocumentSpec;
  governingReferenceQuote?: ParsedQuote;
}> {
  const cumplimientoStage = resolveCumplimientoStage(rawStage);
  if (domain !== 'cumplimiento' || governingFiles.length === 0) {
    return { cumplimientoStage };
  }
  const { spec, referenceQuote } = await prepareGoverningReferenceContext(
    governingFiles,
    cumplimientoStage
  );
  return {
    cumplimientoStage,
    governingSpec: spec,
    governingReferenceQuote: referenceQuote,
  };
}

const PREPOLICY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    caseType: { type: Type.STRING, description: 'LICITACION | CONTRATO | OTROSI' },
    legalRegime: {
      type: Type.STRING,
      description: 'ESTATAL_LEY_80 | PARTICULAR | REGIMEN_ESPECIAL',
    },
    contractType: {
      type: Type.STRING,
      description:
        'PRESTACION_SERVICIOS | OBRA | SUMINISTRO | ORDEN_DE_COMPRA | ORDEN_DE_SERVICIO | CONVENIO | LICITACION | OTRO',
    },
    contractNumber: { type: Type.STRING, nullable: true },
    secopProcessNumber: { type: Type.STRING, nullable: true },
    objectDescription: { type: Type.STRING, nullable: true },
    contractValue: { type: Type.NUMBER, nullable: true },
    includesIva: { type: Type.BOOLEAN, nullable: true },
    advancePaymentPercent: { type: Type.NUMBER, nullable: true },
    advancePaymentAmount: { type: Type.NUMBER, nullable: true },
    contractDuration: { type: Type.STRING, nullable: true },
    durationValue: { type: Type.NUMBER, nullable: true },
    durationUnit: {
      type: Type.STRING,
      description: 'DIAS_HABILES | DIAS_CALENDARIO | MESES | ANIOS',
      nullable: true,
    },
    contractSignatureDate: {
      type: Type.STRING,
      description: 'Fecha de firma YYYY-MM-DD si aparece en el documento',
      nullable: true,
    },
    contractStartDate: { type: Type.STRING, description: 'YYYY-MM-DD', nullable: true },
    contractEndDate: { type: Type.STRING, description: 'YYYY-MM-DD', nullable: true },
    liquidationTerm: { type: Type.STRING, nullable: true },
    paymentTerms: { type: Type.STRING, nullable: true },
    penalClause: { type: Type.STRING, nullable: true },
    finesClause: { type: Type.STRING, nullable: true },
    contractor: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, nullable: true },
        nit: { type: Type.STRING, nullable: true },
        personType: { type: Type.STRING, nullable: true },
        address: { type: Type.STRING, nullable: true },
        phone: { type: Type.STRING, nullable: true },
        city: { type: Type.STRING, nullable: true },
        contactName: { type: Type.STRING, nullable: true },
        contactEmail: { type: Type.STRING, nullable: true },
        contactPhone: { type: Type.STRING, nullable: true },
        ciiuCode: { type: Type.STRING, nullable: true },
        consortiumMembers: {
          type: Type.ARRAY,
          nullable: true,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              nit: { type: Type.STRING },
              participationPercent: { type: Type.NUMBER },
            },
            required: ['name'],
          },
        },
      },
      required: ['name', 'nit', 'personType'],
    },
    beneficiary: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, nullable: true },
        nit: { type: Type.STRING, nullable: true },
        address: { type: Type.STRING, nullable: true },
        phone: { type: Type.STRING, nullable: true },
        city: { type: Type.STRING, nullable: true },
      },
      required: ['name', 'nit'],
    },
    requiredCoverages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          canonicalName: { type: Type.STRING, nullable: true },
          phase: {
            type: Type.STRING,
            description: 'PRECONTRACTUAL | CONTRACTUAL | POST_CONTRACTUAL',
            nullable: true,
          },
          percentageOfContract: { type: Type.STRING, nullable: true },
          minimumAmount: { type: Type.NUMBER, nullable: true },
          baseValidity: { type: Type.STRING, nullable: true },
          additionalValidity: { type: Type.STRING, nullable: true },
          additionalTermValue: { type: Type.NUMBER, nullable: true },
          additionalTermUnit: {
            type: Type.STRING,
            description: 'DIAS_HABILES | DIAS_CALENDARIO | MESES | ANIOS',
            nullable: true,
          },
          validityRule: { type: Type.STRING, nullable: true },
          estimatedStartDate: { type: Type.STRING, nullable: true },
          estimatedEndDate: { type: Type.STRING, nullable: true },
          isMandatory: { type: Type.BOOLEAN, nullable: true },
          notes: { type: Type.STRING, nullable: true },
          rawTextSnippet: { type: Type.STRING, nullable: true },
          pageNumber: { type: Type.NUMBER, nullable: true },
        },
        required: ['name'],
      },
    },
    rceRequirement: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        required: { type: Type.BOOLEAN },
        basicPloIncluded: { type: Type.BOOLEAN, nullable: true },
        amountDescription: { type: Type.STRING, nullable: true },
        amountCop: { type: Type.NUMBER, nullable: true },
        amountSmmlv: { type: Type.NUMBER, nullable: true },
        subcoverages: { type: Type.ARRAY, items: { type: Type.STRING }, nullable: true },
        additionalCoverages: {
          type: Type.ARRAY,
          nullable: true,
          items: {
            type: Type.OBJECT,
            properties: {
              code: { type: Type.STRING },
              label: { type: Type.STRING },
              included: { type: Type.BOOLEAN },
              sublimitSmmlv: { type: Type.NUMBER, nullable: true },
              notes: { type: Type.STRING, nullable: true },
            },
            required: ['code', 'included'],
          },
        },
        maxDeductibleRule: { type: Type.STRING, nullable: true },
        validityRule: { type: Type.STRING, nullable: true },
      },
    },
    modificationDetails: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        modificationType: { type: Type.STRING },
        basePolicyNumber: { type: Type.STRING, nullable: true },
        addedValue: { type: Type.NUMBER, nullable: true },
        newTotalContractValue: { type: Type.NUMBER, nullable: true },
        newEndDate: { type: Type.STRING, nullable: true },
        extensionTerm: { type: Type.STRING, nullable: true },
        justification: { type: Type.STRING, nullable: true },
      },
    },
    specialObservations: { type: Type.STRING, nullable: true },
  },
  required: [
    'caseType',
    'legalRegime',
    'contractType',
    'contractNumber',
    'objectDescription',
    'contractValue',
    'contractDuration',
    'contractor',
    'beneficiary',
    'requiredCoverages',
  ],
};

/**
 * Extracts a full editable Pre-policy (Slip) structure from one or more Governing Documents
 * (Contrato, Pliego de Condiciones, Minuta, Orden de Compra/Servicio, or Otrosí).
 */
export async function extractPrepolicyFromDocuments(
  files: Array<{ path: string; originalname: string }>,
  requestedType: CumplimientoCaseType = 'CONTRATO',
  parentPrepolicy?: CumplimientoPrepolicyData | null
): Promise<CumplimientoPrepolicyData> {
  const texts: string[] = [];
  const multimodalPdfParts: Array<{ inlineData: { mimeType: 'application/pdf'; data: string } }> =
    [];
  const extractionWarnings: string[] = [];

  for (const file of files) {
    const ext = path.extname(file.originalname || file.path || '').toLowerCase();
    try {
      if (ext === '.docx') {
        const docxRes = await extractTextFromDocx(file.path);
        if (docxRes.text) {
          texts.push(
            `=== DOCUMENTO: ${file.originalname} ===\n${sanitizeForPostgres(docxRes.text)}`
          );
        } else {
          extractionWarnings.push(
            `El documento Word "${file.originalname}" no contiene texto legible.`
          );
        }
        continue;
      }

      const res = await pdfExtractor.extractTextFromPdf(file.path);
      if (res?.text && !res.isScanned && res.text.trim().length >= 80) {
        texts.push(`=== DOCUMENTO: ${file.originalname} ===\n${sanitizeForPostgres(res.text)}`);
      } else {
        if (res?.text && res.text.trim().length > 0) {
          texts.push(`=== DOCUMENTO: ${file.originalname} ===\n${sanitizeForPostgres(res.text)}`);
        }
        if (file.path && fs.existsSync(file.path)) {
          const stat = fs.statSync(file.path);
          if (stat.size > 0 && stat.size <= 20 * 1024 * 1024) {
            multimodalPdfParts.push({
              inlineData: {
                mimeType: 'application/pdf',
                data: fs.readFileSync(file.path).toString('base64'),
              },
            });
            extractionWarnings.push(
              `El PDF "${file.originalname}" parece escaneado; se procesó mediante OCR visual multimodal.`
            );
          } else {
            extractionWarnings.push(
              `El PDF "${file.originalname}" es escaneado y supera 20 MB para OCR multimodal.`
            );
          }
        }
      }
    } catch (err) {
      logger.warn(
        { err, filename: file.originalname },
        '[GoverningDocExtractor] Failed to extract file'
      );
      extractionWarnings.push(
        `No se pudo leer completamente el archivo "${file.originalname}". Verifica su formato.`
      );
    }
  }

  const combinedText = boundDocumentText(texts.join('\n\n'));
  let extracted: Record<string, unknown> = {};

  if ((combinedText || multimodalPdfParts.length > 0) && env.GEMINI_API_KEY) {
    try {
      const genAI = getGenAI();
      const parentHint = parentPrepolicy
        ? `\nCONTEXTO DEL CASO BASE (es un OTROSÍ / modificación):\n- Contrato #: ${parentPrepolicy.contractNumber}\n- Valor anterior: ${parentPrepolicy.contractValue}\n- Tomador: ${parentPrepolicy.contractor.name} (${parentPrepolicy.contractor.nit})\n- Beneficiario: ${parentPrepolicy.beneficiary.name} (${parentPrepolicy.beneficiary.nit})\n`
        : '';

      const prompt = `Eres un suscriptor técnico senior de Cumplimiento y Fianzas en Colombia (Ley 80 / Decreto 1082 de 2015 y régimen privado).
Lee COMPLETAMENTE el documento rector (encabezado, comparecencia de las partes, cláusulas de objeto, valor, forma de pago, plazo/vigencia y la tabla COMPLETA de garantías/pólizas) y extrae TODOS los datos para generar la Pre-póliza / Slip de solicitud de cotización:
1. Tomador / Contratista: razón social o nombre completo, NIT/CC exacto, tipo (NATURAL, JURIDICA, CONSORCIO, UNION_TEMPORAL), dirección, teléfono, ciudad, contacto y miembros del consorcio/UT con % de participación si aplica.
2. Asegurado / Beneficiario (Contratante): nombre exacto de la entidad/empresa que contrata, NIT exacto, dirección, teléfono, ciudad, y régimen (ESTATAL_LEY_80 si es entidad pública/SECOP/Ley 80/Decreto 1082, REGIMEN_ESPECIAL, o PARTICULAR).
3. Contrato / Proceso: tipo (PRESTACION_SERVICIOS, OBRA, SUMINISTRO, ORDEN_DE_COMPRA, ORDEN_DE_SERVICIO, CONVENIO, LICITACION, OTRO), número exacto del contrato (ej. OC-001-2026) y proceso SECOP, objeto contractual completo, valor total del contrato como NÚMERO entero en COP (sin puntos ni $), si incluye IVA, anticipo (% y valor numérico), duración textual, durationValue numérico, durationUnit (DIAS_HABILES si dice días hábiles, DIAS_CALENDARIO si dice días calendario/corridos, MESES o ANIOS), contractSignatureDate (YYYY-MM-DD si aparece fecha de firma), contractStartDate y contractEndDate (YYYY-MM-DD si son expresas).
4. Garantías de Cumplimiento: extrae CADA UNO de los amparos de la tabla de garantías (Seriedad de la Oferta, Buen Manejo del Anticipo, Pago Anticipado, Cumplimiento, Pago de Salarios y Prestaciones Sociales, Calidad del Bien, Calidad del Servicio, Estabilidad de la Obra) indicando phase (CONTRACTUAL o POST_CONTRACTUAL), percentageOfContract, minimumAmount como NÚMERO entero en COP (sin puntos ni $), additionalTermValue, additionalTermUnit y validityRule completa.
5. RCE Derivada (LEER DE MANERA INDEPENDIENTE): si el documento exige póliza de Responsabilidad Civil Extracontractual derivada, extrae amountSmmlv (en SMMLV de 2026: $1.750.905 COP), amountCop, basicPloIncluded (Predios, Labores y Operaciones - PLO), maxDeductibleRule, validityRule, y marca en additionalCoverages cuáles de estos 7 amparos adicionales exige el contrato: CONTRATISTAS_SUBCONTRATISTAS, VEHICULOS_PROPIOS_NO_PROPIOS, RC_CRUZADA, RC_PATRONAL, GASTOS_MEDICOS, EXTRAPATRIMONIALES, LUCRO_CESANTE.
6. Otrosí / Modificación (si aplica): tipo (ADICION, PRORROGA, ACLARACION, SUSPENSION, CESION), valor adicionado, nuevo valor total, nueva fecha fin.
No dejes campos vacíos si la información aparece en cualquier página del documento.
${parentHint}
DOCUMENTO(S):
${combinedText || '(Analizar documento PDF adjunto por visión OCR)'}`;

      const response = await genAI.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: [{ role: 'user', parts: [...multimodalPdfParts, { text: prompt }] }],
        config: {
          temperature: 0.05,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: PREPOLICY_SCHEMA,
        },
      });
      const repairResult = parseJsonWithRepair(response.text || '{}');
      if (repairResult.success && repairResult.data && typeof repairResult.data === 'object') {
        extracted = repairResult.data as Record<string, unknown>;
      } else {
        extractionWarnings.push('La respuesta de extracción IA tuvo formato incompleto.');
      }
    } catch (error) {
      logger.warn({ err: error }, '[GoverningDocExtractor] Gemini prepolicy extraction fallback');
      extractionWarnings.push(
        'La extracción automática con IA falló o excedió el tiempo; completa los campos manualmente.'
      );
    }
  } else if (!combinedText && multimodalPdfParts.length === 0) {
    extractionWarnings.push('No se extrajo texto legible ni contenido PDF para analizar.');
  }

  const rawContractor = (extracted.contractor as Record<string, unknown> | undefined) || {};
  const rawBeneficiary = (extracted.beneficiary as Record<string, unknown> | undefined) || {};
  const contractValue =
    parsePositiveCopField(extracted.contractValue) ?? parentPrepolicy?.contractValue ?? null;

  const rawCoverages = Array.isArray(extracted.requiredCoverages)
    ? (extracted.requiredCoverages as Array<Record<string, unknown>>)
    : [];

  const contractDuration = sanitizeForPostgres(
    String(extracted.contractDuration || parentPrepolicy?.contractDuration || '')
  );
  const durationValue =
    typeof extracted.durationValue === 'number' && extracted.durationValue > 0
      ? extracted.durationValue
      : (extractDurationValueFromText(contractDuration) ?? parentPrepolicy?.durationValue ?? null);
  const durationUnit =
    normalizeDurationUnit(extracted.durationUnit, contractDuration) ??
    parentPrepolicy?.durationUnit ??
    null;
  const contractSignatureDate =
    normalizeIsoDateString(extracted.contractSignatureDate) ??
    parentPrepolicy?.contractSignatureDate ??
    null;
  const resolvedStart = resolveContractStartDate(
    normalizeIsoDateString(extracted.contractStartDate) ?? parentPrepolicy?.contractStartDate,
    contractSignatureDate
  );
  const explicitEndDate =
    normalizeIsoDateString(extracted.contractEndDate) ?? parentPrepolicy?.contractEndDate ?? null;
  const computedEndDate =
    explicitEndDate ||
    (durationValue && durationUnit
      ? addContractTerm(resolvedStart.date, durationValue, durationUnit, false)
      : resolvedStart.date);

  const mappedCoverages: CumplimientoRequiredCoverageItem[] = rawCoverages.map((c, idx) => {
    const name = sanitizeForPostgres(String(c.name || `Amparo ${idx + 1}`));
    const pctStr =
      typeof c.percentageOfContract === 'string'
        ? sanitizeForPostgres(c.percentageOfContract)
        : null;
    const pctNum = extractNumericPercentage(pctStr);
    const snippet =
      typeof c.rawTextSnippet === 'string' ? sanitizeForPostgres(c.rawTextSnippet) : null;
    const minAmt =
      parsePositiveCopField(c.minimumAmount) ??
      extractCopFromSnippet(snippet) ??
      (pctNum !== null && contractValue !== null
        ? Math.round((contractValue * pctNum) / 100)
        : null);
    const validityRule =
      typeof c.validityRule === 'string' ? sanitizeForPostgres(c.validityRule) : null;
    const additionalTermValue =
      typeof c.additionalTermValue === 'number' ? c.additionalTermValue : null;
    const additionalTermUnit = normalizeDurationUnit(
      c.additionalTermUnit,
      typeof c.additionalValidity === 'string' ? c.additionalValidity : validityRule || ''
    );
    return {
      id: `cov-${idx + 1}`,
      name,
      canonicalName:
        typeof c.canonicalName === 'string' ? sanitizeForPostgres(c.canonicalName) : null,
      phase: inferCoveragePhase(name, c.phase),
      percentageOfContract: pctStr,
      percentageNumeric: pctNum,
      minimumAmount: minAmt,
      baseValidity: typeof c.baseValidity === 'string' ? sanitizeForPostgres(c.baseValidity) : null,
      additionalValidity:
        typeof c.additionalValidity === 'string' ? sanitizeForPostgres(c.additionalValidity) : null,
      additionalTermValue,
      additionalTermUnit,
      validityRule,
      estimatedStartDate: normalizeIsoDateString(c.estimatedStartDate),
      estimatedEndDate: normalizeIsoDateString(c.estimatedEndDate),
      isMandatory: c.isMandatory !== false,
      notes: typeof c.notes === 'string' ? sanitizeForPostgres(c.notes) : null,
      rawTextSnippet: snippet,
      pageNumber: typeof c.pageNumber === 'number' ? c.pageNumber : null,
    };
  });

  const requiredCoverages = ensureQualityContractualAndPostSplit(
    mappedCoverages,
    resolvedStart.date,
    computedEndDate,
    false
  );

  const contractorName = sanitizeForPostgres(
    String(rawContractor.name || parentPrepolicy?.contractor.name || '')
  );

  const prepolicy: CumplimientoPrepolicyData = {
    caseType: normalizeCaseType(
      typeof extracted.caseType === 'string' ? extracted.caseType : undefined,
      requestedType
    ),
    legalRegime: normalizeLegalRegime(
      typeof extracted.legalRegime === 'string'
        ? extracted.legalRegime
        : parentPrepolicy?.legalRegime
    ),
    contractType: normalizeContractType(
      typeof extracted.contractType === 'string'
        ? extracted.contractType
        : parentPrepolicy?.contractType
    ),
    contractNumber: sanitizeForPostgres(
      String(extracted.contractNumber || parentPrepolicy?.contractNumber || '')
    ),
    secopProcessNumber:
      typeof extracted.secopProcessNumber === 'string'
        ? sanitizeForPostgres(extracted.secopProcessNumber)
        : (parentPrepolicy?.secopProcessNumber ?? null),
    objectDescription: sanitizeForPostgres(
      String(extracted.objectDescription || parentPrepolicy?.objectDescription || '')
    ),
    contractValue,
    includesIva: typeof extracted.includesIva === 'boolean' ? extracted.includesIva : null,
    advancePaymentPercent:
      typeof extracted.advancePaymentPercent === 'number' ? extracted.advancePaymentPercent : null,
    advancePaymentAmount: parsePositiveCopField(extracted.advancePaymentAmount),
    contractDuration,
    durationValue,
    durationUnit,
    includeSaturdays: false,
    contractSignatureDate,
    contractStartDate: resolvedStart.date,
    contractStartDateSource: resolvedStart.source,
    contractEndDate: computedEndDate,
    displayCurrency: 'COP',
    smmlvValue: COLOMBIA_SMMLV_2026,
    liquidationTerm:
      typeof extracted.liquidationTerm === 'string'
        ? sanitizeForPostgres(extracted.liquidationTerm)
        : (parentPrepolicy?.liquidationTerm ?? null),
    paymentTerms:
      typeof extracted.paymentTerms === 'string'
        ? sanitizeForPostgres(extracted.paymentTerms)
        : null,
    penalClause:
      typeof extracted.penalClause === 'string' ? sanitizeForPostgres(extracted.penalClause) : null,
    finesClause:
      typeof extracted.finesClause === 'string' ? sanitizeForPostgres(extracted.finesClause) : null,
    contractor: {
      name: contractorName,
      nit: sanitizeForPostgres(String(rawContractor.nit || parentPrepolicy?.contractor.nit || '')),
      personType: normalizePersonType(
        typeof rawContractor.personType === 'string' ? rawContractor.personType : undefined,
        contractorName
      ),
      address:
        typeof rawContractor.address === 'string'
          ? sanitizeForPostgres(rawContractor.address)
          : (parentPrepolicy?.contractor.address ?? null),
      phone:
        typeof rawContractor.phone === 'string'
          ? sanitizeForPostgres(rawContractor.phone)
          : typeof rawContractor.contactPhone === 'string'
            ? sanitizeForPostgres(rawContractor.contactPhone)
            : (parentPrepolicy?.contractor.phone ?? null),
      city:
        typeof rawContractor.city === 'string'
          ? sanitizeForPostgres(rawContractor.city)
          : (parentPrepolicy?.contractor.city ?? null),
      contactName:
        typeof rawContractor.contactName === 'string'
          ? sanitizeForPostgres(rawContractor.contactName)
          : (parentPrepolicy?.contractor.contactName ?? null),
      contactEmail:
        typeof rawContractor.contactEmail === 'string'
          ? sanitizeForPostgres(rawContractor.contactEmail)
          : (parentPrepolicy?.contractor.contactEmail ?? null),
      contactPhone:
        typeof rawContractor.contactPhone === 'string'
          ? sanitizeForPostgres(rawContractor.contactPhone)
          : (parentPrepolicy?.contractor.contactPhone ?? null),
      ciiuCode:
        typeof rawContractor.ciiuCode === 'string'
          ? sanitizeForPostgres(rawContractor.ciiuCode)
          : null,
      consortiumMembers: Array.isArray(rawContractor.consortiumMembers)
        ? (rawContractor.consortiumMembers as Array<Record<string, unknown>>).map((m) => ({
            name: sanitizeForPostgres(String(m.name || '')),
            nit: sanitizeForPostgres(String(m.nit || '')),
            participationPercent:
              typeof m.participationPercent === 'number' ? m.participationPercent : 0,
          }))
        : (parentPrepolicy?.contractor.consortiumMembers ?? []),
    },
    beneficiary: {
      name: sanitizeForPostgres(
        String(rawBeneficiary.name || parentPrepolicy?.beneficiary.name || '')
      ),
      nit: sanitizeForPostgres(
        String(rawBeneficiary.nit || parentPrepolicy?.beneficiary.nit || '')
      ),
      address:
        typeof rawBeneficiary.address === 'string'
          ? sanitizeForPostgres(rawBeneficiary.address)
          : (parentPrepolicy?.beneficiary.address ?? null),
      phone:
        typeof rawBeneficiary.phone === 'string'
          ? sanitizeForPostgres(rawBeneficiary.phone)
          : (parentPrepolicy?.beneficiary.phone ?? null),
      city:
        typeof rawBeneficiary.city === 'string'
          ? sanitizeForPostgres(rawBeneficiary.city)
          : (parentPrepolicy?.beneficiary.city ?? null),
    },
    requiredCoverages,
    rceRequirement: buildNormalizedRce(
      extracted.rceRequirement as Record<string, unknown> | undefined,
      contractValue,
      resolvedStart.date,
      computedEndDate
    ),
    modificationDetails: extracted.modificationDetails
      ? {
          modificationType: (['ADICION', 'PRORROGA', 'ACLARACION', 'SUSPENSION', 'CESION'].includes(
            String(
              (extracted.modificationDetails as Record<string, unknown>).modificationType || ''
            ).toUpperCase()
          )
            ? String(
                (extracted.modificationDetails as Record<string, unknown>).modificationType
              ).toUpperCase()
            : 'ADICION') as 'ADICION' | 'PRORROGA' | 'ACLARACION' | 'SUSPENSION' | 'CESION',
          basePolicyNumber:
            typeof (extracted.modificationDetails as Record<string, unknown>).basePolicyNumber ===
            'string'
              ? sanitizeForPostgres(
                  String(
                    (extracted.modificationDetails as Record<string, unknown>).basePolicyNumber
                  )
                )
              : null,
          addedValue:
            typeof (extracted.modificationDetails as Record<string, unknown>).addedValue ===
            'number'
              ? ((extracted.modificationDetails as Record<string, unknown>).addedValue as number)
              : null,
          newTotalContractValue:
            typeof (extracted.modificationDetails as Record<string, unknown>)
              .newTotalContractValue === 'number'
              ? ((extracted.modificationDetails as Record<string, unknown>)
                  .newTotalContractValue as number)
              : null,
          newEndDate:
            typeof (extracted.modificationDetails as Record<string, unknown>).newEndDate ===
            'string'
              ? sanitizeForPostgres(
                  String((extracted.modificationDetails as Record<string, unknown>).newEndDate)
                )
              : null,
          extensionTerm:
            typeof (extracted.modificationDetails as Record<string, unknown>).extensionTerm ===
            'string'
              ? sanitizeForPostgres(
                  String((extracted.modificationDetails as Record<string, unknown>).extensionTerm)
                )
              : null,
          justification:
            typeof (extracted.modificationDetails as Record<string, unknown>).justification ===
            'string'
              ? sanitizeForPostgres(
                  String((extracted.modificationDetails as Record<string, unknown>).justification)
                )
              : null,
        }
      : null,
    decreto1082Alerts: [],
    extractionWarnings: extractionWarnings.length > 0 ? extractionWarnings : undefined,
    specialObservations:
      typeof extracted.specialObservations === 'string'
        ? sanitizeForPostgres(extracted.specialObservations)
        : null,
  };

  if (contractValue === null) {
    extractionWarnings.push('No se detectó el valor total del contrato en COP.');
  }
  if (requiredCoverages.length === 0) {
    extractionWarnings.push('No se detectaron amparos exigidos automáticamente.');
  }
  if (extractionWarnings.length > 0) {
    prepolicy.extractionWarnings = extractionWarnings;
  }
  prepolicy.decreto1082Alerts = evaluateDecreto1082Rules(prepolicy);
  logger.info(
    {
      chars: combinedText.length,
      contractNumber: prepolicy.contractNumber || 'N/A',
      contractor: prepolicy.contractor.name || 'N/A',
      beneficiary: prepolicy.beneficiary.name || 'N/A',
      contractValue: prepolicy.contractValue ?? null,
      coveragesCount: prepolicy.requiredCoverages.length,
    },
    '[PrepolicyExtractor] Extracted prepolicy from governing documents'
  );
  return prepolicy;
}
