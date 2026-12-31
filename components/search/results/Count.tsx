"use client";

import { useLocale } from "next-intl";
import styles from "@/components/search/search.module.css";

export function Count({ n }: { n: number }) {
  const locale = useLocale();
  return <span className={styles.count}>{new Intl.NumberFormat(locale).format(n)}</span>;
}
