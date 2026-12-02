import React, { Suspense, lazy } from 'react';
import { ViewLoadingFallback } from './ViewLoadingFallback';
import type { LegalTabType } from './AppFooter';
import type { AppView } from '../../hooks/useAnalysisFlow';
import type { UserProfile } from '../../types';

const LandingPage = lazy(() => import('../LandingPage'));
const LoginScreen = lazy(() => import('../LoginScreen'));
const RegisterScreen = lazy(() => import('../RegisterScreen'));
const ResetPasswordScreen = lazy(() => import('../ResetPasswordScreen'));
const LegalPage = lazy(() => import('../../pages/LegalPage'));

interface AppPublicViewsProps {
  currentView: AppView;
  currentUser: UserProfile | null;
  legalTab: LegalTabType;
  setLegalTab: (tab: LegalTabType) => void;
  navigateTo: (view: AppView, opts?: { replace?: boolean }) => void;
  handleLogin: (user: UserProfile) => void;
}

export const renderPublicView = ({
  currentView,
  currentUser,
  legalTab,
  setLegalTab,
  navigateTo,
  handleLogin,
}: AppPublicViewsProps): React.ReactElement | null => {
  if (currentView === 'LANDING') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <LandingPage
          onLoginClick={() => navigateTo('LOGIN')}
          onRegisterClick={() => navigateTo('REGISTER')}
          onOpenLegal={(tab) => {
            if (tab) setLegalTab(tab as LegalTabType);
            navigateTo('LEGAL');
          }}
        />
      </Suspense>
    );
  }
  if (currentView === 'LOGIN') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <LoginScreen onLoginSuccess={handleLogin} onRegisterClick={() => navigateTo('REGISTER')} />
      </Suspense>
    );
  }
  if (currentView === 'REGISTER') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <RegisterScreen onRegisterSuccess={handleLogin} onBackToLogin={() => navigateTo('LOGIN')} />
      </Suspense>
    );
  }
  if (currentView === 'RESET_PASSWORD') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <ResetPasswordScreen
          onSuccess={() => navigateTo('LOGIN')}
          onBackToLogin={() => navigateTo('LOGIN')}
        />
      </Suspense>
    );
  }
  if (currentView === 'LEGAL') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <LegalPage
          defaultTab={legalTab}
          onBack={() => navigateTo(currentUser ? 'DASHBOARD' : 'LANDING')}
        />
      </Suspense>
    );
  }
  return null;
};
