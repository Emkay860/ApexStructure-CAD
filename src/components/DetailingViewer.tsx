/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Project, Beam, Column, ColumnShape } from "../types";
import { designBeam, designColumn } from "../utils/engineering";
import { Copy, FileText, Layout, Printer } from "lucide-react";

interface DetailingViewerProps {
  project: Project;
}

export default function DetailingViewer({ project }: DetailingViewerProps) {
  const [activeTab, setActiveTab] = useState<"beam" | "column" | "notes">("beam");
  const [selectedBeamId, setSelectedBeamId] = useState<string>(project.beams[0]?.id || "");
  const [selectedColumnId, setSelectedColumnId] = useState<string>(project.columns[0]?.id || "");
  const [cadBackground, setCadBackground] = useState<"cad" | "paper">("cad");

  const currentBeam = project.beams.find(b => b.id === selectedBeamId) || project.beams[0];
  const currentColumn = project.columns.find(c => c.id === selectedColumnId) || project.columns[0];

  // Run designs for detailing parameters
  const beamResult = currentBeam 
    ? designBeam(currentBeam, project.slabs, project.gridLines, project.materials) 
    : null;
    
  const colResult = currentColumn 
    ? designColumn(currentColumn, project.beams, project.slabs, project.gridLines, project.materials) 
    : null;

  // Print function
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col gap-6" id="detailing_viewer_root">
      {/* Control Panel */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[#252526] border border-[#2d2d2d] rounded-xl shadow-md">
        <div className="flex bg-[#1e1e1e] rounded p-1 border border-[#2d2d2d]">
          <button
            onClick={() => setActiveTab("beam")}
            className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "beam" ? "bg-[#007acc] text-white font-extrabold shadow-sm" : "text-[#888888] hover:text-[#cccccc]"
            }`}
            id="tab_beam_detailing"
          >
            📏 Beam Detailing (A1)
          </button>
          <button
            onClick={() => setActiveTab("column")}
            className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "column" ? "bg-[#007acc] text-white font-extrabold shadow-sm" : "text-[#888888] hover:text-[#cccccc]"
            }`}
            id="tab_column_detailing"
          >
            🔲 Column Detailing
          </button>
          <button
            onClick={() => setActiveTab("notes")}
            className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "notes" ? "bg-[#007acc] text-white font-extrabold shadow-sm" : "text-[#888888] hover:text-[#cccccc]"
            }`}
            id="tab_structural_notes"
          >
            📋 Standard Notes & Stamps
          </button>
        </div>

        {/* Selection filters */}
        <div className="flex flex-wrap items-center gap-3">
          {activeTab === "beam" && project.beams.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#888888] font-mono font-medium">Select Beam:</span>
              <select
                value={selectedBeamId}
                onChange={(e) => setSelectedBeamId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#1e1e1e] border border-[#2d2d2d] rounded text-white font-mono focus:outline-none"
              >
                {project.beams.map(b => (
                  <option key={b.id} value={b.id}>{b.name} ({b.spanLength.toFixed(1)}m span)</option>
                ))}
              </select>
            </div>
          )}

          {activeTab === "column" && project.columns.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#888888] font-mono font-medium">Select Column:</span>
              <select
                value={selectedColumnId}
                onChange={(e) => setSelectedColumnId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#1e1e1e] border border-[#2d2d2d] rounded text-white font-mono focus:outline-none"
              >
                {project.columns.map((col, idx) => {
                  const gx = project.gridLines.find(g => g.id === col.gridXId)?.label || "";
                  const gy = project.gridLines.find(g => g.id === col.gridYId)?.label || "";
                  return (
                    <option key={col.id} value={col.id}>Column at Grid {gx}-{gy}</option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="flex bg-[#1e1e1e] rounded p-1 border border-[#2d2d2d]">
            <button
              onClick={() => setCadBackground("cad")}
              className={`px-2 py-1 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
                cadBackground === "cad" ? "bg-[#007acc] text-white" : "text-[#888888] hover:text-[#cccccc]"
              }`}
            >
              AutoCAD Theme
            </button>
            <button
              onClick={() => setCadBackground("paper")}
              className={`px-2 py-1 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
                cadBackground === "paper" ? "bg-[#007acc] text-white" : "text-[#888888] hover:text-[#cccccc]"
              }`}
            >
              White Sheet
            </button>
          </div>

          <button
            onClick={handlePrint}
            className="px-3 py-1.5 text-xs font-mono font-bold text-black bg-[#22c55e] hover:bg-[#1eb052] rounded shadow-md cursor-pointer flex items-center gap-1 transition-colors"
          >
            <Printer className="w-4 h-4" /> PRINT SHEET
          </button>
        </div>
      </div>

      {/* Main Detailing Sheet Container */}
      <div 
        className="border border-[#2d2d2d] rounded-xl p-6 overflow-auto max-w-full flex flex-col items-center shadow-lg"
        style={{
          backgroundColor: cadBackground === "cad" ? "#111827" : "#FFFFFF",
          color: cadBackground === "cad" ? "#FFFFFF" : "#0F172A",
          minHeight: "650px"
        }}
      >
        <div className="w-full max-w-[1000px] border border-dashed border-[#ff8800]/40 p-8 rounded bg-transparent flex flex-col justify-between" style={{ minHeight: "750px" }}>
          
          {/* BEAM DETAILING TAB */}
          {activeTab === "beam" && currentBeam && beamResult && (
            <div className="space-y-8 flex-1">
              <div>
                <h2 className="text-xl font-mono font-bold tracking-tight text-center" style={{ color: cadBackground === "cad" ? "#38BDF8" : "#1A56DB" }}>
                  REINFORCED CONCRETE DETAILED DRAWING
                </h2>
                <p className="text-center font-mono text-xs text-slate-400 mt-1">
                  DETAILED BEAM SECTION & RUN: {currentBeam.name} - {currentBeam.width}mm X {currentBeam.depth}mm DEEP
                </p>
              </div>

              {/* Beam Elevation (Longitudinal View) */}
              <div className="space-y-3">
                <span className="text-xs font-bold font-mono text-amber-500 uppercase">1. Longitudinal Section (Elevation) - Scale 1:20</span>
                <div 
                  className="w-full border p-4 flex items-center justify-center rounded-lg"
                  style={{ 
                    backgroundColor: cadBackground === "cad" ? "#0F172A" : "#F8FAFC", 
                    borderColor: cadBackground === "cad" ? "rgba(255,255,255,0.1)" : "#E2E8F0" 
                  }}
                >
                  <svg width="850" height="250" viewBox="0 0 850 250" className="overflow-visible">
                    {/* Background Gradients */}
                    <rect x="0" y="0" width="850" height="250" fill="none" />

                    {/* Column Supports (left, right) */}
                    <rect x="80" y="40" width="60" height="150" fill="transparent" stroke={cadBackground === "cad" ? "#312E81" : "#E2E8F0"} strokeWidth="1.5" strokeDasharray="5,5" />
                    <rect x="710" y="40" width="60" height="150" fill="transparent" stroke={cadBackground === "cad" ? "#312E81" : "#E2E8F0"} strokeWidth="1.5" strokeDasharray="5,5" />

                    <text x="110" y="210" fill={cadBackground === "cad" ? "#94A3B8" : "#475569"} fontSize="11" textAnchor="middle" fontFamily="monospace">SUPPORT PIER (C1)</text>
                    <text x="740" y="210" fill={cadBackground === "cad" ? "#94A3B8" : "#475569"} fontSize="11" textAnchor="middle" fontFamily="monospace">SUPPORT PIER (C2)</text>

                    {/* Beam outline */}
                    <rect x="140" y="80" width="570" height="70" fill={cadBackground === "cad" ? "rgba(16, 185, 129, 0.05)" : "#F1F5F9"} stroke={cadBackground === "cad" ? "#10B981" : "#059669"} strokeWidth="2" />
                    <text x="425" y="120" fill={cadBackground === "cad" ? "#10B981" : "#047857"} fontSize="13" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                      BEAM DESIGN: {currentBeam.name}
                    </text>

                    {/* REINFORCEMENTS LAYER */}
                    {/* Top tension rebar line (Hangers) */}
                    <line x1="100" y1="90" x2="750" y2="90" stroke="#EF4444" strokeWidth="2.5" />
                    <path d="M 100 90 L 100 110" stroke="#EF4444" strokeWidth="2.5" fill="none" /> {/* L hook */}
                    <path d="M 750 90 L 750 110" stroke="#EF4444" strokeWidth="2.5" fill="none" />

                    {/* Bottom main tension bars */}
                    <line x1="100" y1="140" x2="750" y2="140" stroke="#EC4899" strokeWidth="3" />
                    <path d="M 100 140 L 100 120" stroke="#EC4899" strokeWidth="3" fill="none" /> {/* L hook */}
                    <path d="M 750 140 L 750 120" stroke="#EC4899" strokeWidth="3" fill="none" />

                    {/* Links/Stirrups vertical lines (shows density near support nodes) */}
                    {/* Left support dense links */}
                    {[145, 160, 175, 190, 205, 220, 235, 250].map((lx) => (
                      <line key={`L-${lx}`} x1={lx} y1="90" x2={lx} y2="140" stroke="#F59E0B" strokeWidth="1.2" />
                    ))}
                    {/* Midspan spacing links */}
                    {[275, 310, 345, 380, 415, 450, 485, 520, 555, 590, 615].map((lx) => (
                      <line key={`M-${lx}`} x1={lx} y1="90" x2={lx} y2="140" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2,2" />
                    ))}
                    {/* Right support dense links */}
                    {[635, 650, 665, 680, 695, 710, 725, 740, 747].map((lx) => (
                      <line key={`R-${lx}`} x1={lx} y1="90" x2={lx} y2="140" stroke="#F59E0B" strokeWidth="1.2" />
                    ))}

                    {/* TEXT LABELS */}
                    {/* Top support label */}
                    <text x="425" y="75" fill="#EF4444" fontSize="10" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                      {beamResult.provSteelAreaSupport} HANGERS (T1 & T2)
                    </text>
                    <path d="M 425 80 L 425 88" stroke="#EF4444" strokeWidth="1" strokeDasharray="2,2" />

                    {/* Bottom main steel label */}
                    <text x="425" y="160" fill="#EC4899" fontSize="10" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                      {beamResult.provSteelAreaMidSpan} MAIN TENSION BARS (B1)
                    </text>
                    <path d="M 425 142 L 425 150" stroke="#EC4899" strokeWidth="1" strokeDasharray="2,2" />

                    {/* Links stirrups label pointer */}
                    <text x="210" y="185" fill="#F59E0B" fontSize="9" fontWeight="semibold" textAnchor="middle" fontFamily="monospace">
                      Links: {beamResult.linkDetails}
                    </text>
                    <path d="M 210 175 L 210 140" stroke="#F59E0B" strokeWidth="0.8" />

                    {/* Total Span Indicator */}
                    <line x1="140" y1="230" x2="710" y2="230" stroke={cadBackground === "cad" ? "#FFFFFF" : "#475569"} strokeWidth="1" />
                    <line x1="140" y1="225" x2="140" y2="235" stroke={cadBackground === "cad" ? "#FFFFFF" : "#475569"} strokeWidth="1" />
                    <line x1="710" y1="225" x2="710" y2="235" stroke={cadBackground === "cad" ? "#FFFFFF" : "#475569"} strokeWidth="1" />
                    <text x="425" y="242" fill={cadBackground === "cad" ? "#FFFFFF" : "#475569"} fontSize="11" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                      CLEAR SPAN = {currentBeam.spanLength.toFixed(2)} meters
                    </text>
                  </svg>
                </div>
              </div>

              {/* Beam Cross Section Detail */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <span className="text-xs font-bold font-mono text-amber-500 uppercase">2. Typical Beam Cross Section - Scale 1:10</span>
                  <div 
                    className="h-56 border p-4 flex items-center justify-center rounded-lg"
                    style={{ 
                      backgroundColor: cadBackground === "cad" ? "#0F172A" : "#F8FAFC", 
                      borderColor: cadBackground === "cad" ? "rgba(255,255,255,0.1)" : "#E2E8F0" 
                    }}
                  >
                    <svg width="220" height="200" viewBox="0 0 220 200" className="overflow-visible">
                      {/* Section outline rect */}
                      <rect x="50" y="20" width="120" height="150" fill="none" stroke={cadBackground === "cad" ? "#10B981" : "#059669"} strokeWidth="2" />
                      
                      {/* Shear strap stirrup outline */}
                      <rect x="62" y="32" width="96" height="126" fill="none" stroke="#F59E0B" strokeWidth="1.5" rx="4" />
                      
                      {/* Anchorage Hanger bars - 2 circles top */}
                      <circle cx="70" cy="40" r="5" fill="#EF4444" />
                      <circle cx="150" cy="40" r="5" fill="#EF4444" />

                      {/* Bottom tension bars - circles */}
                      <circle cx="70" cy="150" r="6" fill="#EC4899" />
                      <circle cx="110" cy="150" r="6" fill="#EC4899" />
                      <circle cx="150" cy="150" r="6" fill="#EC4899" />

                      {/* Legend notations */}
                      <text x="180" y="44" fill="#EF4444" fontSize="9" fontWeight="bold" fontFamily="monospace">2Y12 (Hang.)</text>
                      <line x1="155" y1="40" x2="175" y2="40" stroke="#EF4444" strokeWidth="0.8" />

                      <text x="180" y="154" fill="#EC4899" fontSize="9" fontWeight="bold" fontFamily="monospace">{beamResult.provSteelAreaMidSpan} (Main)</text>
                      <line x1="155" y1="150" x2="175" y2="150" stroke="#EC4899" strokeWidth="0.8" />

                      {/* Dimension labels width & depth */}
                      <text x="110" y="185" fill={cadBackground === "cad" ? "#FFFFFF" : "#1E293B"} fontSize="9.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">
                        Width = {currentBeam.width}mm
                      </text>
                      <text x="30" y="95" fill={cadBackground === "cad" ? "#FFFFFF" : "#1E293B"} fontSize="9.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle" transform="rotate(-90, 30, 95)">
                        Depth = {currentBeam.depth}mm
                      </text>
                    </svg>
                  </div>
                </div>

                {/* Material Scheduling Summary card */}
                <div className="space-y-3">
                  <span className="text-xs font-bold font-mono text-amber-500 uppercase">3. Detailing Schedule Parameters</span>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 font-mono text-xs text-slate-300 space-y-2.5">
                    <div className="text-[#3fc1ff] font-bold border-b border-sky-400/20 pb-1">Nigeria Reinforcement Standards</div>
                    <div className="flex justify-between">
                      <span>Concrete cover to rebar:</span>
                      <span className="text-white">25 mm</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Aggregates limit size:</span>
                      <span className="text-white">20 mm (Hard Granite)</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Lap Anchorage Length:</span>
                      <span className="text-white">40 * bar dia (~640mm)</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Splicing standard:</span>
                      <span className="text-white">Offset splicing rules</span>
                    </div>
                    <div className="flex justify-between text-[#facc15] font-bold pt-1.5 border-t border-slate-800">
                      <span>Total Beam Concrete:</span>
                      <span>{beamResult.concreteVolume} m³</span>
                    </div>
                    <div className="flex justify-between text-[#facc15] font-bold">
                      <span>Beam Rebar Weight:</span>
                      <span>{beamResult.rebarWeightKg} kg</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COLUMN DETAILING TAB */}
          {activeTab === "column" && currentColumn && colResult && (
            <div className="space-y-8 flex-1">
              <div>
                <h2 className="text-xl font-mono font-bold tracking-tight text-center" style={{ color: cadBackground === "cad" ? "#38BDF8" : "#1A56DB" }}>
                  COLUMN REINFORCED REBAR DETAIL VIEWER
                </h2>
                <p className="text-center font-mono text-xs text-slate-400 mt-1">
                  DETAILED VIEW OF VERTICAL COLUMN: {currentColumn.width}mm X {currentColumn.depth}mm PIER
                </p>
              </div>

              {/* Column Layout */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                {/* Column Cross Section SVG */}
                <div className="space-y-3">
                  <span className="text-xs font-bold font-mono text-emerald-500 uppercase">1. Cross-Section Plan View - Scale 1:10</span>
                  <div 
                    className="h-64 border p-4 flex items-center justify-center rounded-lg"
                    style={{ 
                      backgroundColor: cadBackground === "cad" ? "#0F172A" : "#F8FAFC", 
                      borderColor: cadBackground === "cad" ? "rgba(255,255,255,0.1)" : "#E2E8F0" 
                    }}
                  >
                    <svg width="240" height="220" viewBox="0 0 240 220" className="overflow-visible">
                      {/* Column Boundary block */}
                      {currentColumn.shape === ColumnShape.RECTANGULAR ? (
                        <rect x="50" y="30" width="130" height="130" fill="none" stroke={cadBackground === "cad" ? "#10B981" : "#059669"} strokeWidth="2.5" />
                      ) : (
                        <circle cx="115" cy="95" r="65" fill="none" stroke={cadBackground === "cad" ? "#10B981" : "#059669"} strokeWidth="2.5" />
                      )}

                      {/* Links loop */}
                      <rect x="62" y="42" width="106" height="106" fill="none" stroke="#F59E0B" strokeWidth="1.5" rx="6" />

                      {/* Longitudinal bars (Circles) - 4 standard corner bars */}
                      <circle cx="68" cy="48" r="6" fill="#F43F5E" />
                      <circle cx="162" cy="48" r="6" fill="#F43F5E" />
                      <circle cx="68" cy="142" r="6" fill="#F43F5E" />
                      <circle cx="162" cy="142" r="6" fill="#F43F5E" />

                      {/* Additional middle bars if count is 6 */}
                      {colResult.mainBarCount >= 6 && (
                        <>
                          <circle cx="115" cy="48" r="6" fill="#F43F5E" />
                          <circle cx="115" cy="142" r="6" fill="#F43F5E" />
                        </>
                      )}

                      {/* Additional sidebar bars if count is 8 */}
                      {colResult.mainBarCount >= 8 && (
                        <>
                          <circle cx="68" cy="95" r="6" fill="#F43F5E" />
                          <circle cx="162" cy="95" r="6" fill="#F43F5E" />
                        </>
                      )}

                      {/* Dimension lines */}
                      <text x="115" y="182" fill={cadBackground === "cad" ? "#FFFFFF" : "#1E293B"} fontSize="10" fontWeight="bold" fontFamily="monospace" textAnchor="middle">
                        Width b = {currentColumn.width}mm
                      </text>
                      <text x="32" y="95" fill={cadBackground === "cad" ? "#FFFFFF" : "#1E293B"} fontSize="10" fontWeight="bold" fontFamily="monospace" textAnchor="middle" transform="rotate(-90, 32, 95)">
                        Depth h = {currentColumn.depth}mm
                      </text>

                      {/* Detail steel pointers */}
                      <text x="185" y="98" fill="#F43F5E" fontSize="9" fontWeight="bold" fontFamily="monospace">
                        {colResult.mainBarCount}Y{colResult.mainBarSize}
                      </text>
                      <line x1="164" y1="95" x2="182" y2="95" stroke="#F43F5E" strokeWidth="0.8" />
                    </svg>
                  </div>
                </div>

                {/* Specifications details */}
                <div className="space-y-3">
                  <span className="text-xs font-bold font-mono text-emerald-500 uppercase">2. Column Structural Audit</span>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 font-mono text-xs text-slate-300 space-y-3">
                    <div className="text-emerald-400 font-bold border-b border-emerald-400/20 pb-1">Calculation parameters (NBC Standards)</div>
                    <div className="flex justify-between">
                      <span>Ultimate Axial Load N:</span>
                      <span className="text-white font-bold">{colResult.ultimateAxialLoad} kN</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Concrete Volume:</span>
                      <span className="text-white">{colResult.concreteVolume.toFixed(3)} m³</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Weight of steel:</span>
                      <span className="text-white">{colResult.rebarWeightKg} kg</span>
                    </div>
                    <div className="flex justify-between text-emerald-400 font-bold border-t border-slate-800 pt-1.5 bg-[#1a1a1b]/40">
                      <span>Provided Steel Area:</span>
                      <span>{colResult.providedSteelArea} mm²</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Steel volume %:</span>
                      <span className={colResult.steelPercentage < 0.4 ? "text-red-500" : "text-white"}>
                        {colResult.steelPercentage}% (Min 0.4%)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bind Links size:</span>
                      <span className="text-white">Y{colResult.linkSize} @ {colResult.linkSpacing}mm</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STRUCTURAL NOTES TAB */}
          {activeTab === "notes" && (
            <div className="space-y-6 flex-1 text-slate-700">
              <h3 className="text-lg font-bold font-mono text-slate-800 border-b border-slate-200 pb-2 flex items-center gap-1.5" style={{ color: cadBackground === "cad" ? "#FFFFFF" : "" }}>
                📋 Standard Structural Notes & COREN Certification Requirements
              </h3>

              <div 
                className="p-5 border rounded-lg font-mono text-[11px] leading-relaxed space-y-4"
                style={{ 
                  backgroundColor: cadBackground === "cad" ? "#0F172A" : "#FFFFFF", 
                  borderColor: cadBackground === "cad" ? "rgba(255,255,255,0.1)" : "#E2E8F0",
                  color: cadBackground === "cad" ? "#D1D5DB" : ""
                }}
              >
                <div className="font-bold text-center border-b border-dashed pb-2 underline mb-2 tracking-wide" style={{ color: cadBackground === "cad" ? "#818CF8" : "#1A56DB" }}>
                  A. STRUCTURAL DESIGN AND SPECIFICATION NOTES
                </div>
                <div>
                  <strong>1. GENERAL SPECIFICATIONS:</strong>
                  <ul className="list-disc pl-4 space-y-1 mt-1 font-mono">
                    <li>This design complies with the NBC (Nigerian Building Code) and BS 8110 (Parts 1, 2 & 3: Structural Use of Concrete).</li>
                    <li>All structural dimensions are to be verified on-site by the project site director before commencement of shuttering.</li>
                  </ul>
                </div>

                <div>
                  <strong>2. MATERIALS SPECIFICATIONS:</strong>
                  <ul className="list-disc pl-4 space-y-1 mt-1 font-mono">
                    <li><strong>Concrete work:</strong> Characteristic compressive strength at 28-day curing period shall be C20/25 (f_cu = 20 N/mm²) for beams, slabs and common foundation columns. Volumetric mix ratio is <strong>1:2:4</strong> (Dangote structural Portland cement, local sharp sand, clean crushed 3/4" granite aggregate).</li>
                    <li><strong>Reinforcement:</strong> High-yield steel reinforcement bars denoted by prefix Y (f_y = 410 N/mm²) and links/stirrups mild bond standard bars (f_yv = 250 N/mm²).</li>
                  </ul>
                </div>

                <div>
                  <strong>3. REINFORCED CONCRETE NOMINAL COVERS:</strong>
                  <div className="grid grid-cols-3 gap-2 mt-2 font-mono bg-slate-800/25 p-2 rounded border border-dashed text-center">
                    <div>SLAB PANEL: <strong style={{ color: "#10B981" }}>20mm</strong></div>
                    <div>BEAM GIRDERS: <strong style={{ color: "#10B981" }}>25mm</strong></div>
                    <div>COLUMN PIERS: <strong style={{ color: "#10B981" }}>30mm</strong></div>
                  </div>
                </div>

                <div className="pt-4 border-t border-dashed mt-4 text-center">
                  <div className="inline-block p-4 border-2 border-slate-500 rounded text-center max-w-[320px] font-mono mx-auto">
                    <div className="text-[10px] font-bold">COUNCIL FOR THE REGULATION OF ENGINEERING IN NIGERIA (COREN)</div>
                    <div className="w-24 h-24 border-2 border-dashed border-slate-400 mx-auto my-3 flex items-center justify-center text-[9px] text-slate-400 text-center">
                      PLACE PROFESSIONAL COREN ENGINE REGISTRATION STAMP HERE
                    </div>
                    <div className="text-[8px] text-slate-500 select-none">Applet Ref: NAU/PRO/STR/2026/06</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TITLE SHEET BLOCK (CAD BORDER SHEET) */}
          <div className="border-t-2 border-slate-400 pt-4 mt-8 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono select-none">
            <div className="border border-[#2d2d2d] p-2.5 rounded flex flex-col justify-between">
              <div>PROJECT: <strong className="block text-slate-400 dark:text-slate-300 mt-1 uppercase">{project.name || "UNNAMED BUILDING DESIGN"}</strong></div>
              <div className="mt-2 text-[10px] text-slate-400">LOCATION: {project.location || "LAGOS, NIGERIA"}</div>
            </div>
            <div className="border border-[#2d2d2d] p-2.5 rounded flex flex-col justify-between">
              <div>CLIENT: <strong className="block text-slate-400 dark:text-slate-300 mt-1 uppercase">{project.client || "PRIVATE INVESTOR"}</strong></div>
              <div className="mt-2 text-[10px] text-slate-400">DESIGN STANDARD: BS 8110 (1997) / NBC COREN Standard</div>
            </div>
            <div className="border border-[#2d2d2d] p-2.5 rounded grid grid-cols-2 gap-1.5 text-[10px]">
              <div>DWG NO: <strong className="block text-[#ff8800]">N-dwg-ST-01</strong></div>
              <div>SCALE: <strong className="block">As Noted</strong></div>
              <div>DESIGNED: <strong className="block truncate uppercase">{project.designedBy || "N/A"}</strong></div>
              <div>CHECKED: <strong className="block truncate uppercase">{project.checkedBy || "N/A"}</strong></div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
