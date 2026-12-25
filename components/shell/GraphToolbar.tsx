"use client";

import type { ComponentProps, RefObject } from "react";
import { useTranslations } from "next-intl";
import LexicalColorSwitch from "@/components/shell/LexicalColorSwitch";
import DisplaySettingsPanel from "@/components/ui/DisplaySettingsPanel";
import Icon from "@/components/ui/Icon";
import VizExportMenu from "@/components/ui/VizExportMenu";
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

function TableToggle({ showTable, onToggleTable }: Pick<VizControlsProps, "showTable" | "onToggleTable">) {
  const t = useTranslations("VizTable");
  return (
    <button type="button" className="ui-control viz-table-toggle" aria-pressed={showTable} onClick={onToggleTable}>
      <Icon name="table" size={18} />
      {t("toggle")}
    </button>
  );
}

/** What can be done with any view, in the phone's controls sheet. */
export function SheetVizControls({ lexicalColorMode, setLexicalColorMode, mainVizRef, vizMode, selectedSurahId, ...table }: VizControlsProps) {
  return (
    <div className="sheet-tools mobile-only">
      <LexicalColorSwitch mode={lexicalColorMode} onChange={setLexicalColorMode} />
      <VizExportMenu targetRef={mainVizRef} vizMode={vizMode} selectedSurahId={selectedSurahId} />
      {hasVizTable(vizMode) && <TableToggle {...table} />}
    </div>
  );
}

/**
 * The same under the view on a desktop, with the settings. It stands before
 * the view in the document and the table button is last, so a keyboard reader
 * who turns the table on is next to it.
 */
export default function GraphToolbar({
  lexicalColorMode,
  setLexicalColorMode,
  mainVizRef,
  vizMode,
  selectedSurahId,
  settings,
  ...table
}: VizControlsProps & { settings: ComponentProps<typeof DisplaySettingsPanel> }) {
  return (
    <div className="graph-toolbar desktop-only" data-tour-id="graph-toolbar">
      <div className="graph-toolbar-inner">
        <LexicalColorSwitch mode={lexicalColorMode} onChange={setLexicalColorMode} />
        <VizExportMenu targetRef={mainVizRef} vizMode={vizMode} selectedSurahId={selectedSurahId} />
        <DisplaySettingsPanel {...settings} />
        {hasVizTable(vizMode) && <TableToggle {...table} />}
      </div>
    </div>
  );
}
