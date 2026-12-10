/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { Project, BuildingType, GridLine, Level, MaterialProperties, MarketRates } from "../types";
import { normalizeLegacyStarterProject } from "../utils/projectTemplates";
import { 
  Folder, 
  Plus, 
  Trash2, 
  Save, 
  Play, 
  Download, 
  X, 
  Layers, 
  TrendingUp, 
  User, 
  MapPin, 
  Clock, 
  FileCheck,
  Check,
  Zap
} from "lucide-react";

interface ProjectsHubProps {
  isOpen: boolean;
  onClose: () => void;
  currentProject: Project;
  onLoadProject: (proj: Project) => void;
  showAlert: (title: string, message: string) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void) => void;
}

const DEFAULT_LEVELS: Level[] = [
  { id: "lvl_foundation", name: "Foundation Level (Substructure)", elevation: -1.5, height: 1.5 },
  { id: "lvl_ground", name: "Ground Floor", elevation: 0.0, height: 3.0 },
  { id: "lvl_first", name: "First Floor", elevation: 3.0, height: 3.0 },
  { id: "lvl_second", name: "Second Floor", elevation: 6.0, height: 3.0 },
  { id: "lvl_roof", name: "Roof Level", elevation: 9.0, height: 3.0 }
];

const DEFAULT_GRID_LINES: GridLine[] = [
  { id: "x_a", axis: "X", label: "A", coord: 0.0 },
  { id: "x_b", axis: "X", label: "B", coord: 4.0 },
  { id: "x_c", axis: "X", label: "C", coord: 8.0 },
  { id: "x_d", axis: "Y", label: "1", coord: 0.0 },
  { id: "x_e", axis: "Y", label: "2", coord: 4.5 },
  { id: "x_f", axis: "Y", label: "3", coord: 9.0 }
];

const DEFAULT_MATERIALS: MaterialProperties = {
  fcu: 20,
  fy: 410,
  fyv: 250,
  concreteDensity: 25,
  coverColumn: 30,
  coverBeam: 25,
  coverSlab: 20
};

const DEFAULT_MARKET_RATES: MarketRates = {
  currency: "₦",
  cementBagPrice: 11500,
  sandTonPrice: 6200,
  graniteTonPrice: 19500,
  steelTonPrice: 1350000,
  block9InchPrice: 850,
  block6InchPrice: 750,
  formworkTimberPrice: 4800,
  laborMixingCuM: 14000,
  laborRebarTyingKg: 300,
  laborFormworkSqM: 4500,
  laborBlockworkSqM: 3500
};

// Generic sample RC frame template for quick feature trials
const DEMO_FRAME_COLUMNS = [
  { id: "c_a1", gridXId: "x_a", gridYId: "x_d", shape: "Rectangular", width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_b1", gridXId: "x_b", gridYId: "x_d", shape: "Rectangular", width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_c1", gridXId: "x_c", gridYId: "x_d", shape: "Rectangular", width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_a2", gridXId: "x_a", gridYId: "x_e", shape: "Rectangular", width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_b2", gridXId: "x_b", gridYId: "x_e", shape: "Rectangular", width: 225, depth: 375, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 24, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_c2", gridXId: "x_c", gridYId: "x_e", shape: "Rectangular", width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_a3", gridXId: "x_a", gridYId: "x_f", shape: "Rectangular", width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_b3", gridXId: "x_b", gridYId: "x_f", shape: "Rectangular", width: 225, depth: 300, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 18, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" },
  { id: "c_c3", gridXId: "x_c", gridYId: "x_f", shape: "Rectangular", width: 225, depth: 225, height: 3.0, concreteGrade: 20, steelGrade: 410, tributaryArea: 10, axialLoadGk: 0, axialLoadQk: 0, levelId: "lvl_ground" }
];

