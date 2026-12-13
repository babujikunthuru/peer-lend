import { lazy, Suspense } from 'react'

const AdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage.jsx'))

function AdminRoute() {
  return (
    <Suspense fallback={<main className="auth-loading"><span className="loading-spinner" aria-label="Loading admin dashboard" /></main>}>
      <AdminDashboardPage />
    </Suspense>
  )
}

export default AdminRoute
