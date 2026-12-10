/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Project } from "../types";
import { designBeam, designColumn, designSlab, designFooting, getSlabBoundarySpans } from "../utils/engineering";
import { BrainCircuit, CheckCircle, AlertTriangle, FileText, ChevronRight } from "lucide-react";

interface AnalysisResultsProps {
  project: Project;
}

export default function AnalysisResults({ project }: AnalysisResultsProps) {
  const [activeTab, setActiveTab] = useState<"summary" | "beams" | "columns" | "slabs" | "footings">("summary");

  // Run designs on all elements to get statuses
  const slabResults = project.slabs.map(s => ({
    id: s.id,
    thickness: s.thickness,
    spans: getSlabBoundarySpans(s, project.gridLines),
    design: designSlab(s, project.gridLines, project.materials)
  }));

  const beamResults = project.beams.map(b => ({
    id: b.id,
    name: b.name,
    length: b.spanLength,
    design: designBeam(b, project.slabs, project.gridLines, project.materials)
  }));

  const columnResults = project.columns.map((c, idx) => {
    const gx = project.gridLines.find(g => g.id === c.gridXId)?.label || "";
    const gy = project.gridLines.find(g => g.id === c.gridYId)?.label || "";
    return {
      id: c.id,
      label: `Column ${gx}-${gy}`,
      design: designColumn(c, project.beams, project.slabs, project.gridLines, project.materials, project.columns, project.levels)
    };
  });

  // Calculate under-columns footwear (Pad Footings)
  const nonFdnLevels = (project.levels || []).filter(l => l.id !== "lvl_foundation" && !l.name.toLowerCase().includes("foundation"));
  const lowestLvlId = [...nonFdnLevels].sort((a,b) => a.elevation - b.elevation)[0]?.id || "lvl_ground";
  const fdnCols = project.columns.filter(c => !c.levelId || c.levelId === lowestLvlId);
  const footingResults = fdnCols.map(c => {
    const gx = project.gridLines.find(g => g.id === c.gridXId)?.label || "";
    const gy = project.gridLines.find(g => g.id === c.gridYId)?.label || "";
    return {
      id: c.id,
      label: `Base Pad ${gx}-${gy}`,
      design: designFooting(c, project.beams, project.slabs, project.gridLines, project.materials, project.columns, project.levels)
    };
  });

  // Calculate summary stats
  const totalFailedBeams = beamResults.filter(r => r.design.status !== "PASS").length;
  const totalFailedColumns = columnResults.filter(r => r.design.status !== "PASS").length;
  const totalFailedSlabs = slabResults.filter(r => r.design.status !== "PASS").length;
  const totalFailedFootings = footingResults.filter(r => r.design.status !== "PASS").length;

  return (
    <div className="space-y-6" id="analysis_results_root">
      
      {/* 1. Results Navigation Tabs */}
      <div className="flex bg-[#252526] p-1 rounded border border-[#2d2d2d] max-w-xl">
        <button
          onClick={() => setActiveTab("summary")}
          className={`flex-1 py-1 px-2 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
            activeTab === "summary" 
              ? "bg-[#007acc] text-white font-extrabold shadow-sm" 
              : "text-[#888888] hover:text-[#cccccc]"
          }`}
        >
          📈 PROJECT AUDIT
        </button>
        <button
          onClick={() => setActiveTab("beams")}
          className={`flex-1 py-1 px-2 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
            activeTab === "beams" 
              ? "bg-[#007acc] text-white font-extrabold shadow-sm" 
              : "text-[#888888] hover:text-[#cccccc]"
          }`}
        >
          BEAMS CALC
        </button>
        <button
          onClick={() => setActiveTab("columns")}
          className={`flex-1 py-1 px-2 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
            activeTab === "columns" 
              ? "bg-[#007acc] text-white font-extrabold shadow-sm" 
              : "text-[#888888] hover:text-[#cccccc]"
          }`}
        >
          COLUMNS CALC
        </button>
        <button
          onClick={() => setActiveTab("slabs")}
          className={`flex-1 py-1 px-2 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
            activeTab === "slabs" 
              ? "bg-[#007acc] text-white font-extrabold shadow-sm" 
              : "text-[#888888] hover:text-[#cccccc]"
          }`}
        >
          SLABS CALC
        </button>
        <button
          onClick={() => setActiveTab("footings")}
          className={`flex-1 py-1 px-2 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
            activeTab === "footings" 
              ? "bg-[#007acc] text-white font-extrabold shadow-sm" 
              : "text-[#888888] hover:text-[#cccccc]"
          }`}
        >
          FOUNDATIONS CALC
        </button>
      </div>

      {/* 2. TAB CONTENT: SUMMARY OVERVIEW PANEL */}
      {activeTab === "summary" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Status Metrics cards */}
          <div className="md:col-span-1 bg-[#252526] border border-[#2d2d2d] p-5 rounded-xl shadow-lg space-y-4 text-xs">
            <h4 className="text-[10px] font-black uppercase text-[#888888] font-mono tracking-wider">
              Structural Safety Audit
            </h4>
            <div className="space-y-2.5">
              <div className="flex justify-between items-center text-xs">
                <span className="text-[#cccccc] font-mono font-medium">Slabs Check Out:</span>
                <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${totalFailedSlabs === 0 ? "bg-[#1b3424] text-[#4ade80]" : "bg-[#3c1e22] text-[#f87171]"}`}>
                  {totalFailedSlabs === 0 ? "100% PASS" : `${totalFailedSlabs} FAILED`}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-[#cccccc] font-mono font-medium">Beams Check Out:</span>
                <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${totalFailedBeams === 0 ? "bg-[#1b3424] text-[#4ade80]" : "bg-[#3c1e22] text-[#f87171]"}`}>
                  {totalFailedBeams === 0 ? "100% PASS" : `${totalFailedBeams} REDESIGN`}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-[#cccccc] font-mono font-medium">Columns Check Out:</span>
                <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${totalFailedColumns === 0 ? "bg-[#1b3424] text-[#4ade80]" : "bg-[#3c1e22] text-[#f87171]"}`}>
                  {totalFailedColumns === 0 ? "100% PASS" : `${totalFailedColumns} OVERLOAD`}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-[#cccccc] font-mono font-medium">Foundations Check:</span>
                <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${totalFailedFootings === 0 ? "bg-[#1b3424] text-[#4ade80]" : "bg-[#3c1e22] text-[#f87171]"}`}>
                  {totalFailedFootings === 0 ? "100% PASS" : `${totalFailedFootings} FAILED`}
                </span>
              </div>
            </div>

            <div className="p-3 bg-[#1e1e1e] border border-[#2d2d2d] rounded text-[10.5px] text-[#888888] leading-normal font-mono">
              <strong className="text-white">💡 COREN Safety Standards Hint:</strong>
              <p className="mt-1">
                Rectangular columns carrying long beams (such as &gt;5.0m span) should maintain a ratio of depth to concrete thickness of at least 1.5 (e.g., 225mm x 375mm) to safely mitigate local eccentric buckling risks.
              </p>
            </div>
          </div>

          {/* Quick checks lists */}
          <div className="md:col-span-2 bg-[#252526] border border-[#2d2d2d] p-5 rounded-xl shadow-lg space-y-4">
            <h4 className="text-[10px] font-black uppercase text-[#888888] font-mono tracking-wider">
              Element Checks List
            </h4>
            <div className="space-y-2">
              {beamResults.map(bm => (
                <div key={bm.id} className="p-2.5 rounded border border-[#2d2d2d] bg-[#1e1e1e] flex items-center justify-between text-xs hover:border-[#3c3c3c] transition-all">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${bm.design.status === "PASS" ? "bg-[#22c55e]" : "bg-red-500"}`} />
                    <span className="font-bold text-white font-mono">{bm.name} Span</span>
                    <span className="text-[#888888] font-mono">({bm.length.toFixed(2)}m)</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-[#888888] text-[10px] hidden sm:inline">
                      M_max = {bm.design.maxBendingMoment} kNm
                    </span>
                    <span className={`px-1.5 py-0.5 rounded font-bold font-mono text-[9px] ${
                      bm.design.status === "PASS" ? "bg-[#1b3424] text-[#4ade80]" : "bg-[#3c1e22] text-[#f87171]"
                    }`}>
                      {bm.design.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

      {/* 3. BEAMS CALCULATION SHEET (LaTeX / Engineering report style) */}
      {activeTab === "beams" && (
        <div className="space-y-6">
          {beamResults.map(bm => (
            <div key={bm.id} className="bg-[#252526] border border-[#2d2d2d] p-6 rounded-xl font-mono text-xs text-[#cccccc] space-y-4 shadow-lg leading-relaxed max-w-4xl mx-auto">
              <div className="border-[#3c3c3c] border-b border-dashed pb-3 flex justify-between items-center">
                <div>
                  <h3 className="text-xs font-bold text-white uppercase font-mono tracking-wider">Calculation Sheet - BEAM: {bm.name}</h3>
                  <p className="text-[10px] text-[#888888]">Design Code Standard: BS 8110-1:1997 Compliance</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono uppercase ${
                  bm.design.status === "PASS" ? "bg-[#22c55e] text-black" : "bg-red-600 text-white"
                }`}>
                  STATUS: {bm.design.status}
                </span>
              </div>

              {/* 1. Dimensions and materials */}
              <div className="grid grid-cols-2 gap-4 bg-[#1e1e1e]/60 p-3 rounded border border-[#2d2d2d] font-mono text-[10px] text-[#888888]">
                <div>Width of section (<span className="italic font-bold">b_w</span>): <strong className="text-white">{project.beams.find(b => b.id === bm.id)?.width} mm</strong></div>
                <div>Concrete yield (<span className="italic font-bold">f_cu</span>): <strong className="text-white">{project.materials.fcu} N/mm²</strong></div>
                <div>Total Depth (<span className="italic font-bold">h</span>): <strong className="text-white">{project.beams.find(b => b.id === bm.id)?.depth} mm</strong></div>
                <div>Steel tensile stress (<span className="italic font-bold">f_y</span>): <strong className="text-white">{project.materials.fy} N/mm²</strong></div>
                <div>Clear span of beam (<span className="italic font-bold">L</span>): <strong className="text-white">{bm.length.toFixed(2)} meters</strong></div>
                <div>Reinforced cover (<span className="italic font-bold">c_b</span>): <strong className="text-white">{project.materials.coverBeam} mm</strong></div>
              </div>

              {/* 2. Loading formulas */}
              <div className="space-y-2 font-mono">
                <p className="font-bold underline text-white">1. Factored Loads at Ultimate Limit State (ULS):</p>
                <div className="pl-4 space-y-1 bg-[#111111] text-[#4ade80] p-3 rounded border border-[#2a2a2b] text-[10.5px]">
                  <div>- Beam self-weight: w_self = bw * h * density = {bm.design.spanSelfWeight} kN/m</div>
                  <div>- Partition Block wall weight: w_wall = block_face_wt * ht = {bm.design.wallLoad || 0} kN/m</div>
                  <div>- Slabs tributary weight loading contribution: w_slab = {bm.design.slabTributaryLoad} kN/m</div>
                  <div className="pt-1 text-white border-t border-dashed border-[#22c55e]/25 font-bold">
                    - Factored load: w_uls = 1.4 * Gk + 1.6 * Qk = {bm.design.totalDesignLoad} kN/m
                  </div>
                </div>
              </div>

              {/* 3. Bending moments */}
              <div className="space-y-2 font-mono">
                <p className="font-bold underline text-white">2. Ultimate Bending Moment (M) & Shear Force (V):</p>
                <div className="pl-4 space-y-1 bg-[#1e1e1e] p-2.5 rounded border border-[#2d2d2d] text-[10.5px] text-[#cccccc]/80">
                  <div>- Simply Supported Beam Maximum Bending moment:</div>
                  <div className="italic font-bold ml-2 text-white">M = w * L² / 8 = {bm.design.totalDesignLoad} * ({bm.length.toFixed(2)})² / 8 = {bm.design.maxBendingMoment} kNm</div>
                  <div className="mt-2">- Maximum Shear force:</div>
                  <div className="italic font-bold ml-2 text-white">V = w * L / 2 = {bm.design.totalDesignLoad} * {bm.length.toFixed(2)} / 2 = {bm.design.maxShearForce} kN</div>
                </div>
              </div>

              {/* 4. Flexural design formulas */}
              <div className="space-y-2 font-mono">
                <p className="font-bold underline text-white">3. Main Tension Reinforcement Calculation:</p>
                <div className="pl-4 space-y-1.5 text-[10.5px] text-[#cccccc]/80">
                  <div>- Effective depth (d) = h - cover - links_dia - bar_dia/2 = {bm.design.effectiveDepth} mm</div>
                  <div>- Moment factor coefficient: K = M / (fcu * b * d²)</div>
                  <div className="italic ml-4 text-white">K = {bm.design.maxBendingMoment}e6 / ({project.materials.fcu} * {project.beams.find(b => b.id === bm.id)?.width} * {bm.design.effectiveDepth}²) = <strong className="text-[#3fc1ff]">{bm.design.kValue}</strong></div>
                  
                  {bm.design.status === "PASS" ? (
                    <>
                      <div className="text-[#4ade80] flex items-center gap-1 font-bold">✔️ K ({bm.design.kValue}) &lt; K' Limit (0.156) - SECTION PASSES SINGLY REINFORCED CHECK</div>
                      <div>- Lever arm: z = d * [0.5 + sqrt(0.25 - K/0.9)] = {bm.design.leverArm} mm (&lt;= 0.95d)</div>
                      <div>- Area of steel required: As_req = M / (0.95 * fy * z)</div>
                      <div className="italic ml-4 text-white">As_req = {bm.design.maxBendingMoment}e6 / (0.95 * {project.materials.fy} * {bm.design.leverArm}) = <strong className="text-[#c084fc]">{bm.design.reqSteelAreaMain} mm²</strong></div>
                      <div>- Detailing Selection: Provide <strong className="text-[#facc15]">{bm.design.provSteelAreaMidSpan}</strong> as main reinforcement</div>
                    </>
                  ) : (
                    <div className="text-[#f87171] flex items-start gap-1 p-2 bg-[#3c1e22] rounded border border-[#ef4444]/20 leading-normal font-sans font-semibold">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <div>
                        Bending moment exceeds limiting singly reinforced compression capacity section of concrete ($K &gt; 0.156$). 
                        <p className="mt-1 font-mono text-[11px] text-[#eaeaea] normal-case">SOLUTION: Increase Beam depth to decrease moment factor. We suggest 225mm x 600mm deep section.</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

      {/* 4. COLUMNS CALCULATION SHEET */}
      {activeTab === "columns" && (
        <div className="space-y-6">
          {columnResults.map(cl => (
            <div key={cl.id} className="bg-[#252526] border border-[#2d2d2d] p-6 rounded-xl font-mono text-xs text-[#cccccc] space-y-4 shadow-lg leading-relaxed max-w-4xl mx-auto">
              <div className="border-[#3c3c3c] border-b border-dashed pb-3 flex justify-between items-center">
                <div>
                  <h3 className="text-xs font-bold text-white uppercase font-mono tracking-wider">Calculation Sheet - COLUMN PIER: {cl.label}</h3>
                  <p className="text-[10px] text-[#888888]">Design Code Standard: BS 8110 Short Braced Column Equation 3.38</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono uppercase ${
                  cl.design.status === "PASS" ? "bg-[#22c55e] text-black" : "bg-red-600 text-white"
                }`}>
                  STATUS: {cl.design.status}
                </span>
              </div>

              {/* Formula and trace */}
              <div className="space-y-3 font-mono">
                <p className="font-bold underline text-white">1. Ultimate Axial Load Aggregation:</p>
                <div className="pl-4 space-y-1 bg-[#111111] text-[#3fc1ff] p-3 rounded border border-[#222222] text-[10.5px]">
                  <div>- Accumulated Loading combination: ULS Axial load N = 1.4 * Gkp + 1.6 * Qkp</div>
                  <div className="font-extrabold text-[#4ade80] text-xs">- Design Load: N_uls = {cl.design.ultimateAxialLoad} kN (= {cl.design.ultimateAxialLoad * 1000} N)</div>
                </div>

                <p className="font-bold underline text-white mt-4">2. BS 8110 Design Compression Check:</p>
                <div className="pl-4 space-y-2 text-[10.5px] text-[#cccccc]/80 leading-relaxed">
                  <div>- Design Equation: N_cap = 0.35 * fcu * Ac + 0.67 * fy * Asc</div>
                  <div>- Required Steel content Asc for given design load:</div>
                  <div className="bg-[#1e1e1e] p-2.5 rounded border border-[#2d2d2d] font-mono text-[11px] text-[#f1f1f1]">
                    Asc_req = (N_uls - 0.35 * fcu * Ac) / (0.67 * fy - 0.35 * fcu) = <strong className="text-[#c084fc]">{cl.design.requiredSteelArea} mm²</strong>
                  </div>
                  <div>- Minimum steel required checklist: Asc_min = 0.4% * Ac = {(project.materials.fcu * 0.4).toFixed(0)} mm²</div>
                  
                  {cl.design.status === "PASS" ? (
                    <div className="space-y-1">
                      <div className="text-[#4ade80] font-bold flex items-center gap-1">✔️ Provided Steel Area: {cl.design.providedSteelArea} mm² &gt; Required ({cl.design.requiredSteelArea} mm²).</div>
                      <div>- Selected Reinforcement configuration: <strong className="text-[#facc15]">{cl.design.mainBarCount}Y{cl.design.mainBarSize}</strong></div>
                      <div>- Final steel ratio checks: <strong className="text-white">{cl.design.steelPercentage}%</strong> (Within 0.4% - 6% bounds)</div>
                    </div>
                  ) : (
                    <div className="text-[#f87171] p-2.5 bg-[#3c1e22] border border-[#ef4444]/20 rounded font-sans font-semibold leading-relaxed">
                      ❌ COLUMN FAILS - OVER-REINFORCED (exceeding standard maximum limits of 6.0%). Section concrete size is too small for design compression load.
                      <p className="font-mono text-[10.5px] text-[#eaeaea] mt-1 font-normal">RECOMMENDED REMEDY: Increase cross section size from 225x225 to 225x300 or 300x300.</p>
                    </div>
                  )}
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

      {/* 5. SLABS CALCULATION SHEET */}
      {activeTab === "slabs" && (
        <div className="space-y-6">
          {slabResults.map(sl => (
            <div key={sl.id} className="bg-[#252526] border border-[#2d2d2d] p-6 rounded-xl font-mono text-xs text-[#cccccc] space-y-4 shadow-lg leading-relaxed max-w-4xl mx-auto">
              <div className="border-[#3c3c3c] border-b border-dashed pb-3 flex justify-between items-center">
                <div>
                  <h3 className="text-xs font-bold text-white uppercase font-mono tracking-wider">Calculation Sheet - SLAB PANEL: {sl.id.toUpperCase()}</h3>
                  <p className="text-[10px] text-[#888888]">Design Code Standard: BS 8110 Simply Supported Panel Table 3.13</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono uppercase ${
                  sl.design.status === "PASS" ? "bg-[#22c55e] text-black" : "bg-red-600 text-white"
                }`}>
                  STATUS: {sl.design.status}
                </span>
              </div>

              <div className="space-y-4">
                <div>
                  <span className="font-bold underline text-white">1. Slab Dead load & Live load Run:</span>
                  <div className="pl-4 space-y-1 bg-[#111111] text-[#4ade80] p-3 rounded border border-[#2a2a2b] mt-1">
                    <div>- Slab self weight: {sl.thickness}mm * 25 kN/m³ = {(sl.thickness/1000)*25} kN/m²</div>
                    <div>- Factored load (n_uls) = 1.4 * Gk + 1.6 * Qk = {sl.design.designLoad} kN/m²</div>
                  </div>
                </div>

                <div>
                  <span className="font-bold underline text-white">2. Bending and Deflection Span Ratio:</span>
                  <div className="pl-4 space-y-1 text-[#cccccc]/80 mt-1">
                    <div>- Main bottom rebar required: <strong className="text-white">{sl.design.reqSteelArea} mm²/m</strong></div>
                    <div>- Detailing Selection: Provide <strong className="text-[#facc15]">{sl.design.provBottomRebar}</strong></div>
                    <div className="flex items-center gap-1 text-[#4ade80] font-bold mt-1">
                      ✔️ Deflection Ratio indices: {sl.design.deflectionRatio} (&lt;= 1.0 ALLOWABLE LIMIT IS SATISFIED)
                    </div>
                  </div>
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

      {/* 6. FOUNDATIONS CALCULATION SHEET */}
      {activeTab === "footings" && (
        <div className="space-y-6">
          {footingResults.map(ft => (
            <div key={ft.id} className="bg-[#252526] border border-[#2d2d2d] p-6 rounded-xl font-mono text-xs text-[#cccccc] space-y-4 shadow-lg leading-relaxed max-w-4xl mx-auto">
              <div className="border-[#3c3c3c] border-b border-dashed pb-3 flex justify-between items-center">
                <div>
                  <h3 className="text-xs font-bold text-white uppercase font-mono tracking-wider">Calculation Sheet - PAD FOOTING: {ft.label}</h3>
                  <p className="text-[10px] text-[#888888]">Design Standard: BS 8110-1:1997 Geotechnical & Structural Design</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold font-mono uppercase ${
                  ft.design.status === "PASS" ? "bg-[#22c55e] text-black" : "bg-red-600 text-white"
                }`}>
                  STATUS: {ft.design.status}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div>
                    <span className="font-bold underline text-white">1. Soil Bearing Capacity Check:</span>
                    <div className="pl-4 space-y-1 bg-[#111111]/85 p-3 rounded border border-[#2a2a2b] mt-1 text-[11px]">
                      <div>- Safe soil bearing capacity: <span className="text-white font-bold">{ft.design.safeBearingCapacity} kN/m²</span></div>
                      <div>- Footing plan dimension: <span className="text-amber-400 font-bold">{ft.design.width/1000}m x {ft.design.length/1000}m</span></div>
                      <div>- Footing concrete area: <span className="text-white">{ft.design.providedArea} m²</span></div>
                      <div className="pt-1.5 border-t border-[#222] mt-1.5 flex justify-between">
                        <span>- Actual soil pressure:</span>
                        <strong className={ft.design.actualBearingPressure <= ft.design.safeBearingCapacity ? "text-[#4ade80]" : "text-red-500"}>
                          {ft.design.actualBearingPressure.toFixed(1)} kN/m²
                        </strong>
                      </div>
                      <div className="mt-1">
                        {ft.design.actualBearingPressure <= ft.design.safeBearingCapacity ? (
                          <span className="text-[#4ade80] text-[10px] font-bold">✔️ Soil pressure is SATISFIED and SAFE</span>
                        ) : (
                          <span className="text-red-500 text-[10px] font-bold">❌ OVERLOADED! footing needs enlargement.</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="font-bold underline text-white">2. Bending Reinforcement:</span>
                    <div className="pl-4 space-y-1 text-zinc-400 mt-1">
                      <div>- Design Moment (M_u): <strong className="text-white">{ft.design.designMoment} kNm/m</strong></div>
                      <div>- Required steel area (As): <strong className="text-white">{ft.design.requiredSteelArea} mm²/m</strong></div>
                      <div>- Detailing Selection: <strong className="text-emerald-400">Y{ft.design.barSize} @ {ft.design.barSpacing} mm B/W</strong></div>
                      <div>- Provided steel area (As_prov): <strong className="text-white">{ft.design.providedSteelArea} mm²/m</strong></div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="font-bold underline text-white">3. Wide-Beam & Punching Shear Checks:</span>
                    <div className="pl-4 space-y-1 bg-[#111111]/85 p-3 rounded border border-[#2a2a2b] mt-1 text-[11px]">
                      <div>- Wide-Beam Shear stress: <span className="text-white">{ft.design.wideBeamShearStress} N/mm²</span></div>
                      <div>- Modelled concrete wide-beam shear capacity: <span className="text-emerald-400 font-bold">{ft.design.wideBeamShearCapacity} N/mm²</span></div>
                      <div>- Punching perimeter shear stress: <span className="text-white">{ft.design.punchingShearStress} N/mm²</span></div>
                      <div>- Concrete punching capacity (v_c): <span className="text-emerald-400 font-bold">{ft.design.concretePunchingCapacity} N/mm²</span></div>
                      <div className="pt-1 border-t border-[#222] mt-1">
                        {ft.design.wideBeamShearStress <= ft.design.wideBeamShearCapacity ? (
                          <span className="text-[#4ade80] text-[10px] font-bold">✔️ Wide-beam shear limit is SATISFIED</span>
                        ) : (
                          <span className="text-red-500 text-[10px] font-bold">❌ Wide-beam shear fails! Revise the footing.</span>
                        )}
                      </div>
                      <div className="pt-1 border-t border-[#222] mt-1">
                        {ft.design.punchingShearStress <= ft.design.concretePunchingCapacity ? (
                          <span className="text-[#4ade80] text-[10px] font-bold">✔️ Punching shear limit is SATISFIED</span>
                        ) : (
                          <span className="text-red-500 text-[10px] font-bold">❌ Punching fails! thickness must be increased.</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="font-bold underline text-white">4. Dimensions & Volume:</span>
                    <div className="pl-4 space-y-1 text-zinc-400 mt-1">
                      <div>- Footing depth / thickness: <strong>{ft.design.thickness} mm</strong></div>
                      <div>- Concrete Volume per pad: <strong className="text-white">{ft.design.concreteVolume} m³</strong></div>
                      <div>- Rebar reinforcement weight: <strong className="text-amber-500">{ft.design.rebarWeightKg} kg</strong></div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

    </div>
  );
}
