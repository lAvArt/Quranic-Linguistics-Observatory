"use client";

import { useState, useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { useAuth } from "@/lib/context/AuthContext";

/**
 * Auth button shown in the app header.
 * - Anonymous: shows "Sign In" link
 * - Authenticated: shows user initials + dropdown (Profile, Sign Out)
 */
export function AuthButton() {
    const t = useTranslations("Auth");
    const { user, signOut, loading } = useAuth();
    const [open, setOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    // Close dropdown on outside click
    useEffect(() => {
        function onPointerDown(e: PointerEvent) {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, []);

    if (loading) return null;

    if (!user) {
        return (
            <Link href="/auth/login" className="ui-btn-quiet">
                {t("signIn")}
            </Link>
        );
    }

    // Prefer the profile picture (Google users carry one; email users can
    // set display_name on the profile page); fall back to initials.
    const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
    const avatarUrl = meta.avatar_url || meta.picture || null;
    const displayName = meta.display_name || meta.full_name || meta.name || null;
    const initials = (displayName
        ? displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("")
        : (user.email ?? "?").split("@")[0].slice(0, 2)
    ).toUpperCase();

    return (
        <div ref={menuRef} className="account">
            <button
                type="button"
                className="account-avatar"
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label={displayName ?? user.email ?? undefined}
                onClick={() => setOpen((v) => !v)}
            >
                {avatarUrl ? (
                    /* remote avatar hosts (Google) aren't in next/image's allowlist */
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarUrl} alt="" width={32} height={32} referrerPolicy="no-referrer" />
                ) : (
                    initials
                )}
            </button>

            {open && (
                <div role="menu" className="account-menu">
                    <p>{user.email}</p>
                    <Link href="/profile" role="menuitem" onClick={() => setOpen(false)}>
                        {t("profile")}
                    </Link>
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); signOut(); }}>
                        {t("signOut")}
                    </button>
                </div>
            )}
        </div>
    );
}
