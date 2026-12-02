# ODD Feature: Remediación Integral de Auditoría (Diciembre 2026)

Rama: `feat/remediacion-auditoria-dic-2026` | Estrategia de entrega: `ask-on-risk` | Runner: `npm run format:check && npm run lint && npm run typecheck:backend && npm run typecheck:frontend && npm run test:unit && npm run test:integration`

## Specs

- S1 (Fase 1 P0 — Seguridad Multi-Tenant, BD y Suite): Separar permisos `'view'` vs `'edit'`/`'manage'` en clientes compartidos (`clientRepository.ts`, `clientRoutes.ts`); bloquear acceso y revocar sesiones de usuarios `SUSPENDED`/`INACTIVE` (`auth.ts`, `organizationRepository.ts`, `organizationRoutes.ts`); cerrar IDORs (`comparisonRoutes.ts`, `chat.ts`, `analysisValidationController.ts`, `cumplimientoCaseService.ts`); proteger `monitoring.ts` (`/feedback`, `/accuracy`); exigir `allowedDomains` en `daasRoutes.ts` (`market-share`) y `analyticsRoutes.ts`; validar magic bytes `%PDF-` en uploads; migración `039_fix_chat_sources_and_indexes.sql` + fallback `chatRepository`; corregir `structuredClauseExtractor.pdf.test.ts` y permisos `.husky/pre-commit` + `lint-staged`.
- S2 (Fase 2 P0 — Confiabilidad IA y Auditoría Cumplimiento): Fallback multimodal (`inlineData` Gemini Vision) para PDFs escaneados en extracción de Pre-póliza y cotizaciones; soporte nativo `.docx` (`docxExtractor.ts`); `extractionWarnings`; corregir `parseCopField(0)`, `extractNumericCOP`, fechas ISO `YYYY-MM-DD`, `durationValue` desde texto y `cumplimientoDetails`; completar `validateQuotesAgainstPrepolicy` con RCE SMMLV + 7 adicionales, fases de Calidad (`CONTRACTUAL`/`POST_CONTRACTUAL`), fechas exactas y conversión USD/TRM.
- S3 (Fase 3 P1 — Comparador Multi-Ramo, Renovaciones y DaaS): Reparar `hasBaselineCol` en `reportBuilderService.ts`, `renewalMode` en Redis, `quoteScorer` renewal y `incrementalMerge.ts`; unificar IVA 5% en `salud`, monedas USD/COP y múltiples planes; corregir telemetría `N×` tokens, propagación `isFailed`, doble escritura `daas_market_snapshots` y métricas SQL de conversión/moneda.
- S4 (Fase 4 P1 — Poda Código Muerto, Dependencias, Docker y `@shared`): Eliminar 16 archivos muertos (~2,171 LOC), `claimSimulatorService.ts`, >40 símbolos sin uso, rutas huérfanas y basura del repo; limpiar 35 ramas post-`apiClient.fetch`; retirar 7 dependencias muertas/redundantes (`canvas`, `marked`, etc.), adelgazar `Dockerfile` y consolidar `colombianCalendar.ts`, `formatCurrency.ts` y `currencyParser.ts` en `@shared`.
- S5 (Fase 5 P1/P2 — Rendimiento Frontend, Backend y Redis/BD): Code splitting (`AnalyzerPage`, `LandingPage`, `jspdf`/`docx`/`demoData`/`colombiaGeo`) + progreso SSE; `useMemo`/`rAF`/`React.memo` en `UnifiedCoverageMatrix`, cancelación `RenderTask` en `PdfViewer`, batch IndexedDB y `/api/history?clientId=`; eliminar doble N+1 en `crossReferenceEngine`, concurrencia acotada OCR/RAG/embeddings, `SCAN`+`UNLINK` en Redis, TTL en `jobMemoryStore`, shutdown limpio y paginación BD.
- S6 (Fase 6 P2 — UX/WCAG, Logging Pino y Monolitos): UX Cumplimiento (unsaved changes, auto-save pre-validación, `ConfirmModal`, formato COP, alerta extracción); paridad menú móvil, estados de error, zoom `PdfViewer`, `ChatBot` (`inputRef`+`isThinking`), `<Modal>` focus trap y limpieza Tailwind/copys; migrar `855` `console.*` a Pino, eliminar `any` / warnings ESLint y descomponer monolitos >1,000 LOC.

## Tasks

