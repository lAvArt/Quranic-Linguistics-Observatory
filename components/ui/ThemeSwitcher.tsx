"use client";

import { useTranslations } from "next-intl";
import Icon from "@/components/ui/Icon";

interface ThemeSwitcherProps {
    theme: "light" | "dark";
    onThemeChange: (theme: "light" | "dark") => void;
}

export default function ThemeSwitcher({ theme, onThemeChange }: ThemeSwitcherProps) {
    const t = useTranslations('VisualizationSwitcher'); // Reusing existing translations for simplicity

    return (
        <div className="ui-segment">
            <button
                type="button"
                onClick={() => onThemeChange("light")}
                aria-label={t('lightTheme')}
                title={t('lightTheme')}
                aria-pressed={theme === "light"}
            >
                <Icon name="sun" size={18} />
            </button>
            <button
                type="button"
                onClick={() => onThemeChange("dark")}
                aria-label={t('darkTheme')}
                title={t('darkTheme')}
                aria-pressed={theme === "dark"}
            >
                <Icon name="moon" size={18} />
            </button>
        </div>
    );
}
