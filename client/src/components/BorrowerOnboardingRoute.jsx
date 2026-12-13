import { lazy, Suspense } from 'react'

const BorrowerOnboardingPage = lazy(() => import('../pages/BorrowerOnboardingPage.jsx'))

function BorrowerOnboardingRoute() {
  return (
    <Suspense fallback={<main className="auth-loading">Loading your KYC application...</main>}>
      <BorrowerOnboardingPage />
    </Suspense>
  )
}

export default BorrowerOnboardingRoute
