import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { DatasetsPage } from "./pages/DatasetsPage";
import { ExperimentLabPage } from "./pages/ExperimentLabPage";
import { FindingsPage } from "./pages/FindingsPage";
import { LimitationsPage } from "./pages/LimitationsPage";
import { MethodsPage } from "./pages/MethodsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PerformancePage } from "./pages/PerformancePage";
import { ResultsExplorerPage } from "./pages/ResultsExplorerPage";
import { RunResultsPage } from "./pages/RunResultsPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/methods" element={<MethodsPage />} />
          <Route path="/datasets" element={<DatasetsPage />} />
          <Route path="/experiment" element={<ExperimentLabPage />} />
          <Route path="/results" element={<ResultsExplorerPage />} />
          <Route path="/results/:runId" element={<RunResultsPage />} />
          <Route path="/insights" element={<Navigate to="/insights/findings" replace />} />
          <Route path="/insights/performance" element={<PerformancePage />} />
          <Route path="/insights/findings" element={<FindingsPage />} />
          <Route path="/insights/limitations" element={<LimitationsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
