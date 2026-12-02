import React, { Suspense, lazy } from 'react';
import { ViewLoadingFallback } from '../components/layout/ViewLoadingFallback';
import type { UserProfile } from '../types';

const ClauseAdmin = lazy(() => import('../components/ClauseAdmin'));

interface ClausesPageProps {
  currentUser?: UserProfile | null;
  onBack: () => void;
}

const ClausesPage: React.FC<ClausesPageProps> = ({ currentUser, onBack }) => (
  <Suspense fallback={<ViewLoadingFallback />}>
    <ClauseAdmin currentUser={currentUser} onBack={onBack} />
  </Suspense>
);

export default ClausesPage;
