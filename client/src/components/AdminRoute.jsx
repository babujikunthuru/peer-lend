import { lazy, Suspense } from 'react'

const AdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage.jsx'))

function AdminRoute() {
  return (
    <Suspense fallback={<main className="auth-loading"><span className="loading-spinner" aria-label="అడ్మిన్ డాష్‌బోర్డ్ లోడ్ అవుతోంది" /></main>}>
      <AdminDashboardPage />
    </Suspense>
  )
}

export default AdminRoute
