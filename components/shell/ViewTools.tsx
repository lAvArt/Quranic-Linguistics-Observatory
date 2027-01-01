"use client";

import type { ComponentProps, RefObject } from "react";
import { useTranslations } from "next-intl";
import LexicalColorSwitch from "@/components/shell/LexicalColorSwitch";
import DisplaySettingsPanel from "@/components/ui/DisplaySettingsPanel";
import Icon from "@/components/ui/Icon";
import VizExportMenu from "@/components/ui/VizExportMenu";
import { vizCatalogEntry } from "@/lib/config/vizCatalog";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import type { LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { hasVizTable } from "@/lib/viz/tableModel";

export interface VizControlsProps {
  lexicalColorMode: LexicalColorMode;
  setLexicalColorMode: (mode: LexicalColorMode) => void;
  mainVizRef: RefObject<HTMLElement | null>;
  vizMode: VisualizationMode;
  selectedSurahId: number;
  showTable: boolean;
  onToggleTable: () => void;
}

/**
 * What can be done with any view, at the top of its options: how it is
 * coloured (only where the view has such a choice), saving it, the display
 * settings and the numbers as a table. The view's own controls follow, through
 * the portal. The table button is last, so a keyboard reader who turns the
 * table on is next to it.
 */
export default function ViewTools({
  lexicalColorMode,
  setLexicalColorMode,
  mainVizRef,
  vizMode,
  selectedSurahId,
  showTable,
  onToggleTable,
  settings,
}: VizControlsProps & { settings?: ComponentProps<typeof DisplaySettingsPanel> }) {
  const t = useTranslations("VizTable");
  return (
    <div className="sheet-tools" data-testid="view-tools">
      {vizCatalogEntry(vizMode)?.colours && <LexicalColorSwitch mode={lexicalColorMode} onChange={setLexicalColorMode} />}
      <VizExportMenu targetRef={mainVizRef} vizMode={vizMode} selectedSurahId={selectedSurahId} />
      {settings && <DisplaySettingsPanel {...settings} labelled />}
      {hasVizTable(vizMode) && (
        <button type="button" className="ui-control viz-table-toggle" aria-pressed={showTable} onClick={onToggleTable}>
          <Icon name="table" size={18} />
          {t("toggle")}
        </button>
      )}
    </div>
  );
}