const DEMO_FRAME_BEAMS = [
  { id: "b_h1", name: "FB1-Sp1", startGridXId: "x_a", startGridYId: "x_d", endGridXId: "x_b", endGridYId: "x_d", width: 225, depth: 450, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_h2", name: "FB1-Sp2", startGridXId: "x_b", startGridYId: "x_d", endGridXId: "x_c", endGridYId: "x_d", width: 225, depth: 450, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_h3", name: "FB2-Sp1", startGridXId: "x_a", startGridYId: "x_e", endGridXId: "x_b", endGridYId: "x_e", width: 225, depth: 525, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.5, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_h4", name: "FB2-Sp2", startGridXId: "x_b", startGridYId: "x_e", endGridXId: "x_c", endGridYId: "x_e", width: 225, depth: 525, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.5, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_h5", name: "FB3-Sp1", startGridXId: "x_a", startGridYId: "x_f", endGridXId: "x_b", endGridYId: "x_f", width: 225, depth: 450, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_h6", name: "FB3-Sp2", startGridXId: "x_b", startGridYId: "x_f", endGridXId: "x_c", endGridYId: "x_f", width: 225, depth: 450, blockWallType: "225mm (9-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 1.0, additionalLiveLoad: 0, spanLength: 4.0, levelId: "lvl_ground" },
  { id: "b_v1", name: "L-FB4-A", startGridXId: "x_a", startGridYId: "x_d", endGridXId: "x_a", endGridYId: "x_e", width: 225, depth: 450, blockWallType: "150mm (6-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 0.5, additionalLiveLoad: 0, spanLength: 4.5, levelId: "lvl_ground" },
  { id: "b_v2", name: "L-FB5-A", startGridXId: "x_a", startGridYId: "x_e", endGridXId: "x_a", endGridYId: "x_f", width: 225, depth: 450, blockWallType: "150mm (6-inch) Hollow Sandcrete", wallHeight: 2.7, additionalDeadLoad: 0.5, additionalLiveLoad: 0, spanLength: 4.5, levelId: "lvl_ground" }
];

const DEMO_FRAME_SLABS = [
  { id: "sl_1", gridX1Id: "x_a", gridX2Id: "x_b", gridY1Id: "x_d", gridY2Id: "x_e", thickness: 150, finishesLoad: 1.5, partitionLoad: 1.0, liveLoad: 1.5, levelId: "lvl_ground" },
  { id: "sl_2", gridX1Id: "x_b", gridX2Id: "x_c", gridY1Id: "x_d", gridY2Id: "x_e", thickness: 150, finishesLoad: 1.5, partitionLoad: 1.0, liveLoad: 1.5, levelId: "lvl_ground" }
];

export default function ProjectsHub({
  isOpen,
  onClose,
  currentProject,
  onLoadProject,
  showAlert,
  showConfirm
}: ProjectsHubProps) {
  const [activeSubTab, setActiveSubTab] = useState<"list" | "new">("list");
  
  // Local Database inside localStorage
  const [localProjects, setLocalProjects] = useState<Project[]>([]);
  
  // Form state for creating a new project
  const [pName, setPName] = useState("");
  const [pClient, setPClient] = useState("");
  const [pLocation, setPLocation] = useState("");
  const [pDesigner, setPDesigner] = useState("");
  const [pType, setPType] = useState<BuildingType>(BuildingType.RESIDENTIAL);
  const [pTemplate, setPTemplate] = useState<"demo_frame" | "blank_grid" | "fully_empty">("demo_frame");

  // Load projects list on mount and when modal opens
  useEffect(() => {
    if (isOpen) {
      loadProjectsFromStorage();
    }
  }, [isOpen]);

  const loadProjectsFromStorage = () => {
    try {
      const serialized = localStorage.getItem("apexstructure_projects_list");
      if (serialized) {
        const parsed = JSON.parse(serialized);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map(normalizeLegacyStarterProject);
          if (JSON.stringify(normalized) !== JSON.stringify(parsed)) {
            localStorage.setItem("apexstructure_projects_list", JSON.stringify(normalized));
          }
          setLocalProjects(normalized);
          return;
        }
      }
      // If list is empty/missing, initialize list with the active active project
      const list = [currentProject];
      localStorage.setItem("apexstructure_projects_list", JSON.stringify(list));
      setLocalProjects(list);
    } catch (e) {
      console.error("Failed to load local projects database:", e);
    }
  };

  // Save/Update current project explicitly
  const handleSaveCurrentProject = (asNewCopy = false) => {
    try {
      let updatedList = [...localProjects];
      let targetProj = { ...currentProject };
      
      const nowStr = new Date().toISOString().split('T')[0];
      targetProj.date = nowStr;

      if (asNewCopy) {
        targetProj.id = `proj_${Date.now()}`;
        targetProj.name = `${currentProject.name} (Copy)`;
        updatedList.push(targetProj);
        showAlert("Project Saved", `Project duplicated successfully as a new copy: "${targetProj.name}"!`);
      } else {
        const foundIdx = updatedList.findIndex(p => p.id === currentProject.id);
        if (foundIdx >= 0) {
          updatedList[foundIdx] = targetProj;
          showAlert("Project Saved", `Project "${currentProject.name}" successfully updated in your Local database!`);
        } else {
          updatedList.push(targetProj);
          showAlert("Project Saved", `Project "${currentProject.name}" saved as a new entry!`);
        }
      }

      localStorage.setItem("apexstructure_projects_list", JSON.stringify(updatedList));
      localStorage.setItem("apexstructure_active_project", JSON.stringify(targetProj));
      setLocalProjects(updatedList);
      onLoadProject(targetProj); // Make sure the parent state synchronizes if details updated
    } catch (err) {
      showAlert("Saving Error", "Failing to save project inside the local browser storage.");
    }
  };

  const handleLoadSavedProject = (proj: Project) => {
    showConfirm(
      "Load Project",
      `Are you sure you want to load "${proj.name}"? Unsaved custom changes on your active project template will be overwritten.`,
      () => {
        onLoadProject(proj);
        localStorage.setItem("apexstructure_active_project", JSON.stringify(proj));
        showAlert("Project Switch", `Successfully resumed "${proj.name}"!`);
        onClose();
      }
    );
  };

  const handleDeleteSavedProject = (projId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const projToDelete = localProjects.find(p => p.id === projId);
    if (!projToDelete) return;

    if (projId === currentProject.id) {
      showAlert("Delete Blocked", "Cannot delete the project you are currently working on! Please switch to or load another project first.");
      return;
    }

    showConfirm(
      "Delete Saved Project",
      `Are you absolutely sure you want to permanently delete "${projToDelete.name}" from your local browser offline storage? This cannot be undone!`,
      () => {
        const filtered = localProjects.filter(p => p.id !== projId);
        localStorage.setItem("apexstructure_projects_list", JSON.stringify(filtered));
        setLocalProjects(filtered);
        showAlert("Project Deleted", "Project removed from local storage successfully.");
      }
    );
  };

  const handleExportSavedProject = (proj: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    const rawJSON = JSON.stringify(proj, null, 2);
    const blob = new Blob([rawJSON], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${proj.name.toLowerCase().replace(/\s+/g, "_")}_backup_export.mjm`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCreateNewProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) {
      showAlert("ValidationError", "Please specify a descriptive Project name!");
      return;
    }

    const newId = `proj_${Date.now()}`;
    const today = new Date().toISOString().split('T')[0];

    let gridLinesList: GridLine[] = [];
    let columnsList: any[] = [];
    let beamsList: any[] = [];
    let slabsList: any[] = [];

    if (pTemplate === "demo_frame") {
      gridLinesList = [...DEFAULT_GRID_LINES];
      columnsList = JSON.parse(JSON.stringify(DEMO_FRAME_COLUMNS));
      beamsList = JSON.parse(JSON.stringify(DEMO_FRAME_BEAMS));
      slabsList = JSON.parse(JSON.stringify(DEMO_FRAME_SLABS));
    } else if (pTemplate === "blank_grid") {
      // Symmetrical blank grid A-C and 1-3
      gridLinesList = [...DEFAULT_GRID_LINES];
      columnsList = [];
      beamsList = [];
      slabsList = [];
    } else {
      // Totally empty
      gridLinesList = [];
      columnsList = [];
      beamsList = [];
      slabsList = [];
    }

    const createdProject: Project = {
      id: newId,
      name: pName.trim(),
      client: pClient.trim() || "Demo Client",
      location: pLocation.trim() || "Sample Site, Nigeria (Demo)",
      designedBy: pDesigner.trim() || "Not specified",
      checkedBy: "Not specified",
      date: today,
      buildingType: pType,
      gridLines: gridLinesList,
      levels: DEFAULT_LEVELS,
      columns: columnsList,
      beams: beamsList,
      slabs: slabsList,
      materials: DEFAULT_MATERIALS,
      rates: DEFAULT_MARKET_RATES
    };

    // Save of the newly created project into lists
    const updatedList = [...localProjects, createdProject];
    localStorage.setItem("apexstructure_projects_list", JSON.stringify(updatedList));
    localStorage.setItem("apexstructure_active_project", JSON.stringify(createdProject));
    
    setLocalProjects(updatedList);
    onLoadProject(createdProject);
    showAlert("New Project Activated", `Successfully started and loaded empty canvas project: "${createdProject.name}"! Draw on layout board now.`);
    
    // Reset wizard
    setPName("");
    setPClient("");
    setPLocation("");
    setPDesigner("");
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-[#000000]/85 backdrop-blur-xs z-[9990] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#1c1c1e] border border-[#2d2d30] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden font-sans text-white flex flex-col my-8" style={{ maxHeight: "90vh" }}>
        
        {/* Interactive Header bar */}
        <div className="bg-[#242426] border-b border-[#2d2d30] px-5 py-3.5 flex items-center justify-between select-none">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Folder className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black font-mono tracking-wide uppercase text-gray-100">LOCAL PROJECTS HUB</h3>
              <p className="text-[10px] text-zinc-500 font-mono leading-none mt-0.5">Save, Load, resume, and start clean calculations</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Local Tab Selector Row */}
        <div className="flex border-b border-[#2d2d30] bg-[#141416]/50 p-2 gap-2 select-none">
          <button
            onClick={() => setActiveSubTab("list")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-center font-mono font-extrabold text-[11px] uppercase cursor-pointer transition-all ${
              activeSubTab === "list"
                ? "bg-[#007acc] text-white font-black shadow"
                : "bg-[#252527] text-zinc-400 hover:text-white hover:bg-[#2d2d2f]"
            }`}
          >
            📂 RESUME & SAVE ACTIVE WORK
          </button>
          <button
            onClick={() => setActiveSubTab("new")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-center font-mono font-extrabold text-[11px] uppercase cursor-pointer transition-all ${
              activeSubTab === "new"
                ? "bg-[#007acc] text-white font-black shadow"
                : "bg-[#252527] text-zinc-400 hover:text-white hover:bg-[#2d2d2f]"
            }`}
          >
            ➕ START FRESH NEW PROJECT
          </button>
        </div>

        {/* Scrollable Tab details viewport */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          
          {activeSubTab === "list" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              
              {/* Save Active Work Card */}
              <div className="bg-[#242426] border border-blue-500/10 rounded-xl p-4 space-y-3 shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[9px] font-mono uppercase bg-blue-900/40 text-blue-400 font-bold px-1.5 py-0.5 rounded border border-blue-500/10">Active Design Canvas</span>
                    <h4 className="text-sm font-extrabold text-white font-mono block mt-1">{currentProject.name}</h4>
                    <p className="text-[10px] text-zinc-400 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {currentProject.location}
                    </p>
                  </div>
                  
                  <div className="flex flex-col items-end text-right font-mono text-[10px] text-zinc-500">
                    <span>Client: <strong className="text-zinc-300">{currentProject.client}</strong></span>
                    <span>Engineer: <strong className="text-zinc-300">{currentProject.designedBy}</strong></span>
                  </div>
                </div>

                <div className="bg-[#141416]/60 p-2.5 rounded-lg grid grid-cols-3 gap-2 text-center font-mono text-[10px]">
                  <div className="flex flex-col">
                    <span className="text-[#888888] text-[8px] uppercase font-bold">Pillars</span>
                    <span className="text-zinc-300 text-xs font-bold leading-tight mt-0.5">{currentProject.columns.length} Cols</span>
                  </div>
                  <div className="flex flex-col border-l border-zinc-800">
                    <span className="text-[#888888] text-[8px] uppercase font-bold">Concrete Beams</span>
                    <span className="text-zinc-300 text-xs font-bold leading-tight mt-0.5">{currentProject.beams.length} Spans</span>
                  </div>
                  <div className="flex flex-col border-l border-zinc-800">
                    <span className="text-[#888888] text-[8px] uppercase font-bold">Subfloor Slabs</span>
                    <span className="text-zinc-300 text-xs font-bold leading-tight mt-0.5">{currentProject.slabs.length} Panels</span>
                  </div>
                </div>

                {/* Save action triggers */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => handleSaveCurrentProject(false)}
                    className="py-2.5 bg-[#007acc] hover:bg-[#0062a3] text-white font-mono font-extrabold rounded-lg text-xs tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-[#0098ff]/30 shadow"
                  >
                    <Save className="w-4 h-4" /> Save / Overwrite
                  </button>
                  <button
                    onClick={() => handleSaveCurrentProject(true)}
                    className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-[#cccccc] hover:text-white font-mono font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-zinc-700"
                  >
                    <Plus className="w-4 h-4" /> Save as New Copy
                  </button>
                </div>
              </div>

              {/* Saved Projects Inventory List */}
              <div className="space-y-2">
                <span className="text-[10px] font-mono text-zinc-500 uppercase font-bold tracking-wider block">💾 SAVED PROJECTS INVENTORY CELLAR ({localProjects.length})</span>
                
                {localProjects.length === 0 ? (
                  <div className="p-8 text-center border border-dashed border-zinc-800 rounded-xl text-zinc-650 font-mono text-xs">
                    No offline project files recorded in your browser. Use the panel above to save your work.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
                    {localProjects.map((proj) => {
                      const isActive = proj.id === currentProject.id;
                      
                      return (
                        <div
                          key={proj.id}
                          className={`p-3 rounded-xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-left transition-all ${
                            isActive 
                              ? "bg-zinc-900 border-blue-500/40" 
                              : "bg-[#252528]/35 border-zinc-800/80 hover:bg-[#252528]/60 hover:border-zinc-700"
                          }`}
                        >
                          <div className="space-y-1 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h5 className="font-mono text-xs font-extrabold text-white">{proj.name}</h5>
                              {isActive && (
                                <span className="text-[7.5px] uppercase font-mono px-1 rounded bg-[#000000] text-emerald-400 font-extrabold border border-emerald-500/20">
                                  ACTIVE CANVAS
                                </span>
                              )}
                            </div>
                            
                            <p className="text-[10px] text-zinc-400 font-sans flex items-center gap-1">
                              <MapPin className="w-3 h-3" /> {proj.location} • client: <strong className="font-mono text-zinc-300">{proj.client}</strong>
                            </p>

                            <div className="flex items-center gap-2 text-[9px] font-mono text-zinc-500 select-none">
                              <span className="flex items-center gap-0.5"><Clock className="w-3 h-3" /> Modified {proj.date}</span>
                              <span>•</span>
                              <span>cols: <strong>{proj.columns.length}</strong></span>
                              <span>beams: <strong>{proj.beams.length}</strong></span>
                              <span>slabs: <strong>{proj.slabs?.length ?? 0}</strong></span>
                            </div>
                          </div>

                          {/* Quick row button panel */}
                          <div className="flex items-center gap-1.5 self-end md:self-center shrink-0">
                            
                            <button
                              onClick={() => handleLoadSavedProject(proj)}
                              disabled={isActive}
                              className={`p-1.5 px-2.5 rounded-md font-mono font-bold text-[10px] flex items-center gap-1 border transition-all ${
                                isActive
                                  ? "bg-zinc-800 text-zinc-650 border-zinc-900 cursor-not-allowed opacity-50"
                                  : "bg-zinc-900 hover:bg-zinc-800 text-blue-400 hover:text-blue-300 border-zinc-800 cursor-pointer"
                              }`}
                              title="Resume project calculations"
                            >
                              <Play className="w-3 h-3" /> Load
                            </button>

                            <button
                              onClick={(e) => handleExportSavedProject(proj, e)}
                              className="p-1.5 hover:bg-zinc-850 bg-zinc-900 text-zinc-400 hover:text-white rounded-md border border-zinc-800 transition-colors cursor-pointer"
                              title="Download backup file"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={(e) => handleDeleteSavedProject(proj.id, e)}
                              className={`p-1.5 rounded-md border transition-all ${
                                isActive
                                  ? "text-zinc-600 border-zinc-800 cursor-not-allowed"
                                  : "bg-red-950/20 hover:bg-red-900/60 text-red-400 hover:text-white border-red-950 cursor-pointer"
                              }`}
                              title="Erase saved copy"
                              disabled={isActive}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSubTab === "new" && (
            <form onSubmit={handleCreateNewProject} className="space-y-4 animate-in fade-in duration-200">
              
              <div className="p-3 bg-blue-950/20 border border-blue-500/25 rounded-xl flex items-start gap-3">
                <Zap className="w-5 h-5 text-blue-400 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wide">CALCULATION PROJECT CREATOR</h4>
                  <p className="text-[9.5px] text-zinc-400 leading-relaxed font-sans">
                    Setup structural project constraints. Input precise professional labels to automatically format calculations sheet reports and custom bill of quantities tables.
                  </p>
                </div>
              </div>

              {/* Grid block variables inputs */}
              <div className="grid grid-cols-2 gap-4">
                
                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Proposed Project Title / Name</label>
                  <input
                    type="text"
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g. Proposed Dual Storey Duplex"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Client Name / Developer</label>
                  <input
                    type="text"
                    value={pClient}
                    onChange={(e) => setPClient(e.target.value)}
                    placeholder="e.g. Demo Client"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Site Physical Location</label>
                  <input
                    type="text"
                    value={pLocation}
                    onChange={(e) => setPLocation(e.target.value)}
                    placeholder="e.g. Sample Site, Nigeria"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Designed By (Structural Engineer)</label>
                  <input
                    type="text"
                    value={pDesigner}
                    onChange={(e) => setPDesigner(e.target.value)}
                    placeholder="e.g. Design Engineer"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>

              </div>

              {/* Building Purpose standard select */}
              <div className="grid grid-cols-2 gap-4">
                
                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Building Classification (Purpose)</label>
                  <select
                    value={pType}
                    onChange={(e) => setPType(e.target.value as BuildingType)}
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc] cursor-pointer"
                  >
                    <option value={BuildingType.RESIDENTIAL}>Residential (Domestic @ 1.5 kN/m²)</option>
                    <option value={BuildingType.OFFICE}>Commercial Office (@ 2.5 kN/m²)</option>
                    <option value={BuildingType.RETAIL}>Retail & Public Assembly (@ 4.0 kN/m²)</option>
                    <option value={BuildingType.LIGHT_INDUSTRIAL}>Light Industrial Factory (@ 5.0 kN/m²)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Geometric Ground Grid Setup</label>
                  <select
                    value={pTemplate}
                    onChange={(e) => setPTemplate(e.target.value as any)}
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded-lg p-2 text-xs text-white outline-none font-mono focus:border-[#007acc] cursor-pointer"
                  >
                    <option value="demo_frame">Generic RC Frame Demo (Complete sample frame)</option>
                    <option value="blank_grid">Standard Blank Grids A-C & 1-3 (Draw from scratch)</option>
                    <option value="fully_empty">Infinite Empty Drawing Board (No grid lines setup)</option>
                  </select>
                </div>

              </div>

              <button
                type="submit"
                className="w-full mt-2 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-mono font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-md border border-blue-500/50 cursor-pointer flex justify-center items-center gap-1.5 active:scale-[99%]"
              >
                <Plus className="w-4 h-4" /> Start Project Frame
              </button>

            </form>
          )}

        </div>

        {/* Modal dialog footer controls */}
        <div className="bg-[#141416] p-4.5 border-t border-[#2d2d30] flex items-center justify-end select-none">
          <button 
            onClick={onClose}
            className="px-4 py-1.5 hover:bg-zinc-800 text-[#cccccc] hover:text-white rounded-lg text-xs font-mono font-bold border border-zinc-800 transition-colors cursor-pointer"
          >
            CLOSE
          </button>
        </div>

      </div>
    </div>
  );
}
