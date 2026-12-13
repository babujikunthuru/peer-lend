import { lazy, Suspense } from 'react'

const LoanApplicationPage = lazy(() => import('../pages/LoanApplicationPage.jsx'))

function LoanApplicationRoute() {
  return (
    <Suspense fallback={<main className="auth-loading">Loading your loan application...</main>}>
      <LoanApplicationPage />
    </Suspense>
  )
}

export default LoanApplicationRoute
