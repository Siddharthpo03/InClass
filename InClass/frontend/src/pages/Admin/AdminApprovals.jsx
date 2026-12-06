import React from "react";

import AdminShell, { refreshAdminBadge } from "../../components/admin/AdminShell";
import FacultyApprovals from "../../components/admin/FacultyApprovals";
import { StudentToasts as Toasts } from "../../components/student/StudentShell";
import { useToasts } from "../Faculty/facultyKit";

// Faculty sign up, then wait here until an admin approves them.
const AdminApprovals = () => {
    const { toasts, showToast, removeToast } = useToasts();
    return (
        <AdminShell active="approvals">
            <FacultyApprovals onChanged={refreshAdminBadge} showToast={showToast} />
            <Toasts toasts={toasts} onRemove={removeToast} />
        </AdminShell>
    );
};

export default AdminApprovals;