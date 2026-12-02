/**
 * Domain-specific statutory IVA rates in Colombia.
 * - Salud (Medicina Prepagada / Póliza de Salud): 5% IVA (Art. 468-3 ET)
 * - Vida Grupo: 0% IVA (excluded from IVA)
 * - Property / Casualty / PyME / Autos / Cumplimiento: 19% IVA
 */
export function getDomainIvaRate(domain?: string): number {
  const normalized = (domain || '').trim().toLowerCase();
  if (normalized === 'salud') return 0.05;
  if (normalized === 'vida_grupo') return 0;
  return 0.19;
}
