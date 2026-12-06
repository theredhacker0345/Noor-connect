import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import i18nInstance from "@/lib/i18n-new";

/**
 * Merge build-time translated fields into the English content by stable id.
 * Falls back to the original data while loading or when a locale is missing.
 */
export function useLocalizedContent<T extends Record<string, any>>(name: string, base: T[]): T[] {
  const { i18n } = useTranslation(undefined, { i18n: i18nInstance });
  const language = i18n.language || "en";
  const [translated, setTranslated] = useState<Record<string, any>[] | null>(null);

  useEffect(() => {
    let alive = true;
    setTranslated(null);
    if (language === "en") return;
    const baseUrl = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
    fetch(`${baseUrl}/content/${language}/${name}`, { cache: "no-store" })
      .then((res) => (res.ok || res.status === 304 ? res.json() : null))
      .then((data) => { if (alive) setTranslated(data); })
      .catch(() => {});
    return () => { alive = false; };
  }, [language, name]);

  return useMemo(() => {
    if (!translated) return base;
    const byId = new Map(translated.map((row) => [String(row.id ?? row.number), row]));
    return base.map((item) => ({
      ...item,
      ...(byId.get(String(item.id ?? item.number)) ?? {}),
    })) as T[];
  }, [base, translated]);
}
