import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ClauseAdmin } from '../../../components/ClauseAdmin';

vi.mock('../../../services/clauseService', () => ({
  clauseService: {
    getDocuments: vi.fn(async () => [
      {
        id: 'doc-1',
        documentName: 'Clausulado General PYME',
        documentType: 'CLAUSULADO_GENERAL',
        version: '2026.1',
        productName: 'PYME Integral',
        totalPages: 42,
        isActive: true,
        createdAt: '2026-11-01T00:00:00Z',
        domain: 'pyme',
        insurer: { id: 'ins-1', name: 'SURA' },
      },
    ]),
    uploadDocument: vi.fn(),
    deleteDocument: vi.fn(),
    getDocumentPages: vi.fn(async () => []),
  },
}));

describe('ClauseAdmin full-page section', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders as an integrated section without an outer modal dialog and triggers onBack', async () => {
    const onBack = vi.fn();
    render(<ClauseAdmin onBack={onBack} currentUser={null} />);

    expect(
      screen.getByRole('heading', { level: 1, name: /Biblioteca de Clausulados y Condiciones/i })
    ).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Clausulado General PYME')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
