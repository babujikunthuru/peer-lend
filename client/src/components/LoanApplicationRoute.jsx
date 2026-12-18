import { lazy, Suspense } from 'react'

const LoanApplicationPage = lazy(() => import('../pages/LoanApplicationPage.jsx'))

function LoanApplicationRoute() {
  return (
    <Suspense fallback={<main className="auth-loading">మీ రుణ దరఖాస్తు లోడ్ అవుతోంది…</main>}>
      <LoanApplicationPage />
    </Suspense>
  )
}

export default LoanApplicationRoute
