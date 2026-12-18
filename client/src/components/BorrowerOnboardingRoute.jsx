import { lazy, Suspense } from 'react'

const BorrowerOnboardingPage = lazy(() => import('../pages/BorrowerOnboardingPage.jsx'))

function BorrowerOnboardingRoute() {
  return (
    <Suspense fallback={<main className="auth-loading">మీ KYC దరఖాస్తు లోడ్ అవుతోంది…</main>}>
      <BorrowerOnboardingPage />
    </Suspense>
  )
}

export default BorrowerOnboardingRoute
