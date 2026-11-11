import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import LoadingSpinner from "./LoadingSpinner";

/**
 * ProtectedRoute component that enforces login and optional role permissions.
 * @param {Object} props
 * @param {React.ReactNode} props.children
 * @param {string|string[]} [props.allowedRoles] - Role or array of allowed roles (e.g. 'student', 'faculty', 'admin')
 * @param {string} [props.redirectTo='/login']
 */
const ProtectedRoute = ({
  children,
  allowedRoles,
  redirectTo = "/login",
}) => {
  const { isAuthenticated, role, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingSpinner fullScreen message="Verifying session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  if (allowedRoles) {
    const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    const userRole = role || localStorage.getItem("user_role");
    if (!roles.includes(userRole)) {
      // Redirect to user's appropriate dashboard
      if (userRole === "faculty") {
        return <Navigate to="/faculty/dashboard" replace />;
      }
      if (userRole === "admin") {
        return <Navigate to="/admin/dashboard" replace />;
      }
      return <Navigate to="/student/dashboard" replace />;
    }
  }

  return children;
};

export default ProtectedRoute;

