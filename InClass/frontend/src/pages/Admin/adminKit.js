// Shared bits for the admin portal pages.
import { adminApi } from "../../config/api";

export { adminApi };

export const apiMessage = (error, fallback) =>
    error?.response?.data?.error?.message || error?.response?.data?.message || fallback;

/** audit_logs.action -> words people understand */
const ACTIONS = {
    "faculty.approve": "approved faculty",
    "faculty.reject": "rejected faculty",
    "user.disable": "disabled",
    "user.enable": "enabled",
    "user.force_sign_out": "signed out",
    "user.reset_face": "reset the face of",
    "user.password_changed": "changed their password",
    "user.password_reset": "reset their password",
    "user.signup_complete": "finished signing up",
    "admin.create": "added admin",
    "college.create": "added institution",
    "college.update": "updated institution",
    "department.create": "added department",
    "department.update": "updated department",
    "course.archive": "archived a course",
    "course.remove_student": "removed from a course:",
    "attendance.override": "changed attendance",
    "attendance_request.create": "asked to be marked present",
    "attendance_request.approve": "approved an attendance request",
    "attendance_request.reject": "declined an attendance request",
};

export const actionText = (action) => ACTIONS[action] || String(action || "").replace(/[._]/g, " ");

/** "Riya approved faculty Dr. Rao" */
export function activitySentence(log) {
    const who = log.actor_name || "System";
    const what = actionText(log.action);
    const target =
        log.target_name ||
        log.metadata?.name ||
        log.metadata?.email ||
        (log.target_type && log.target_type !== "user" ? "" : "");
    const self = log.target_type === "user" && log.target_id && log.actor_name && log.target_name === log.actor_name;
    return `${who} ${what}${target && !self ? ` ${target}` : ""}`;
}

export const ACTION_FILTERS = [
    { value: "", label: "Everything" },
    { value: "faculty.", label: "Faculty approvals" },
    { value: "user.", label: "Account changes" },
    { value: "attendance", label: "Attendance changes" },
    { value: "course.", label: "Courses" },
    { value: "admin.", label: "Admins" },
    { value: "college.", label: "Institutions" },
    { value: "department.", label: "Departments" },
];

export const whenLabel = (value) => {
    if (!value) return "";
    const d = new Date(value);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400 && new Date().toDateString() === d.toDateString()) {
        return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    }
    return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};