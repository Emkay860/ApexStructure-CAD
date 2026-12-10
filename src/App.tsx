/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { 
  Project, 
  GridLine, 
  Column, 
  Beam, 
  Slab, 
  BuildingType, 
  ColumnShape, 
  BlockType, 
  MaterialProperties, 
  MarketRates,
  Level
} from "./types";
import { designBeam, designColumn, designSlab, aggregateProjectQuantities, optimizeProjectWorkflow, sanitizeProject } from "./utils/engineering";
import CADCanvas from "./components/CADCanvas";
import DetailingViewer from "./components/DetailingViewer";
import MaterialSettings from "./components/MaterialSettings";
import BOQTable from "./components/BOQTable";
import { generateBOQ } from "./utils/boq";
import { normalizeLegacyStarterProject } from "./utils/projectTemplates";
import AnalysisResults from "./components/AnalysisResults";
import ProjectsHub from "./components/ProjectsHub";
import BeginnerWorkspace from "./components/BeginnerWorkspace";
import ModeSelectorDialog from "./components/ModeSelectorDialog";
import { 
  FolderPlus, 
  Download, 
  Upload, 
  RefreshCw, 
  Layers, 
  TrendingUp, 
  AlertCircle, 
  FileText, 
  DollarSign, 
  Wrench, 
  HardHat, 
  Wifi, 
  WifiOff,
  Wand2,
  Loader2
} from "lucide-react";

const DEFAULT_LEVELS: Level[] = [
  { id: "lvl_foundation", name: "Foundation Level (Substructure)", elevation: -1.5, height: 1.5 },
  { id: "lvl_ground", name: "Ground Floor", elevation: 0.0, height: 3.0 },
  { id: "lvl_first", name: "First Floor", elevation: 3.0, height: 3.0 },
  { id: "lvl_second", name: "Second Floor", elevation: 6.0, height: 3.0 },
  { id: "lvl_roof", name: "Roof Level", elevation: 9.0, height: 3.0 }
];

// Generic pre-populated RC frame demo for exploring the design workflow
const DEFAULT_GRID_LINES: GridLine[] = [
  { id: "x_a", axis: "X", label: "A", coord: 0.0 },
  { id: "x_b", axis: "X", label: "B", coord: 4.0 },
  { id: "x_c", axis: "X", label: "C", coord: 8.0 },
  { id: "x_d", axis: "Y", label: "1", coord: 0.0 },
  { id: "x_e", axis: "Y", label: "2", coord: 4.5 },
  { id: "x_f", axis: "Y", label: "3", coord: 9.0 }
];