- [x] F1-T1 | S1 | route: inline | status: done (commit 684bbec) — Permisos `'view'` vs `'edit'`/`'manage'` en clientes compartidos y bloqueo/revocación de usuarios `SUSPENDED`/`INACTIVE`
- [x] F1-T2 | S1 | route: inline | status: done (commit e0b631b) — Cierre de IDORs, authz `monitoring.ts`, `allowedDomains` DaaS, guard eliminación Cumplimiento y magic bytes PDF
- [x] F1-T3 | S1 | route: inline | status: done (commit c7895a5) — Migración `039_fix_chat_sources_and_indexes.sql`, fallback `chatRepository`, fix `structuredClauseExtractor.pdf.test.ts` y `.husky`/`lint-staged`
- [x] F2-T1 | S2 | route: inline | status: done (commit 7bc6bf5) — Soporte `.docx`, fallback multimodal PDF escaneado y `extractionWarnings` en Cumplimiento
- [x] F2-T2 | S2 | route: inline | status: done (commit 7bc6bf5) — Fix `parseCopField(0)`, `extractNumericCOP`, fechas ISO, `durationValue` y `cumplimientoDetails`
- [x] F2-T3 | S2 | route: inline | status: done (commit a2c8ca6) — Auditoría completa en `validateQuotesAgainstPrepolicy` (RCE SMMLV + 7 adicionales, fases Calidad, fechas y USD/TRM)
- [x] F3-T1 | S3 | route: inline | status: done (commit 86a6ea8) — Alineación `hasBaselineCol` en Renovaciones `v3` e `incrementalMerge.ts`
- [x] F3-T2 | S3 | route: inline | status: done (commit 86a6ea8) — IVA 5% Salud, preservación USD/COP y múltiples planes por aseguradora
- [x] F3-T3 | S3 | route: inline | status: done (commit 86a6ea8) — Telemetría real de tokens, exclusión `isFailed` `$0` y saneamiento SQL/DaaS
- [x] F4-T1 | S4 | route: delegated (flash) | status: done (commit f95eb57) — Poda de archivos muertos, símbolos sin uso, rutas huérfanas y basura del repo
- [x] F4-T2 | S4 | route: delegated (flash) | status: done (commit f95eb57) — Limpieza de 35 ramas muertas post-`apiClient.fetch` y módulos dormidos
- [x] F4-T3 | S4 | route: inline | status: done (commit f95eb57) — Limpieza `package.json`, `Dockerfile` y consolidación en `@shared`
- [x] F5-T1 | S5 | route: delegated (flash) | status: done (commit 38d4fb4) — Code splitting Frontend (>65% menos JS inicial) y progreso SSE
- [x] F5-T2 | S5 | route: delegated (flash) | status: done (commit 38d4fb4) — Virtualización `UnifiedCoverageMatrix`, higiene `PdfViewer` y eliminación waterfalls cliente
- [x] F5-T3 | S5 | route: delegated (flash) | status: done (commit 38d4fb4) — Concurrencia acotada backend, `SCAN`+`UNLINK` Redis, shutdown limpio y paginación BD
- [x] F6-T1 | S6 | route: delegated (flash) | status: done (commit f8797ef) — UX Cumplimiento (`unsaved changes`, `ConfirmModal`, formato COP, alerta extracción)
- [x] F6-T2 | S6 | route: delegated (flash) | status: done (commit f8797ef) — Menú móvil, manejo de errores, WCAG `<Modal>`, Tailwind y copys neutros
- [x] F6-T3 | S6 | route: delegated (flash) | status: done (commit f8797ef) — Logging Pino (`855` `console.*`), cero warnings ESLint y descomposición de monolitos

## Log

- L1 (2026-12-01): Usuario aprobó `informe_auditoria_diciembre_2026.md` y `plan_remediacion_auditoria_diciembre_2026.md`. Iniciando Batch 1 (Fase 1 P0 + Fase 2 P0) en rama `feat/remediacion-auditoria-dic-2026`.
- L2 (2026-12-01): Batch 1 completado y verificado (F1-T1 `684bbec`, F1-T2 `e0b631b`, F1-T3 `c7895a5`, F2-T1/F2-T2 `7bc6bf5`, F2-T3 `a2c8ca6`). Iniciando Batch 2 (Fase 3 P1 + Fase 4 P1).
- L3 (2026-12-02): Fases 3, 4, 5 y 6 completadas y verificadas (`86a6ea8` Fase 3, `f95eb57` Fase 4, `38d4fb4` Fase 5, `f8797ef` Fase 6). Pipeline completo en verde: `format:check`, `lint` (0 errores), `typecheck:backend`, `typecheck:frontend`, `build`, `test:unit` (257/257 archivos, 2,059 passed | 8 skipped) y `test:integration` (24/24 archivos, 249 passed | 10 skipped).
