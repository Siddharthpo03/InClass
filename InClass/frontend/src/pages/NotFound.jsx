import React from "react";
import { Link } from "react-router-dom";

import PageLayout from "../components/layout/PageLayout";

// Shown for any address that isn't a page (instead of silently going home).
const NotFound = () => (
    <PageLayout heroBadge="404" heroTitle="Page not found" heroSubtitle="The link may be old, or the address may have a typo.">
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link
                to="/"
                style={{
                    padding: "12px 22px",
                    color: "var(--text-on-accent)",
                    fontWeight: 700,
                    textDecoration: "none",
                    background: "var(--color-primary)",
                    borderRadius: 999,
                }}
            >
                Go to the home page
            </Link>
            <Link
                to="/login"
                style={{
                    padding: "12px 22px",
                    color: "var(--text-primary)",
                    fontWeight: 700,
                    textDecoration: "none",
                    border: "1px solid var(--border-input)",
                    borderRadius: 999,
                }}
            >
                Sign in
            </Link>
        </div>
    </PageLayout>
);

export default NotFound;