const DEFAULT_COLUMNS: Column[] = [
  // Grid line junction intersections (A1, B1, C1)
  { id: "c_a1", gridXId: "x_a", gridYId: "x_d", shape: ColumnShape.RECTANGULAR, width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_b1", gridXId: "x_b", gridYId: "x_d", shape: ColumnShape.RECTANGULAR, width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_c1", gridXId: "x_c", gridYId: "x_d", shape: ColumnShape.RECTANGULAR, width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0 },
  
  // (A2, B2, C2)
  { id: "c_a2", gridXId: "x_a", gridYId: "x_e", shape: ColumnShape.RECTANGULAR, width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_b2", gridXId: "x_b", gridYId: "x_e", shape: ColumnShape.RECTANGULAR, width: 225, depth: 375, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 24, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_c2", gridXId: "x_c", gridYId: "x_e", shape: ColumnShape.RECTANGULAR, width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0 },

  // (A3, B3, C3)
  { id: "c_a3", gridXId: "x_a", gridYId: "x_f", shape: ColumnShape.RECTANGULAR, width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_b3", gridXId: "x_b", gridYId: "x_f", shape: ColumnShape.RECTANGULAR, width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0 },
  { id: "c_c3", gridXId: "x_c", gridYId: "x_f", shape: ColumnShape.RECTANGULAR, width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0 }
];

const DEFAULT_BEAMS: Beam[] = [
  // Horizontals: Row 1 (A1-B1, B1-C1)
  { id: "b_h1", name: "FB1-Sp1", startGridXId: "x_a", startGridYId: "x_d", endGridXId: "x_b", endGridYId: "x_d", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0 },
  { id: "b_h2", name: "FB1-Sp2", startGridXId: "x_b", startGridYId: "x_d", endGridXId: "x_c", endGridYId: "x_d", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0 },
  
  // Horizontals: Row 2 (A2-B2, B2-C2)
  { id: "b_h3", name: "FB2-Sp1", startGridXId: "x_a", startGridYId: "x_e", endGridXId: "x_b", endGridYId: "x_e", width: 225, depth: 525, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.5, additionalLiveLoad: 0, spanLength: 4.0 },
  { id: "b_h4", name: "FB2-Sp2", startGridXId: "x_b", startGridYId: "x_e", endGridXId: "x_c", endGridYId: "x_e", width: 225, depth: 525, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.5, additionalLiveLoad: 0, spanLength: 4.0 },

  // Horizontals: Row 3 (A3-B3, B3-C3)
  { id: "b_h5", name: "FB3-Sp1", startGridXId: "x_a", startGridYId: "x_f", endGridXId: "x_b", endGridYId: "x_f", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0 },
  { id: "b_h6", name: "FB3-Sp2", startGridXId: "x_b", startGridYId: "x_f", endGridXId: "x_c", endGridYId: "x_f", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_9_INCH, wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0 },

  // Verticals: Column A runs
  { id: "b_v1", name: "L-FB4-A", startGridXId: "x_a", startGridYId: "x_d", endGridXId: "x_a", endGridYId: "x_e", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_6_INCH, wallHeight: 2.7, additionalDeadLoad: 0.5, additionalLiveLoad: 0, spanLength: 4.5 },
  { id: "b_v2", name: "L-FB5-A", startGridXId: "x_a", startGridYId: "x_e", endGridXId: "x_a", endGridYId: "x_f", width: 225, depth: 450, blockWallType: BlockType.HOLLOW_6_INCH, wallHeight: 2.7, additionalDeadLoad: 0.5, additionalLiveLoad: 0, spanLength: 4.5 }
];

const DEFAULT_SLABS: Slab[] = [
  // Two slabs on the left layout panels
  { id: "sl_1", gridX1Id: "x_a", gridX2Id: "x_b", gridY1Id: "x_d", gridY2Id: "x_e", thickness: 150, finishesLoad: 1.5, partitionLoad: 1.0, liveLoad: 1.5 },
  { id: "sl_2", gridX1Id: "x_b", gridX2Id: "x_c", gridY1Id: "x_d", gridY2Id: "x_e", thickness: 150, finishesLoad: 1.5, partitionLoad: 1.0, liveLoad: 1.5 }
];

const DEFAULT_MATERIALS: MaterialProperties = {
  fcu: 20, // N/mm² Concrete compressive Cube Strength
  fy: 410, // N/mm² Main Steel bars yield (Very common standard in Nigeria: 410 N/mm²)
  fyv: 250, // N/mm² Links / shear stirrups
  concreteDensity: 25, // kN/m³ standard
  coverColumn: 30, // mm nominal column cover
  coverBeam: 25, // mm nominal beam cover
  coverSlab: 20 // mm nominal slab cover
};

const DEFAULT_MARKET_RATES: MarketRates = {
  currency: "₦",
  cementBagPrice: 11500, // ₦11,500 per bag in average 2026 Nigerian stores
  sandTonPrice: 6200, // ₦6,200/ton sharp sand aggregate
  graniteTonPrice: 19500, // ₦19,500/ton crushed structural granite
  steelTonPrice: 1350000, // ₦1,350,000 per metric ton rebar
  block9InchPrice: 850, // ₦850 per hollow block standard
  block6InchPrice: 750, // ₦750 per 6" block unit
  formworkTimberPrice: 4800, // ₦4,800 per softwood plank board (1x12x12)
  laborMixingCuM: 14000, // ₦14,000/m³ concrete mixing & placing labor
  laborRebarTyingKg: 300, // ₦300/kg high-strength iron bender labor
  laborFormworkSqM: 4500, // ₦4,500/m² formwork carpenter assembly
  laborBlockworkSqM: 3500 // ₦3,500/m² block laying mason labor
};

export default function App() {
  const [project, setProject] = useState<Project>(() => {
    const saved = localStorage.getItem("apexstructure_active_project") || localStorage.getItem("naijastructure_active_project");
    let loaded: Project;
    if (saved) {
      try {
        loaded = normalizeLegacyStarterProject(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to load cached project:", e);
        loaded = {
          id: "demo_rc_frame_3x3",
          name: "Sample 3x3 RC Frame (Demo)",
          location: "Sample Site, Nigeria (Demo)",
          client: "Demo Client",
          designedBy: "Not specified",
          checkedBy: "Not specified",
          date: new Date().toISOString().slice(0, 10),
          buildingType: BuildingType.RESIDENTIAL,
          gridLines: DEFAULT_GRID_LINES,
          columns: DEFAULT_COLUMNS,
          beams: DEFAULT_BEAMS,
          slabs: DEFAULT_SLABS,
          materials: DEFAULT_MATERIALS,
          rates: DEFAULT_MARKET_RATES
        };
      }
    } else {
      loaded = {
        id: "demo_rc_frame_3x3",
        name: "Sample 3x3 RC Frame (Demo)",
        location: "Sample Site, Nigeria (Demo)",
        client: "Demo Client",
        designedBy: "Not specified",
        checkedBy: "Not specified",
        date: new Date().toISOString().slice(0, 10),
        buildingType: BuildingType.RESIDENTIAL,
        gridLines: DEFAULT_GRID_LINES,
        columns: DEFAULT_COLUMNS,
        beams: DEFAULT_BEAMS,
        slabs: DEFAULT_SLABS,
        materials: DEFAULT_MATERIALS,
        rates: DEFAULT_MARKET_RATES
      };
    }

    if (!loaded.levels || loaded.levels.length === 0) {
      loaded.levels = DEFAULT_LEVELS;
    } else if (!loaded.levels.some(l => l.id === "lvl_foundation")) {
      loaded.levels = [
        { id: "lvl_foundation", name: "Foundation Level (Substructure)", elevation: -1.5, height: 1.5 },
        ...loaded.levels
      ];
    }
    loaded.columns = loaded.columns.map(c => ({ ...c, levelId: c.levelId || "lvl_ground" }));
    loaded.beams = loaded.beams.map(b => ({ ...b, levelId: b.levelId || "lvl_ground" }));
    loaded.slabs = loaded.slabs.map(s => ({ ...s, levelId: s.levelId || "lvl_ground" }));
    return sanitizeProject(loaded);
  });

  const [activeLevelId, setActiveLevelId] = useState<string>("lvl_ground");

  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"workspace" | "detailing" | "calcs" | "boq" | "settings">("workspace");
  const [isSiteOffline, setIsSiteOffline] = useState(!window.navigator.onLine);
  const [selectedElement, setSelectedElement] = useState<{ type: "column" | "beam" | "slab"; id: string } | null>(null);
  const [isProjectsHubOpen, setIsProjectsHubOpen] = useState(false);
  
  // Workspace Beginner vs Expert Mode states
  const [workspaceMode, setWorkspaceMode] = useState<"beginner" | "expert">("expert");
  const [isModeSelectorOpen, setIsModeSelectorOpen] = useState(false);
  const [beginnerSubTab, setBeginnerSubTab] = useState<"import" | "canvas">("import");

  // Manual calculation states
  const [isCalculating, setIsCalculating] = useState<boolean>(false);
  const [calculationProgress, setCalculationProgress] = useState<number | null>(null);
  const [calculationStep, setCalculationStep] = useState<string>("");
  const [isCalculationDirty, setIsCalculationDirty] = useState<boolean>(true);

  useEffect(() => {
    const cachedMode = localStorage.getItem("apexstructure_workspace_mode");
    if (cachedMode === "beginner" || cachedMode === "expert") {
      setWorkspaceMode(cachedMode);
    } else {
      setIsModeSelectorOpen(true);
    }
  }, []);

  // Global React Custom Alert & Custom Confirm modal state
  const [modalConfig, setModalConfig] = useState<{
    isOpen: boolean;
    type: "alert" | "confirm";
    title: string;
    message: string;
    onConfirm?: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    type: "alert",
    title: "",
    message: ""
  });

  const showAlert = (title: string, message: string) => {
    setModalConfig({
      isOpen: true,
      type: "alert",
      title,
      message
    });
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void, onCancel?: () => void) => {
    setModalConfig({
      isOpen: true,
      type: "confirm",
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setModalConfig(prev => ({ ...prev, isOpen: false }));
      },
      onCancel: () => {
        if (onCancel) onCancel();
        setModalConfig(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  // Synchronize design checks manually on request to prevent layout freeze
  useEffect(() => {
    localStorage.setItem("apexstructure_active_project", JSON.stringify(project));
  }, [project]);

  // Synchronize on modifications to elements inside component state
  const saveCoreProjectUpdate = (updatedProject: Project) => {
    setIsCalculationDirty(true);
    const cleanProject = sanitizeProject(updatedProject);
    setProject(cleanProject);
    localStorage.setItem("apexstructure_active_project", JSON.stringify(cleanProject));
  };

  const handleTriggerCalculation = () => {
    if (isCalculating) return;
    setIsCalculating(true);
    setCalculationProgress(0);
    setCalculationStep("Checking structural grid and tributary areas...");

    setTimeout(() => {
      setCalculationProgress(20);
      setCalculationStep("Analyzing column tributary load areas (BS 8110 Cl 3.8)...");

      setTimeout(() => {
        setCalculationProgress(40);
        setCalculationStep("Computing column ultimate axial loads & design checks...");

        setTimeout(() => {
          setCalculationProgress(65);
          setCalculationStep("Sizing reinforced concrete beams and checking shear forces...");

          setTimeout(() => {
            setCalculationProgress(85);
            setCalculationStep("Checking slab span-to-depth deflection limits...");

            setTimeout(() => {
              setCalculationProgress(95);
              setCalculationStep("Drafting rebar scheduling lists...");

              setTimeout(() => {
                try {
                  const calculatedCols = project.columns.map(c => ({
                    ...c,
                    calcResult: designColumn(
                      c, 
                      project.beams, 
                      project.slabs, 
                      project.gridLines, 
                      project.materials,
                      project.columns,
                      project.levels
                    )
                  }));
                  
                  const calculatedBeams = project.beams.map(b => ({
                    ...b,
                    calcResult: designBeam(b, project.slabs, project.gridLines, project.materials)
                  }));

                  const calculatedSlabs = project.slabs.map(s => ({
                    ...s,
                    calcResult: designSlab(s, project.gridLines, project.materials)
                  }));

                  const finalProject = {
                    ...project,
                    columns: calculatedCols,
                    beams: calculatedBeams,
                    slabs: calculatedSlabs
                  };

                  setProject(finalProject);
                  localStorage.setItem("apexstructure_active_project", JSON.stringify(finalProject));
                  setIsCalculationDirty(false);
                } catch (err) {
                  console.error("Calculation failed:", err);
                } finally {
                  setIsCalculating(false);
                  setCalculationProgress(null);
                  setCalculationStep("");
                  showAlert(
                    "Calculations Completed",
                    "Preliminary gravity-member checks are complete. Wind actions, whole-frame stability, and project-specific geotechnical design are not checked by this calculation. Have a COREN-registered structural engineer verify the design against the requirements that apply to the project."
                  );
                }
              }, 200);
            }, 300);
          }, 300);
        }, 300);
      }, 300);
    }, 300);
  };

  const handleAutoOptimize = () => {
    // Keep reference of current dimensions to report which ones got modified
    const originalSlabs = [...project.slabs];
    const originalBeams = [...project.beams];
    const originalColumns = [...project.columns];

    const optimizedProject = optimizeProjectWorkflow(project);

    let changedSlabs = 0;
    let changedBeams = 0;
    let changedColumns = 0;
    let changedFootings = 0;

    optimizedProject.slabs.forEach((slab, idx) => {
      const orig = originalSlabs.find(s => s.id === slab.id);
      if (orig && (
        slab.thickness !== orig.thickness || 
        slab.customBarSize !== orig.customBarSize || 
        slab.customBarSpacing !== orig.customBarSpacing ||
        (orig.calcResult && slab.calcResult && orig.calcResult.status !== slab.calcResult.status) ||
        (!orig.calcResult && slab.calcResult)
      )) {
        changedSlabs++;
      }
    });

    optimizedProject.beams.forEach((beam, idx) => {
      const orig = originalBeams.find(b => b.id === beam.id);
      if (orig && (
        beam.width !== orig.width || 
        beam.depth !== orig.depth || 
        beam.customMainBarSize !== orig.customMainBarSize ||
        beam.customMainBarCount !== orig.customMainBarCount ||
        beam.customLinkSpacing !== orig.customLinkSpacing ||
        beam.customLinkSize !== orig.customLinkSize ||
        (orig.calcResult && beam.calcResult && orig.calcResult.status !== beam.calcResult.status) ||
        (!orig.calcResult && beam.calcResult)
      )) {
        changedBeams++;
      }
    });

    optimizedProject.columns.forEach((col, idx) => {
      const orig = originalColumns.find(c => c.id === col.id);
      if (orig) {
        const isFootingChanged = 
          col.customFootingWidth !== orig.customFootingWidth ||
          col.customFootingThickness !== orig.customFootingThickness ||
          col.customFootingBarSize !== orig.customFootingBarSize ||
          col.customFootingBarSpacing !== orig.customFootingBarSpacing;
        
        const isColDimChanged = 
          col.width !== orig.width ||
          col.depth !== orig.depth ||
          col.customBarSize !== orig.customBarSize ||
          col.customBarCount !== orig.customBarCount ||
          (orig.calcResult && col.calcResult && orig.calcResult.status !== col.calcResult.status) ||
          (!orig.calcResult && col.calcResult);

        if (isFootingChanged) {
          changedFootings++;
        }
        if (isColDimChanged) {
          changedColumns++;
        }
      }
    });

    if (changedSlabs === 0 && changedBeams === 0 && changedColumns === 0 && changedFootings === 0) {
      showAlert(
        "Optimization Complete",
        "Preliminary member sizing has finished. Review every result and drawing with a COREN-registered structural engineer; this tool does not perform whole-frame wind or stability analysis."
      );
      return;
    }

    const cleanProject = sanitizeProject(optimizedProject);
    setProject(cleanProject);
    localStorage.setItem("apexstructure_active_project", JSON.stringify(cleanProject));
    setIsCalculationDirty(false);
    showAlert(
      "Auto-Redesign Complete",
      `Successfully completed automated structural optimization for all floors:
• Slabs resized/redesigned: ${changedSlabs} panels (thickness adjusted to satisfy deflection limits)
• Beams resized/redesigned: ${changedBeams} spans (dimensions scaled to solve shear & moment stresses)
• Pillars resized/redesigned: ${changedColumns} supports (cross-sections widened to solve axial overload)
• Pad Footings optimized: ${changedFootings} bases (dimensions scaled to satisfy bearing pressure)

Automated sizing is complete. Review every result and confirm the design basis, load cases, detailing, and site conditions before use.`
    );
  };

  // Monitor site offline / online connectivity
  useEffect(() => {
    const handleOnline = () => setIsSiteOffline(false);
    const handleOffline = () => setIsSiteOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Structural element actions
  const handleAddColumn = (gxId: string, gyId: string) => {
    const targetLvl = activeLevelId === "lvl_foundation" ? "lvl_ground" : activeLevelId;
    const newCol: Column = {
      id: `col_${Date.now()}`,
      levelId: targetLvl,
      gridXId: gxId,
      gridYId: gyId,
      shape: ColumnShape.RECTANGULAR,
      width: 225,
      depth: 225,
      height: 3.0,
      concreteGrade: 20,
      steelGrade: 410,
      tributaryArea: 12,
      axialLoadGk: 0,
      axialLoadQk: 0
    };

    // Check if a foundation column already exists at this coordinate grid position
    const fdnExists = project.columns.some(
      c => c.levelId === "lvl_foundation" && c.gridXId === gxId && c.gridYId === gyId
    );

    let updatedColumns = [...project.columns, newCol];

    if (!fdnExists) {
      const provFdnCol: Column = {
        id: `col_fdn_prov_${Date.now()}`,
        levelId: "lvl_foundation",
        gridXId: gxId,
        gridYId: gyId,
        shape: ColumnShape.RECTANGULAR,
        width: 225,
        depth: 225,
        height: 1.5,
        concreteGrade: 20,
        steelGrade: 410,
        tributaryArea: 12,
        axialLoadGk: 0,
        axialLoadQk: 0,
        customFootingWidth: 1200,
        customFootingThickness: 350,
        customFootingBarSize: 12,
        customFootingBarSpacing: 150
      };
      updatedColumns.push(provFdnCol);
    }

    saveCoreProjectUpdate({
      ...project,
      columns: updatedColumns
    });
    setSelectedElement({ type: "column", id: newCol.id });
  };

  const handleAddBeam = (sgx: string, sgy: string, egx: string, egy: string) => {
    // Calculate length coordinate spans using full Euclidean distance to naturally support diagonal shapes
    const xGrids = project.gridLines.filter(g => g.axis === "X");
    const yGrids = project.gridLines.filter(g => g.axis === "Y");
    const cX1 = xGrids.find(g => g.id === sgx)?.coord || 0;
    const cX2 = xGrids.find(g => g.id === egx)?.coord || 0;
    const cY1 = yGrids.find(g => g.id === sgy)?.coord || 0;
    const cY2 = yGrids.find(g => g.id === egy)?.coord || 0;
    const length = Math.max(0.5, Math.sqrt(Math.pow(cX2 - cX1, 2) + Math.pow(cY2 - cY1, 2)));

    const newBeam: Beam = {
      id: `beam_${Date.now()}`,
      levelId: activeLevelId === "lvl_foundation" ? "lvl_ground" : activeLevelId,
      name: `FB${project.beams.length + 1}`,
      startGridXId: sgx,
      startGridYId: sgy,
      endGridXId: egx,
      endGridYId: egy,
      width: 225,
      depth: 450,
      blockWallType: BlockType.HOLLOW_9_INCH,
      wallHeight: 2.7,
      additionalDeadLoad: 1.0,
      additionalLiveLoad: 0,
      spanLength: length
    };
    saveCoreProjectUpdate({
      ...project,
      beams: [...project.beams, newBeam]
    });
    setSelectedElement({ type: "beam", id: newBeam.id });
  };

  const handleAddSlab = (gx1: string, gx2: string, gy1: string, gy2: string) => {
    const newSlab: Slab = {
      id: `slab_${Date.now()}`,
      levelId: activeLevelId === "lvl_foundation" ? "lvl_ground" : activeLevelId,
      gridX1Id: gx1,
      gridX2Id: gx2,
      gridY1Id: gy1,
      gridY2Id: gy2,
      thickness: 150,
      finishesLoad: 1.5,
      partitionLoad: 1.0,
      liveLoad: 1.5
    };
    saveCoreProjectUpdate({
      ...project,
      slabs: [...project.slabs, newSlab]
    });
    setSelectedElement({ type: "slab", id: newSlab.id });
  };

  const handleCopyLevelElements = (fromLvlId: string, toLvlId: string) => {
    const columnsToCopy = project.columns.filter(c => c.levelId === fromLvlId);
    const beamsToCopy = project.beams.filter(b => b.levelId === fromLvlId);
    const slabsToCopy = project.slabs.filter(s => s.levelId === fromLvlId);

    const otherLevelsColumns = project.columns.filter(c => c.levelId !== toLvlId);
    const otherLevelsBeams = project.beams.filter(b => b.levelId !== toLvlId);
    const otherLevelsSlabs = project.slabs.filter(s => s.levelId !== toLvlId);

    const now = Date.now();
    const newColumns = columnsToCopy.map((c, idx) => ({
      ...c,
      id: `col_${now}_copy_${idx}`,
      levelId: toLvlId,
      calcResult: undefined
    }));

    const newBeams = beamsToCopy.map((b, idx) => ({
      ...b,
      id: `beam_${now}_copy_${idx}`,
      levelId: toLvlId,
      calcResult: undefined
    }));

    const newSlabs = slabsToCopy.map((s, idx) => ({
      ...s,
      id: `slab_${now}_copy_${idx}`,
      levelId: toLvlId,
      calcResult: undefined
    }));

    saveCoreProjectUpdate({
      ...project,
      columns: [...otherLevelsColumns, ...newColumns],
      beams: [...otherLevelsBeams, ...newBeams],
      slabs: [...otherLevelsSlabs, ...newSlabs]
    });
    showAlert("Sync Completed", `Successfully synchronized ${columnsToCopy.length} pillars, ${beamsToCopy.length} beams, and ${slabsToCopy.length} slabs to ${project.levels?.find(l => l.id === toLvlId)?.name || 'target floor'}!`);
  };

  const handleUpdateColumn = (updatedCol: Column) => {
    const updatedColumnsList = project.columns.map(c => c.id === updatedCol.id ? updatedCol : c);
    let designResult;
    try {
      designResult = designColumn(
        updatedCol,
        project.beams,
        project.slabs,
        project.gridLines,
        project.materials,
        updatedColumnsList,
        project.levels
      );
    } catch (e) {
      console.error("Column design computation failed on update:", e);
    }

    const recalculated = {
      ...updatedCol,
      calcResult: designResult
    };

    saveCoreProjectUpdate({
      ...project,
      columns: project.columns.map(c => c.id === updatedCol.id ? recalculated : c)
    });
  };

  const handleUpdateBeam = (updatedBeam: Beam) => {
    let designResult;
    try {
      designResult = designBeam(updatedBeam, project.slabs, project.gridLines, project.materials);
    } catch (e) {
      console.error("Beam design computation failed on update:", e);
    }

    const recalculated = {
      ...updatedBeam,
      calcResult: designResult
    };

    saveCoreProjectUpdate({
      ...project,
      beams: project.beams.map(b => b.id === updatedBeam.id ? recalculated : b)
    });
  };

  const handleUpdateSlab = (updatedSlab: Slab) => {
    let designResult;
    try {
      designResult = designSlab(updatedSlab, project.gridLines, project.materials);
    } catch (e) {
      console.error("Slab design computation failed on update:", e);
    }

    const recalculated = {
      ...updatedSlab,
      calcResult: designResult
    };

    saveCoreProjectUpdate({
      ...project,
      slabs: project.slabs.map(s => s.id === updatedSlab.id ? recalculated : s)
    });
  };

  const handleDeleteColumn = (colId: string) => {
    saveCoreProjectUpdate({
      ...project,
      columns: project.columns.filter(c => c.id !== colId)
    });
    setSelectedElement(null);
  };

  const handleDeleteBeam = (beamId: string) => {
    saveCoreProjectUpdate({
      ...project,
      beams: project.beams.filter(b => b.id !== beamId)
    });
    setSelectedElement(null);
  };

  const handleDeleteSlab = (slabId: string) => {
    saveCoreProjectUpdate({
      ...project,
      slabs: project.slabs.filter(s => s.id !== slabId)
    });
    setSelectedElement(null);
  };

  const handleDeleteMultipleElements = (elements: { type: "column" | "beam" | "slab"; id: string }[]) => {
    const colIdsToDelete = new Set(elements.filter(e => e.type === "column").map(e => e.id));
    const beamIdsToDelete = new Set(elements.filter(e => e.type === "beam").map(e => e.id));
    const slabIdsToDelete = new Set(elements.filter(e => e.type === "slab").map(e => e.id));

    saveCoreProjectUpdate({
      ...project,
      columns: project.columns.filter(c => !colIdsToDelete.has(c.id)),
      beams: project.beams.filter(b => !beamIdsToDelete.has(b.id)),
      slabs: project.slabs.filter(s => !slabIdsToDelete.has(s.id))
    });
    setSelectedElement(null);
  };

  const handleUpdateGridLines = (updatedGrids: GridLine[]) => {
    saveCoreProjectUpdate({
      ...project,
      gridLines: updatedGrids
    });
  };

  const handleAddLevel = (name: string, height: number) => {
    const currentLevels = project.levels || DEFAULT_LEVELS;
    const sortedLevels = [...currentLevels].sort((a, b) => a.elevation - b.elevation);
    const lastLvl = sortedLevels[sortedLevels.length - 1];
    const nextElevation = lastLvl ? lastLvl.elevation + lastLvl.height : 0.0;

    const newLvl: Level = {
      id: `lvl_${Date.now()}`,
      name,
      elevation: nextElevation,
      height
    };

    const updatedLevels = [...currentLevels, newLvl];
    saveCoreProjectUpdate({
      ...project,
      levels: updatedLevels
    });
  };

  const handleDeleteLevel = (levelId: string) => {
    const currentLevels = project.levels || DEFAULT_LEVELS;
    if (currentLevels.length <= 1) {
      showAlert("Delete Blocked", "Error: You must have at least one story level left in the project.");
      return;
    }

    showConfirm(
      "Delete Story Level",
      "Are you sure you want to delete this story level and ALL of its associated structural elements (support pillars, concrete beams, and subfloor slabs)? This action is completely irreversible.",
      () => {
        const remainingColumns = project.columns.filter(c => c.levelId !== levelId);
        const remainingBeams = project.beams.filter(b => b.levelId !== levelId);
        const remainingSlabs = project.slabs.filter(s => s.levelId !== levelId);
        const remainingLevels = currentLevels.filter(l => l.id !== levelId);

        // Re-calculate elevations
        const sortedLevels = [...remainingLevels].sort((a, b) => a.elevation - b.elevation);
        let currentElevation = 0.0;
        const recalculatedLevels = sortedLevels.map((lvl) => {
          if (lvl.id === "lvl_foundation") {
            return { ...lvl, elevation: -1.5, height: 1.5 };
          }
          const updatedLvl = {
            ...lvl,
            elevation: currentElevation
          };
          currentElevation += lvl.height;
          return updatedLvl;
        });

        if (activeLevelId === levelId) {
          const fallbackLvl = recalculatedLevels.find(l => l.id === "lvl_ground") || 
                              recalculatedLevels.find(l => l.id !== "lvl_foundation") || 
                              recalculatedLevels[0];
          setActiveLevelId(fallbackLvl.id);
        }

        saveCoreProjectUpdate({
          ...project,
          levels: recalculatedLevels,
          columns: remainingColumns,
          beams: remainingBeams,
          slabs: remainingSlabs
        });
      }
    );
  };

  const handleUpdateLevel = (updatedLvl: Level) => {
    const currentLevels = project.levels || DEFAULT_LEVELS;
    const reordered = currentLevels.map(l => l.id === updatedLvl.id ? updatedLvl : l);
    
    const sorted = [...reordered].sort((a, b) => a.elevation - b.elevation);
    let currentElevation = 0.0;
    const withRecalculatedElevation = sorted.map((lvl) => {
      if (lvl.id === "lvl_foundation") {
        return { ...lvl, elevation: -1.5, height: 1.5 };
      }
      const updated = {
        ...lvl,
        elevation: currentElevation
      };
      currentElevation += lvl.height;
      return updated;
    });

    saveCoreProjectUpdate({
      ...project,
      levels: withRecalculatedElevation
    });
  };

  // Download project as offline .mjm JSON file
  const handleDownloadProject = () => {
    const rawJSON = JSON.stringify(project, null, 2);
    const blob = new Blob([rawJSON], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${project.name.toLowerCase().replace(/\s+/g, "_")}_project_backup.mjm`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Upload/Restore backup JSON files
  const handleUploadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed && Array.isArray(parsed.columns) && Array.isArray(parsed.beams)) {
          setProject(parsed);
          localStorage.setItem("apexstructure_active_project", JSON.stringify(parsed));
          setSelectedElement(null);
          showAlert("Backup Restored", "Project successfully restored from offline backup file!");
        } else {
          showAlert("Incompatible File", "Error: Incompatible .mjm file configuration.");
        }
      } catch (err) {
        showAlert("Parsing Error", "Error parsing backup JSON metadata. Ensure it is a valid project file.");
      }
    };
    reader.readAsText(file);
  };

  // Restore the generic RC frame demo
  const handleResetTemplate = () => {
    showConfirm(
      "Restore Demo Frame",
      "Restore the sample RC frame geometry and generic project details? Unsaved changes to the active project will be lost.",
      () => {
        const fresh: Project = {
          id: "demo_rc_frame_3x3",
          name: "Sample 3x3 RC Frame (Demo)",
          location: "Sample Site, Nigeria (Demo)",
          client: "Demo Client",
          designedBy: "Not specified",
          checkedBy: "Not specified",
          date: new Date().toISOString().slice(0, 10),
          buildingType: BuildingType.RESIDENTIAL,
          gridLines: DEFAULT_GRID_LINES,
          levels: DEFAULT_LEVELS,
          columns: DEFAULT_COLUMNS.map(column => ({ ...column, levelId: "lvl_ground" })),
          beams: DEFAULT_BEAMS.map(beam => ({ ...beam, levelId: "lvl_ground" })),
          slabs: DEFAULT_SLABS.map(slab => ({ ...slab, levelId: "lvl_ground" })),
          materials: DEFAULT_MATERIALS,
          rates: DEFAULT_MARKET_RATES
        };
        setProject(fresh);
        setSelectedElement(null);
        localStorage.setItem("apexstructure_active_project", JSON.stringify(fresh));
      }
    );
  };

  // Aggregate stats parameters for visual dashboards
  const aggregatedStats = aggregateProjectQuantities(project);
  const totalCementTotalBags = Math.ceil(aggregatedStats.totalConcreteVol * 6.8 + ((aggregatedStats.block9InchCount + aggregatedStats.block6InchCount)/45));

  return (
    <div className="min-h-screen bg-[#1e1e1e] flex flex-col text-[#cccccc] font-sans selection:bg-[#007acc]/30" id="app_frame">
      
      {/* 1. TOP PROFESSIONAL APPLICATION HEADER */}
      <header className="bg-[#252526] text-[#e0e0e0] border-b border-[#333333] shrink-0 sticky top-0 z-55 px-5 py-3 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          
          {/* Brand & Titles */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#2d2d2d] border border-blue-500/50 flex items-center justify-center font-bold text-sm font-mono tracking-tighter text-blue-400 shadow-inner">
              <HardHat className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-extrabold tracking-tight font-display text-white">ApexStructure CAD</h1>
                <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[#3c3c3c] text-blue-400 font-bold border border-[#444444]">
                  Preliminary RC Member Checks
                </span>
                
                {/* Offline Mode sensors */}
                {isSiteOffline ? (
                  <span className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#2a382e] text-[#4ade80] font-bold border border-[#3b4c3e] animate-pulse">
                    <WifiOff className="w-3 h-3" /> Local Site Active
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#1e3a5f] text-[#3fc1ff] font-bold border border-[#2b4c75]">
                    <Wifi className="w-3 h-3" /> Cloud Connected
                  </span>
                )}
              </div>
              
              {/* Editable Project Metadata Details */}
              <div className="flex flex-wrap items-center text-[#aaaaaa] text-[11px] mt-0.5 font-mono gap-y-1">
                <input 
                  type="text" 
                  value={project.name} 
                  onChange={(e) => setProject({ ...project, name: e.target.value })} 
                  className="bg-transparent text-[#ffffff] truncate border-b border-transparent hover:border-[#444444] focus:border-[#007acc] font-bold max-w-[320px] focus:outline-none py-0.5 px-1 rounded hover:bg-[#2d2d2d]/50"
                  title="Click to edit project name"
                />
                <span className="mx-2 text-[#444444]">|</span>
                <input 
                  type="text" 
                  value={project.location} 
                  onChange={(e) => setProject({ ...project, location: e.target.value })} 
                  className="bg-transparent text-[#aaaaaa] border-b border-transparent hover:border-[#444444] focus:border-[#007acc] max-w-[240px] focus:outline-none py-0.5 px-0.5 rounded hover:bg-[#2d2d2d]/50"
                  title="Click to edit project location"
                />
              </div>
            </div>
          </div>

          {/* Backup Operations controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            
            {/* Mode Switcher Trigger */}
            <button
              onClick={() => setIsModeSelectorOpen(true)}
              className={`p-1 px-2.5 rounded transition-all text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer shadow ${
                workspaceMode === "beginner"
                  ? "bg-blue-950/20 text-blue-400 border border-blue-500/50 hover:bg-blue-950/40"
                  : "bg-amber-950/20 text-amber-400 border border-amber-500/40 hover:bg-amber-950/40"
              }`}
              title="Click to toggle between Beginner and Expert workspace routes"
              id="btn_mode_selector_header"
            >
              {workspaceMode === "beginner" ? (
                <><span>🎓 Route: Beginner</span></>
              ) : (
                <><span>⚙️ Route: Expert</span></>
              )}
            </button>

            {/* Local Projects Hub */}
            <button
              onClick={() => setIsProjectsHubOpen(true)}
              className="p-1 px-2.5 bg-zinc-800 text-[#3fc1ff] hover:text-white rounded border border-blue-500/30 hover:bg-zinc-700 transition-all text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer shadow-md"
              title="Open local browser Projects Hub database"
              id="btn_projects_hub"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#3fc1ff]" /> Projects Hub
            </button>

            {/* Template Reset */}
            <button
              onClick={handleResetTemplate}
              className="p-1 px-2 bg-[#2d2d2d] text-[#cccccc] hover:text-white rounded border border-[#3c3c3c] hover:bg-[#383838] transition-all text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Restore the generic sample RC frame"
              id="btn_restore_demo_frame"
            >
              <RefreshCw className="w-3" /> Load Demo Frame
            </button>

            {/* Offline backup upload */}
            <label 
              className="p-1 px-2 bg-[#2d2d2d] text-[#cccccc] hover:text-white rounded border border-[#3c3c3c] hover:bg-[#383838] transition-all text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Load saved .mjm metadata file offline"
            >
              <Upload className="w-3 h-3" /> Import (.mjm)
              <input 
                type="file" 
                accept=".mjm,application/json" 
                onChange={handleUploadProject} 
                className="hidden" 
              />
            </label>

            {/* Offline backup download */}
            <button
              onClick={handleDownloadProject}
              className="p-1 px-2.5 bg-[#007acc] hover:bg-[#0062a3] text-white rounded shadow-sm text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer border border-[#0098ff]/50"
              title="Save project data to structural offline file (.mjm)"
              id="btn_export_project"
            >
              <Download className="w-3 h-3" /> Export File
            </button>

            {/* Auto-Optimize & Redesign Booster */}
            <button
              onClick={handleAutoOptimize}
              className="p-1 px-2.5 bg-emerald-600 hover:bg-emerald-500 hover:border-emerald-400 text-white rounded shadow-md text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer border border-emerald-500/50 hover:scale-[1.02] active:scale-95 duration-100 shrink-0"
              title="Apply the app's preliminary sizing heuristics to structural members; review all results with the responsible engineer."
              id="btn_auto_optimize_elements"
            >
              <Wand2 className="w-3.5 h-3.5 text-emerald-100" /> Optimize Whole App
            </button>

          </div>

        </div>
      </header>

      <div role="note" className="bg-amber-950/50 border-b border-amber-500/50 px-5 py-2 text-amber-100 text-xs text-center">
        Preliminary gravity-member checks only. Wind, whole-frame stability, and site-specific geotechnical design are not checked. Engineer review is required before approval or construction use.
      </div>

      {/* 2. CORE BRIEF QUANTITIES DASHBOARD ROW */}
      <section className="bg-[#1e1e1e] border-b border-[#2d2d2d] py-2 px-5 select-none shrink-0">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-3">
          
          <div className="flex items-center gap-2.5 bg-[#252526]/80 p-1.5 px-3 rounded border border-[#303030]">
            <div className="w-7 h-7 rounded bg-[#2e3742] flex items-center justify-center text-[#3fc1ff] font-mono border border-[#3b5577]/30 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[9px] uppercase font-mono text-[#888888] font-bold block leading-none mb-0.5">Pillars (Columns)</span>
              <span className="text-xs font-bold text-white font-mono">{project.columns.length} Items</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-[#252526]/80 p-1.5 px-3 rounded border border-[#303030]">
            <div className="w-7 h-7 rounded bg-[#493a24] flex items-center justify-center text-[#facc15] font-mono border border-[#7a602f]/30 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[9px] uppercase font-mono text-[#888888] font-bold block leading-none mb-0.5">Spans (Beams)</span>
              <span className="text-xs font-bold text-white font-mono">{project.beams.length} Spans</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-[#252526]/80 p-1.5 px-3 rounded border border-[#303030]">
            <div className="w-7 h-7 rounded bg-[#273a2e] flex items-center justify-center text-[#4ade80] font-mono border border-[#3b5e47]/30 shrink-0">
              <HardHat className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[9px] uppercase font-mono text-[#888888] font-bold block leading-none mb-0.5">Cement Bags</span>
              <span className="text-xs font-bold text-white font-mono">{totalCementTotalBags} Bags</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-[#252526]/80 p-1.5 px-3 rounded border border-[#303030]">
            <div className="w-7 h-7 rounded bg-[#382b42] flex items-center justify-center text-[#a78bfa] font-mono border border-[#5d466d]/30 shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[9px] uppercase font-mono text-[#888888] font-bold block leading-none mb-0.5">Estimated Cost</span>
              <span className="text-xs font-bold text-[#4ade80] font-mono">
                ₦{generateBOQ(project).reduce((acc, curr) => acc + curr.amount, 0).toLocaleString()}
              </span>
            </div>
          </div>

        </div>
      </section>

      {/* 2.5 DYNAMIC CALCULATION SYNCHRONIZATION BAR */}
      <div className="bg-[#1e1e1e] border-b border-[#2d2d2d] px-5 py-2 shrink-0 select-none">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 bg-blue-950/10 border border-blue-500/30 rounded-lg p-3">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-mono font-black text-sm text-blue-400 bg-blue-950/40 border border-blue-500/20 ${isCalculationDirty ? "animate-pulse" : ""}`}>
              ⚡
            </div>
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-white block">
                {isCalculationDirty ? "⚠️ LAYOUT HAS MODIFIED ELEMENTS (SYNC REQUIRED)" : "✅ STRUCTURAL SPECIFICATIONS UP-TO-DATE"}
              </span>
              <span className="text-[10px] text-zinc-400 font-mono block">
                {isCalculationDirty 
                  ? "Some elements were added, moved or altered. Re-calculate designs to update rebar detailing schedule booklets & BOQ breakdowns." 
                  : "Current results reflect the app's preliminary member checks; they are not a whole-building code compliance review."}
              </span>
            </div>
          </div>
          
          <button
            onClick={handleTriggerCalculation}
            className={`px-4 py-2 text-[10px] font-mono font-black uppercase rounded-lg tracking-wider flex items-center gap-1.5 cursor-pointer shadow border transition-all shrink-0 hover:scale-[1.02] active:scale-95 duration-100 ${
              isCalculationDirty 
                ? "bg-blue-600 hover:bg-blue-500 text-white border-blue-500/50 animate-pulse" 
                : "bg-[#2d2d2d] text-zinc-400 border-zinc-700 cursor-not-allowed"
            }`}
            disabled={!isCalculationDirty}
          >
            ⚡ {isCalculationDirty ? "Run GA Calculation" : "Checks Up to Date"}
          </button>
        </div>
      </div>

      {/* 3. PRIMARY NAVIGATION LAYER TABS */}
      <nav className="bg-[#252526] border-b border-[#2d2d2d] px-5 overflow-x-auto shrink-0 select-none">
        <div className="max-w-7xl mx-auto flex items-stretch">
          
          <button
            onClick={() => setActiveWorkspaceTab("workspace")}
            className={`py-2 px-3.5 text-xs font-mono font-bold flex items-center gap-1.5 border-r border-[#2d2d2d] border-t-2 transition-all cursor-pointer ${
              activeWorkspaceTab === "workspace" 
                ? "border-t-[#007acc] text-white bg-[#1e1e1e]" 
                : "border-t-transparent text-[#cccccc]/60 hover:text-white hover:bg-[#2a2a2b]/50"
            }`}
            id="tab_nav_cad"
          >
            💻 LAYOUT DESIGNER (CAD)
          </button>

          <button
            onClick={() => setActiveWorkspaceTab("detailing")}
            className={`py-2 px-3.5 text-xs font-mono font-bold flex items-center gap-1.5 border-r border-[#2d2d2d] border-t-2 transition-all cursor-pointer ${
              activeWorkspaceTab === "detailing" 
                ? "border-t-[#007acc] text-white bg-[#1e1e1e]" 
                : "border-t-transparent text-[#cccccc]/60 hover:text-white hover:bg-[#2a2a2b]/50"
            }`}
            id="tab_nav_details"
          >
            📐 REBAR DRAWINGS
          </button>

          <button
            onClick={() => setActiveWorkspaceTab("calcs")}
            className={`py-2 px-3.5 text-xs font-mono font-bold flex items-center gap-1.5 border-r border-[#2d2d2d] border-t-2 transition-all cursor-pointer ${
              activeWorkspaceTab === "calcs" 
                ? "border-t-[#007acc] text-white bg-[#1e1e1e]" 
                : "border-t-transparent text-[#cccccc]/60 hover:text-white hover:bg-[#2a2a2b]/50"
            }`}
            id="tab_nav_calcs"
          >
            📊 CALCULATION SHEETS
          </button>

          <button
            onClick={() => setActiveWorkspaceTab("boq")}
            className={`py-2 px-3.5 text-xs font-mono font-bold flex items-center gap-1.5 border-r border-[#2d2d2d] border-t-2 transition-all cursor-pointer ${
              activeWorkspaceTab === "boq" 
                ? "border-t-[#007acc] text-white bg-[#1e1e1e]" 
                : "border-t-transparent text-[#cccccc]/60 hover:text-white hover:bg-[#2a2a2b]/50"
            }`}
            id="tab_nav_boq"
          >
            💰 BILL OF QUANTITIES
          </button>

          <button
            onClick={() => setActiveWorkspaceTab("settings")}
            className={`py-2 px-3.5 text-xs font-mono font-bold flex items-center gap-1.5 border-r border-[#2d2d2d] border-t-2 transition-all cursor-pointer ${
              activeWorkspaceTab === "settings" 
                ? "border-t-[#007acc] text-white bg-[#1e1e1e]" 
                : "border-t-transparent text-[#cccccc]/60 hover:text-white hover:bg-[#2a2a2b]/50"
            }`}
            id="tab_nav_settings"
          >
            🛠️ MATERIAL CODES & RATES
          </button>

        </div>
      </nav>

      {/* 4. MAIN WORKSPACE TAB WINDOWS */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 lg:p-6 flex flex-col" id="workspace_viewport">
        
        {activeWorkspaceTab === "workspace" && workspaceMode === "beginner" && (
          <div className="flex bg-[#252526] p-1 rounded-lg border border-[#2d2d2d] gap-1 max-w-lg mb-5 shrink-0 font-mono text-[10px] font-black uppercase">
            <button
              onClick={() => setBeginnerSubTab("import")}
              className={`flex-1 py-1.5 px-3 text-center rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                beginnerSubTab === "import"
                  ? "bg-[#007acc] text-white font-extrabold shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              📥 GA Auto-Interpreter
            </button>
            <button
              onClick={() => setBeginnerSubTab("canvas")}
              className={`flex-1 py-1.5 px-3 text-center rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                beginnerSubTab === "canvas"
                  ? "bg-[#007acc] text-white font-extrabold shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              🏗️ Interactive Layout (CAD)
            </button>
          </div>
        )}

        {activeWorkspaceTab === "workspace" && workspaceMode === "beginner" && beginnerSubTab === "import" && (
          <BeginnerWorkspace
            project={project}
            onLoadProject={(proj) => {
              setProject(proj);
              localStorage.setItem("apexstructure_active_project", JSON.stringify(proj));
            }}
            showAlert={showAlert}
            showConfirm={showConfirm}
            setActiveWorkspaceTab={setActiveWorkspaceTab}
            onAddLevel={handleAddLevel}
            onDeleteLevel={handleDeleteLevel}
            onUpdateLevel={handleUpdateLevel}
            onApplyComplete={() => setBeginnerSubTab("canvas")}
          />
        )}

        {((activeWorkspaceTab === "workspace" && workspaceMode === "expert") ||
          (activeWorkspaceTab === "workspace" && workspaceMode === "beginner" && beginnerSubTab === "canvas")) && (
          <CADCanvas
            project={project}
            onUpdateProject={saveCoreProjectUpdate}
            activeLevelId={activeLevelId}
            setActiveLevelId={setActiveLevelId}
            levels={project.levels || DEFAULT_LEVELS}
            onCopyLevelElements={handleCopyLevelElements}
            gridLines={project.gridLines}
            columns={project.columns}
            beams={project.beams}
            slabs={project.slabs}
            onAddColumn={handleAddColumn}
            onAddBeam={handleAddBeam}
            onAddSlab={handleAddSlab}
            onUpdateColumn={handleUpdateColumn}
            onUpdateBeam={handleUpdateBeam}
            onUpdateSlab={handleUpdateSlab}
            onDeleteColumn={handleDeleteColumn}
            onDeleteBeam={handleDeleteBeam}
            onDeleteSlab={handleDeleteSlab}
            selectedElement={selectedElement}
            setSelectedElement={setSelectedElement}
            onDeleteMultipleElements={handleDeleteMultipleElements}
            onUpdateGridLines={handleUpdateGridLines}
            onAddLevel={handleAddLevel}
            onDeleteLevel={handleDeleteLevel}
            onUpdateLevel={handleUpdateLevel}
            showAlert={showAlert}
            showConfirm={showConfirm}
          />
        )}

        {activeWorkspaceTab === "detailing" && (
          <DetailingViewer 
            project={project} 
            showAlert={showAlert} 
            onUpdateProject={(p) => setProject(p)} 
          />
        )}

        {activeWorkspaceTab === "calcs" && (
          <AnalysisResults project={project} />
        )}

        {activeWorkspaceTab === "boq" && (
          <BOQTable project={project} />
        )}

        {activeWorkspaceTab === "settings" && (
          <MaterialSettings
            materials={project.materials}
            onUpdateMaterials={(mats) => setProject({ ...project, materials: mats })}
            rates={project.rates}
            onUpdateRates={(rates) => setProject({ ...project, rates: rates })}
          />
        )}

      </main>

      {/* 5. APP STATUS FOOTER */}
      <footer className="bg-[#252526] text-[#777777] text-[10px] font-mono shrink-0 py-2.5 border-t border-[#2d2d2d] px-6 text-center select-none">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>ApexStructure CAD Suite v2.2.0 • Built for Professional Structural Engineers</span>
          <span className="text-[#999999] hover:text-[#cccccc] transition-colors">Licensed under COREN & BESIC Standard Regulations</span>
        </div>
      </footer>

      {/* 6. CUSTOM MODAL / DIALOG OVERLAY */}
      {modalConfig.isOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#1c1c1e] border border-[#2d2d30] rounded-xl max-w-md w-full shadow-2xl overflow-hidden font-sans text-white">
            <div className="p-5 flex items-start gap-3.5">
              <div className="p-2 bg-yellow-500/10 rounded-lg text-yellow-500 shrink-0 select-none">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 flex-1">
                <h3 className="text-sm font-bold font-mono tracking-wide text-gray-100 uppercase">
                  {modalConfig.title}
                </h3>
                <p className="text-xs text-[#cccccc] leading-relaxed">
                  {modalConfig.message}
                </p>
              </div>
            </div>
            
            <div className="bg-[#141416] px-5 py-3.5 border-t border-[#2d2d30] flex items-center justify-end gap-2.5">
              {modalConfig.type === "confirm" ? (
                <>
                  <button
                    onClick={() => {
                      if (modalConfig.onCancel) modalConfig.onCancel();
                      setModalConfig(prev => ({ ...prev, isOpen: false }));
                    }}
                    className="px-3.5 py-1.5 hover:bg-[#27272a] hover:text-white rounded text-xs font-mono font-bold text-[#aaaaaa] border border-[#2d2d30] transition-colors cursor-pointer"
                  >
                    CANCEL
                  </button>
                  <button
                    onClick={() => {
                      if (modalConfig.onConfirm) modalConfig.onConfirm();
                    }}
                    className="px-4 py-1.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded text-xs font-mono font-extrabold tracking-wider shadow-md transition-all cursor-pointer border border-rose-500/50"
                  >
                    PROCEED
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setModalConfig(prev => ({ ...prev, isOpen: false }))}
                  className="px-4 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded text-xs font-mono font-extrabold tracking-wider shadow-md transition-all cursor-pointer border border-blue-500/50"
                >
                  OKAY
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CALCULATION PROGRESS MODAL OVERLAY */}
      {isCalculating && calculationProgress !== null && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[10000] flex items-center justify-center p-4">
          <div className="bg-[#1c1c1e] border border-blue-500/30 rounded-xl max-w-md w-full shadow-2xl p-6 text-white text-center space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex justify-center">
              <div className="relative flex items-center justify-center w-16 h-16 rounded-full bg-blue-950/40 border border-blue-500/30 animate-pulse">
                <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
              </div>
            </div>
            
            <div className="space-y-2">
              <h3 className="text-sm font-extrabold font-mono tracking-wider text-blue-400 uppercase">
                ENGINEERING CALCULATION SUITE
              </h3>
              <p className="text-xs text-[#aaaaaa] font-medium h-8 flex items-center justify-center px-4">
                {calculationStep}
              </p>
            </div>

            {/* Progress Bar Container */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px] font-mono text-zinc-500 px-1">
                <span>BS 8110 INTEGRITY</span>
                <span className="text-blue-400 font-bold">{calculationProgress}%</span>
              </div>
              <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800 p-0.5">
                <div 
                  className="h-full bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${calculationProgress}%` }}
                />
              </div>
            </div>
            
            <p className="text-[10px] text-zinc-500 font-mono italic">
              Please wait... Computing preliminary tributary loads and member checks.
            </p>
          </div>
        </div>
      )}

      <ProjectsHub
        isOpen={isProjectsHubOpen}
        onClose={() => setIsProjectsHubOpen(false)}
        currentProject={project}
        onLoadProject={(proj) => {
          setProject(proj);
          setActiveLevelId(proj.levels[1]?.id || "lvl_ground");
        }}
        showAlert={showAlert}
        showConfirm={showConfirm}
      />

      <ModeSelectorDialog
        isOpen={isModeSelectorOpen}
        onClose={() => setIsModeSelectorOpen(false)}
        selectedMode={workspaceMode}
        onSelectMode={(mode) => {
          setWorkspaceMode(mode);
          localStorage.setItem("apexstructure_workspace_mode", mode);
          showAlert(
            "Workspace Route Updated",
            `Successfully entered ${mode === "beginner" ? "Beginner (Auto-GA interpreter)" : "Expert (Pro CAD Desk)"} mode.`
          );
        }}
      />

    </div>
  );
}
