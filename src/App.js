// App.js
import React, { useState, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";

import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";
import BottomNav from "./components/BottomNav";
import Feedback from "./components/Feedback";
import { useCollapsedMenu } from "./hooks/useCollapsedMenu";

import ClientsPage from "./pages/ClientsPage";
import ProfitsPage from "./pages/ProfitsPage";
import OrdersPage from "./pages/OrdersPage";
import Dashboard from "./pages/Dashboard";
import ProductsPage from "./pages/ProductsPage";
import UsersAdminPage from "./pages/UsersAdminPage";
import ClientsPhoneBook from "./pages/ClientsPhoneBook";
import RestorePage from "./pages/RestorePage";
import LedgerPage from "./pages/LedgerPage";

import Login from "./pages/Login";

function LayoutWrapper({ children }) {
  const location = useLocation();
  const hideLayout = location.pathname === "/login";
  const [menuCollapsed, toggleMenu] = useCollapsedMenu();

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 transition-colors duration-300">
      {!hideLayout && <Sidebar collapsed={menuCollapsed} />}
      <div
        className={`flex-grow min-w-0 transition-[margin] duration-200 motion-reduce:transition-none ${
          hideLayout ? "" : `max-md:pb-[calc(60px+env(safe-area-inset-bottom))] ${menuCollapsed ? "md:mr-[70px]" : "md:mr-[220px]"}`
        }`}
      >
        {!hideLayout && <Navbar menuCollapsed={menuCollapsed} onToggleMenu={toggleMenu} />}
        <div className="md:p-4">{children}</div>
      </div>
      {!hideLayout && <BottomNav />}
      <Feedback />
    </div>
  );
}

function ProtectedRoute({ element: Element, permission, isAuthenticated, currentUser }) {
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!currentUser) return <Navigate to="/login" replace />;

  const isAdmin = currentUser.role === "super_admin";
  if (!isAdmin && (!currentUser.permissions || !currentUser.permissions.includes(permission))) {
    return <Navigate to="/" replace />;
  }

  return <Element />;
}

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme");
    const prefersDark = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (storedTheme === "dark" || (!storedTheme && prefersDark)) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    const auth = localStorage.getItem("isAuthenticated") === "true";
    setIsAuthenticated(auth);

    try {
      const rawUser = localStorage.getItem("userData");
      const user = rawUser ? JSON.parse(rawUser) : null;
      if (user && typeof user === "object") setCurrentUser(user);
    } catch {
      // Ignore corrupted session data and leave the app unauthenticated.
      localStorage.removeItem("isAuthenticated");
      localStorage.removeItem("userData");
      setIsAuthenticated(false);
    }

    const handleLogout = () => {
      setIsAuthenticated(false);
      setCurrentUser(null);
    };
    window.addEventListener("auth:logout", handleLogout);
    return () => window.removeEventListener("auth:logout", handleLogout);
  }, []);

  return (
    <Router basename={process.env.PUBLIC_URL || "/"}>
      <LayoutWrapper>
        <Routes>
          <Route path="/login" element={<Login setIsAuthenticated={setIsAuthenticated} setCurrentUser={setCurrentUser} />} />
          <Route path="/" element={<ProtectedRoute element={Dashboard} permission="dashboard" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/dashboard" element={<ProtectedRoute element={Dashboard} permission="dashboard" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/clients" element={<ProtectedRoute element={ClientsPage} permission="clients" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/clients-phonebook" element={<ProtectedRoute element={ClientsPhoneBook} permission="clients" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/profits" element={<ProtectedRoute element={ProfitsPage} permission="profits" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/orders" element={<ProtectedRoute element={OrdersPage} permission="orders" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/products" element={<ProtectedRoute element={ProductsPage} permission="products" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/users-admin" element={<ProtectedRoute element={UsersAdminPage} permission="users-admin" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/restore" element={<ProtectedRoute element={RestorePage} permission="dashboard" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="/ledger" element={<ProtectedRoute element={LedgerPage} permission="ledger" isAuthenticated={isAuthenticated} currentUser={currentUser} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </LayoutWrapper>
    </Router>
  );
}

export default App;
