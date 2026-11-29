import TodaysWork from './pages/TodaysWork';
import ContractorAccount from './pages/ContractorAccount';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/layout/Layout';
import PaymentCollector from './pages/PaymentCollector';
import FuelRates from './pages/FuelRates';
import Contractors from './pages/Contractors';
import ProductSales from './pages/ProductSales';
import Expenses from './pages/Expenses';
import IOCL from './pages/IOCL';
import Login from './pages/Login';
import Reports from './pages/Reports';
import UserManagement from './pages/UserManagement';
import { useAuth } from './context/AuthContext';
import type { ReactNode } from 'react';
import type { AppPage } from '@pump/shared';

function ProtectedRoute({ children, page }: { children: ReactNode; page?: AppPage }) {
  const { user, loading, hasPageAccess } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (page && !hasPageAccess(page)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<TodaysWork/>} />
        <Route path="payments" element={<ProtectedRoute page="payments"><PaymentCollector /></ProtectedRoute>} />
        <Route path="fuel-rates" element={<ProtectedRoute page="fuel-rates"><FuelRates /></ProtectedRoute>} />
        <Route path="contractors/:id" element={<ProtectedRoute page="contractors"><ContractorAccount/></ProtectedRoute>} />
        <Route path="contractors" element={<ProtectedRoute page="contractors"><Contractors /></ProtectedRoute>} />
        <Route path="products" element={<ProtectedRoute page="products"><ProductSales /></ProtectedRoute>} />
        <Route path="expenses" element={<ProtectedRoute page="expenses"><Expenses /></ProtectedRoute>} />
        <Route path="iocl" element={<ProtectedRoute page="iocl"><IOCL /></ProtectedRoute>} />
        <Route path="reports" element={<ProtectedRoute page="reports"><Reports /></ProtectedRoute>} />
        <Route path="users" element={<ProtectedRoute page="users"><UserManagement /></ProtectedRoute>} />
      </Route>
    </Routes>
  );
}
