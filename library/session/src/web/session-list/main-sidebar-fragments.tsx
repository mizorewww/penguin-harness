import type { SessionInfo } from "@prismshadow/penguin-server/api";
import { shownRows, type RowMarks, type RowExtensions } from "./row-actions";
import { sessionListDeps } from "./deps";
import { useModuleGates } from "@prismshadow/penguin-web/internal";
import { createContext, useMemo, type ReactNode } from "react";

export const MainRowExtensions = createContext<{
  rows: RowExtensions;
  marks: (session: SessionInfo) => RowMarks;
} | null>(null);

export function MainSessionListSection({ sessionList }: { sessionList?: ReactNode }) {
  const { rows: contributed, useRowMarks } = sessionListDeps.useDeps();
  const marks = useRowMarks();
  // The entries of a module waiting for its server module come and go with it.
  const gates = useModuleGates();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `gates` is what says the gates moved
  const rows = useMemo(() => shownRows(contributed), [contributed, gates]);
  const extValue = useMemo(() => ({ rows, marks }), [rows, marks]);
  return <MainRowExtensions.Provider value={extValue}>{sessionList}</MainRowExtensions.Provider>;
}
