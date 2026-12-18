import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import ApplicationShell from './components/ApplicationShell.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import BorrowerOnboardingRoute from './components/BorrowerOnboardingRoute.jsx'
import LoanApplicationRoute from './components/LoanApplicationRoute.jsx'
import MarketplacePage from './pages/MarketplacePage.jsx'
import LoanDetailsPage from './pages/LoanDetailsPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import RepaymentPage from './pages/RepaymentPage.jsx'
import TransactionsPage from './pages/TransactionsPage.jsx'
import ChangePasswordPage from './pages/ChangePasswordPage.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import AdminRoute from './components/AdminRoute.jsx'
import LenderWorkflowPage from './pages/LenderWorkflowPage.jsx'
import ContactVerificationPage from './pages/ContactVerificationPage.jsx'
import useAuth from './hooks/useAuth.js'
import { getRoleHomePath } from './utils/roleRoutes.js'
import './peerLend-theme.css'
import './phone-showcase.css'
import './accessibility.css'
import './royal-purple.css'
import './dashboard-light-theme.css'

function DashboardRedirect() {
  const { user } = useAuth()
  return <Navigate to={getRoleHomePath(user?.role)} replace />
}

function TransactionsRoute() {
  const { user } = useAuth()
  return getRoleHomePath(user.role, user.preferredRole) === '/borrower'
    ? <Navigate to="/borrower?section=transactions" replace />
    : <TransactionsPage />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
          <ApplicationShell>
            <Routes>
              <Route path="/" element={<App />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route element={<ProtectedRoute />}>
                <Route path="/dashboard" element={<DashboardRedirect />} />
                <Route path="/change-password" element={<ChangePasswordPage />} />
                <Route path="/verify-contact" element={<ContactVerificationPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['BORROWER', 'LENDER', 'BOTH']} />}>
                <Route path="/transactions" element={<TransactionsRoute />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                <Route path="/admin" element={<AdminRoute />} />
                <Route path="/admin/dashboard" element={<Navigate to="/admin" replace />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['BORROWER', 'BOTH']} />}>
                <Route path="/borrower" element={<DashboardPage />} />
                <Route path="/borrower/dashboard" element={<Navigate to="/borrower" replace />} />
                <Route path="/borrower/onboarding" element={<BorrowerOnboardingRoute />} />
                <Route path="/loans/new" element={<LoanApplicationRoute />} />
                <Route path="/my-loans" element={<Navigate to="/borrower?section=applications" replace />} />
                <Route path="/loans/:loanId/repayments" element={<RepaymentPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['LENDER', 'BOTH']} />}>
                <Route path="/lender" element={<DashboardPage />} />
                <Route path="/lender/dashboard" element={<Navigate to="/lender" replace />} />
                <Route path="/lender/kyc" element={<BorrowerOnboardingRoute />} />
                <Route path="/lender/requests" element={<LenderWorkflowPage />} />
                <Route path="/lender/requests/:loanId" element={<LenderWorkflowPage />} />
                <Route path="/lender/investments" element={<LenderWorkflowPage />} />
                <Route path="/lender/investments/:investmentId" element={<LenderWorkflowPage />} />
                <Route path="/lender/repayments" element={<LenderWorkflowPage />} />
                <Route path="/lender/wallet" element={<LenderWorkflowPage />} />
                <Route path="/lender/profile" element={<LenderWorkflowPage />} />
                <Route path="/marketplace" element={<MarketplacePage />} />
                <Route path="/marketplace/:loanId" element={<LoanDetailsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ApplicationShell>
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
