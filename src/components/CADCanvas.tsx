/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { GridLine, Column, Beam, Slab, ColumnShape, BlockType } from "../types";
import { getBlockWallUnitWeight, getSlabBoundarySpans } from "../utils/engineering";
import { Plus, Trash, Edit, RefreshCw } from "lucide-react";

interface CADCanvasProps {
  gridLines: GridLine[];
  columns: Column[];
  beams: Beam[];
  slabs: Slab[];
  onAddColumn: (gridXId: string, gridYId: string) => void;
  onAddBeam: (startGridXId: string, startGridYId: string, endGridXId: string, endGridYId: string) => void;
  onAddSlab: (gx1: string, gx2: string, gy1: string, gy2: string) => void;
  onUpdateColumn: (col: Column) => void;
  onUpdateBeam: (bm: Beam) => void;
  onUpdateSlab: (sl: Slab) => void;
  onDeleteColumn: (id: string) => void;
  onDeleteBeam: (id: string) => void;
  onDeleteSlab: (id: string) => void;
  selectedElement: { type: "column" | "beam" | "slab"; id: string } | null;
  setSelectedElement: (el: { type: "column" | "beam" | "slab"; id: string } | null) => void;
  onDeleteMultipleElements: (elements: { type: "column" | "beam" | "slab"; id: string }[]) => void;
  onUpdateGridLines: (grids: GridLine[]) => void;
}

export default function CADCanvas({
  gridLines,
  columns,
  beams,
  slabs,
  onAddColumn,
  onAddBeam,
  onAddSlab,
  onUpdateColumn,
  onUpdateBeam,
  onUpdateSlab,
  onDeleteColumn,
  onDeleteBeam,
  onDeleteSlab,
  selectedElement,
  setSelectedElement,
  onDeleteMultipleElements,
  onUpdateGridLines
}: CADCanvasProps) {
  // UI states
  const [activeTabTool, setActiveTabTool] = useState<"select" | "column" | "beam" | "slab">("select");
  const [cadBackground, setCadBackground] = useState<"classic" | "light">("classic");
  const [sidebarTab, setSidebarTab] = useState<"inspector" | "navigator" | "grid">("grid");
  const [checkedIds, setCheckedIds] = useState<{ [key: string]: boolean }>({});

  const [newGridAxis, setNewGridAxis] = useState<"X" | "Y">("X");
  const [newGridLabel, setNewGridLabel] = useState("");
  const [newGridCoord, setNewGridCoord] = useState("");
  
  // Creation helpers state
  const [draftStartJunction, setDraftStartJunction] = useState<{ xId: string; yId: string } | null>(null);
  const [hoveredJunction, setHoveredJunction] = useState<{ xId: string; yId: string } | null>(null);

  // Auto-switch to properties tab when an element is clicked/selected
  React.useEffect(() => {
    if (selectedElement) {
      setSidebarTab("inspector");
    }
  }, [selectedElement]);

  // Filter grid coordinates
  const xGrids = [...gridLines].filter(g => g.axis === "X").sort((a, b) => a.coord - b.coord);
  const yGrids = [...gridLines].filter(g => g.axis === "Y").sort((a, b) => a.coord - b.coord);

  // SVG Dimension mappings
  const padLeft = 80;
  const padTop = 60;
  const scaleMetersToPx = 80; // 1 meter = 80 pixels

  const canvasWidth = Math.max(700, (xGrids[xGrids.length - 1]?.coord || 5) * scaleMetersToPx + padLeft * 2);
  const canvasHeight = Math.max(500, (yGrids[yGrids.length - 1]?.coord || 5) * scaleMetersToPx + padTop * 2);

  // Convert real coordinates to SVG coords
  const getX = (coord: number) => padLeft + coord * scaleMetersToPx;
  const getY = (coord: number) => canvasHeight - padTop - coord * scaleMetersToPx; // Invert to draw upwards

  // Handle intersection click (grid cross clicks)
  const handleJunctionClick = (gxId: string, gyId: string) => {
    if (activeTabTool === "column") {
      // Check if column already exists
      const exists = columns.find(c => c.gridXId === gxId && c.gridYId === gyId);
      if (!exists) {
        onAddColumn(gxId, gyId);
      } else {
        setSelectedElement({ type: "column", id: exists.id });
      }
    } else if (activeTabTool === "beam") {
      if (!draftStartJunction) {
        setDraftStartJunction({ xId: gxId, yId: gyId });
      } else {
        const isSamePoint = draftStartJunction.xId === gxId && draftStartJunction.yId === gyId;
        
        if (!isSamePoint) {
          // Verify if beam already exists
          const exists = beams.find(b => 
            ((b.startGridXId === draftStartJunction.xId && b.startGridYId === draftStartJunction.yId) &&
             (b.endGridXId === gxId && b.endGridYId === gyId)) ||
            ((b.startGridXId === gxId && b.startGridYId === gyId) &&
             (b.endGridXId === draftStartJunction.xId && b.endGridYId === draftStartJunction.yId))
          );
          if (!exists) {
            onAddBeam(draftStartJunction.xId, draftStartJunction.yId, gxId, gyId);
          }
        }
        setDraftStartJunction(null);
      }
    } else if (activeTabTool === "slab") {
      if (!draftStartJunction) {
        setDraftStartJunction({ xId: gxId, yId: gyId });
      } else {
        // Assume bounding panel from draftStart to current
        // Find grid boundaries
        const idxStartValX = xGrids.findIndex(g => g.id === draftStartJunction.xId);
        const idxEndValX = xGrids.findIndex(g => g.id === gxId);
        const idxStartValY = yGrids.findIndex(g => g.id === draftStartJunction.yId);
        const idxEndValY = yGrids.findIndex(g => g.id === gyId);

        if (idxStartValX !== -1 && idxEndValX !== -1 && idxStartValY !== -1 && idxEndValY !== -1) {
          const x1Id = xGrids[Math.min(idxStartValX, idxEndValX)].id;
          const x2Id = xGrids[Math.max(idxStartValX, idxEndValX)].id;
          const y1Id = yGrids[Math.min(idxStartValY, idxEndValY)].id;
          const y2Id = yGrids[Math.max(idxStartValY, idxEndValY)].id;

          if (x1Id !== x2Id && y1Id !== y2Id) {
            // Verify if slab already exists
            const exists = slabs.find(s => 
              s.gridX1Id === x1Id && s.gridX2Id === x2Id && s.gridY1Id === y1Id && s.gridY2Id === y2Id
            );
            if (!exists) {
              onAddSlab(x1Id, x2Id, y1Id, y2Id);
            }
          }
        }
        setDraftStartJunction(null);
      }
    }
  };

  // Find concrete elements details for displaying selected sidebar inspector
  const activeCol = selectedElement?.type === "column" ? columns.find(c => c.id === selectedElement.id) : null;
  const activeBm = selectedElement?.type === "beam" ? beams.find(b => b.id === selectedElement.id) : null;
  const activeSl = selectedElement?.type === "slab" ? slabs.find(s => s.id === selectedElement.id) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6" id="cad_canvas_root">
      {/* Visual Canvas Panel */}
      <div className="lg:col-span-3 flex flex-col bg-[#1e1e1e] rounded-xl border border-[#2d2d2d] overflow-hidden shadow-lg">
        {/* Navigation Toolbar */}
        <div className="flex flex-wrap items-center justify-between px-3.5 py-2 bg-[#252526] border-b border-[#2d2d2d] gap-2">
          {/* Action tools */}
          <div className="flex items-center gap-1 flex-wrap">
            <button
              onClick={() => { setActiveTabTool("select"); setDraftStartJunction(null); }}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer ${
                activeTabTool === "select"
                  ? "bg-[#007acc] text-white shadow-inner font-extrabold border border-[#0098ff]"
                  : "bg-[#2d2d2d] text-[#cccccc]/80 hover:bg-[#383838] border border-[#3c3c3c]"
              }`}
              id="tool_select"
            >
              🔍 SELECT / MEASURE
            </button>
            <button
              onClick={() => { setActiveTabTool("column"); setDraftStartJunction(null); }}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer ${
                activeTabTool === "column"
                  ? "bg-[#22c55e] text-black shadow-inner font-extrabold border border-[#4ade80]"
                  : "bg-[#2d2d2d] text-[#cccccc]/80 hover:bg-[#383838] border border-[#3c3c3c]"
              }`}
              id="tool_pillar"
            >
              🔳 PLACE PILLAR (COL)
            </button>
            <button
              onClick={() => { setActiveTabTool("beam"); setDraftStartJunction(null); }}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer ${
                activeTabTool === "beam"
                  ? "bg-[#eab308] text-black shadow-inner font-extrabold border border-[#fef08a]"
                  : "bg-[#2d2d2d] text-[#cccccc]/80 hover:bg-[#383838] border border-[#3c3c3c]"
              }`}
              id="tool_beam"
            >
              ➖ PLACE BEAM
            </button>
            <button
              onClick={() => { setActiveTabTool("slab"); setDraftStartJunction(null); }}
              className={`px-3 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer ${
                activeTabTool === "slab"
                  ? "bg-[#a78bfa] text-black shadow-inner font-extrabold border border-[#ddd6fe]"
                  : "bg-[#2d2d2d] text-[#cccccc]/80 hover:bg-[#383838] border border-[#3c3c3c]"
              }`}
              id="tool_slab"
            >
              ⬜ ADD SLAB PANEL
            </button>
          </div>

          {/* Toggle background and hints */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[#888888] hidden xl:inline font-mono">
              {activeTabTool === "column" && "👉 Click grid intersection to map column"}
              {activeTabTool === "beam" && (draftStartJunction ? "👉 Click end intersection point" : "👉 Click start intersection point")}
              {activeTabTool === "slab" && (draftStartJunction ? "👉 Click opposite corner" : "👉 Choose first corner of panel")}
              {activeTabTool === "select" && "👉 Select columns, beams or slabs to run checks"}
            </span>

            <div className="flex bg-[#2d2d2d] rounded p-0.5 border border-[#3c3c3c]">
              <button
                onClick={() => setCadBackground("classic")}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                  cadBackground === "classic" ? "bg-[#111111] text-[#22c55e] border border-[#444444]" : "text-[#888888] hover:text-[#cccccc]"
                }`}
                id="btn_cad_theme_classic"
              >
                CLASSIC BLACK
              </button>
              <button
                onClick={() => setCadBackground("light")}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                  cadBackground === "light" ? "bg-white text-black shadow-xs" : "text-[#888888] hover:text-[#cccccc]"
                }`}
                id="btn_cad_theme_light"
              >
                LIGHT SHEET
              </button>
            </div>
          </div>
        </div>

        {/* CAD Canvas Viewer Container */}
        <div 
          className="flex-1 overflow-auto p-4 flex items-center justify-center transition-colors min-h-[450px]"
          style={{
            backgroundColor: cadBackground === "classic" ? "#090d16" : "#F8FAFC",
            backgroundImage: cadBackground === "classic" 
              ? "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 0)"
              : "radial-gradient(#CBD5E1 1px, transparent 0)",
            backgroundSize: "20px 20px"
          }}
        >
          <div className="relative" style={{ width: canvasWidth, height: canvasHeight }}>
            <svg 
              width={canvasWidth} 
              height={canvasHeight} 
              className="absolute top-0 left-0 overflow-visible"
              style={{ userSelect: "none" }}
            >
              {/* AutoCAD Grid Lines Layer */}
              {/* Horizontal Grids (1, 2, 3...) */}
              {yGrids.map((g, idx) => {
                const yPos = getY(g.coord);
                return (
                  <g key={g.id}>
                    {/* Grid line */}
                    <line
                      x1={padLeft - 20}
                      y1={yPos}
                      x2={canvasWidth - padLeft + 25}
                      y2={yPos}
                      stroke={cadBackground === "classic" ? "rgba(255, 255, 255, 0.18)" : "rgba(100, 116, 139, 0.3)"}
                      strokeDasharray="5,5"
                      strokeWidth="1.2"
                    />
                    {/* Grid bubble/text left */}
                    <circle
                      cx={padLeft - 35}
                      cy={yPos}
                      r="12"
                      fill={cadBackground === "classic" ? "#1B2234" : "#F1F5F9"}
                      stroke={cadBackground === "classic" ? "#38BDF8" : "#475569"}
                      strokeWidth="1.5"
                    />
                    <text
                      x={padLeft - 35}
                      y={yPos + 4}
                      fill={cadBackground === "classic" ? "#E0F2FE" : "#1E293B"}
                      fontSize="11"
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      {g.label}
                    </text>
                    {/* Coordinate offsets */}
                    {idx > 0 && (
                      <text
                        x={padLeft - 10}
                        y={getY((yGrids[idx-1].coord + g.coord) / 2) + 3}
                        fill={cadBackground === "classic" ? "#F59E0B" : "#B45309"}
                        fontSize="9"
                        fontFamily="monospace"
                        textAnchor="end"
                      >
                        {(g.coord - yGrids[idx-1].coord).toFixed(2)}m
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Vertical Grids (A, B, C...) */}
              {xGrids.map((g, idx) => {
                const xPos = getX(g.coord);
                return (
                  <g key={g.id}>
                    {/* Grid line */}
                    <line
                      x1={xPos}
                      y1={padTop - 15}
                      x2={xPos}
                      y2={canvasHeight - padTop + 20}
                      stroke={cadBackground === "classic" ? "rgba(255, 255, 255, 0.18)" : "rgba(100, 116, 139, 0.3)"}
                      strokeDasharray="5,5"
                      strokeWidth="1.2"
                    />
                    {/* Grid bubble bottom */}
                    <circle
                      cx={xPos}
                      cy={canvasHeight - padTop + 32}
                      r="12"
                      fill={cadBackground === "classic" ? "#1B2234" : "#F1F5F9"}
                      stroke={cadBackground === "classic" ? "#38BDF8" : "#475569"}
                      strokeWidth="1.5"
                    />
                    <text
                      x={xPos}
                      y={canvasHeight - padTop + 36}
                      fill={cadBackground === "classic" ? "#E0F2FE" : "#1E293B"}
                      fontSize="11"
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      {g.label}
                    </text>
                    {/* Dimension offset labels */}
                    {idx > 0 && (
                      <text
                        x={getX((xGrids[idx-1].coord + g.coord) / 2)}
                        y={canvasHeight - padTop + 15}
                        fill={cadBackground === "classic" ? "#F59E0B" : "#B45309"}
                        fontSize="9"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {(g.coord - xGrids[idx-1].coord).toFixed(2)}m
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Slabs Layer (Filled Semi-transparent grid regions) */}
              {slabs.map((s) => {
                const gX1 = xGrids.find(g => g.id === s.gridX1Id);
                const gX2 = xGrids.find(g => g.id === s.gridX2Id);
                const gY1 = yGrids.find(g => g.id === s.gridY1Id);
                const gY2 = yGrids.find(g => g.id === s.gridY2Id);

                if (!gX1 || !gX2 || !gY1 || !gY2) return null;

                const sx = getX(gX1.coord);
                const sw = getX(gX2.coord) - sx;
                const sy = getY(gY2.coord); // y2 is higher up index coord
                const sh = getY(gY1.coord) - sy;

                const isSelected = selectedElement?.type === "slab" && selectedElement.id === s.id;

                return (
                  <g key={s.id} style={{ pointerEvents: activeTabTool === "select" ? "auto" : "none" }}>
                    <rect
                      x={sx + 8}
                      y={sy + 8}
                      width={sw - 16}
                      height={sh - 16}
                      fill={
                        isSelected 
                          ? "rgba(139, 92, 246, 0.28)" 
                          : cadBackground === "classic" 
                            ? "rgba(139, 92, 246, 0.08)" 
                            : "rgba(139, 92, 246, 0.05)"
                      }
                      stroke={isSelected ? "#A78BFA" : "rgba(139, 92, 246, 0.2)"}
                      strokeWidth={isSelected ? "2" : "1"}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedElement({ type: "slab", id: s.id });
                      }}
                      className="cursor-pointer hover:fill-violet-500/15"
                    />
                    {/* Reinforced Concrete Standard Two-Way Detailing lines symbol inside slab */}
                    <line
                      x1={sx + sw / 2 - 15}
                      y1={sy + sh / 2 - 15}
                      x2={sx + sw / 2 + 15}
                      y2={sy + sh / 2 + 15}
                      stroke={cadBackground === "classic" ? "#8B5CF6" : "#7C3AED"}
                      strokeWidth="1.2"
                    />
                    <line
                      x1={sx + sw / 2 + 15}
                      y1={sy + sh / 2 - 15}
                      x2={sx + sw / 2 - 15}
                      y2={sy + sh / 2 + 15}
                      stroke={cadBackground === "classic" ? "#8B5CF6" : "#7C3AED"}
                      strokeWidth="1.2"
                    />
                    {/* Slab label text */}
                    <rect
                      x={sx + sw / 2 - 25}
                      y={sy + sh / 2 - 26}
                      width="50"
                      height="16"
                      rx="3"
                      fill={cadBackground === "classic" ? "#1F1A3A" : "#FFFFFF"}
                      stroke={isSelected ? "#8B5CF6" : "rgba(139, 92, 246, 0.3)"}
                      strokeWidth="1"
                    />
                    <text
                      x={sx + sw / 2}
                      y={sy + sh / 2 - 14}
                      fill={cadBackground === "classic" ? "#C084FC" : "#6D28D9"}
                      fontSize="9"
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      {s.name || `S-${s.thickness}`}
                    </text>
                  </g>
                );
              })}

              {/* Beams Layer */}
               {beams.map((b) => {
                const startX = xGrids.find(g => g.id === b.startGridXId);
                const startY = yGrids.find(g => g.id === b.startGridYId);
                const endX = xGrids.find(g => g.id === b.endGridXId);
                const endY = yGrids.find(g => g.id === b.endGridYId);

                if (!startX || !startY || !endX || !endY) return null;

                const x1 = getX(startX.coord);
                const y1 = getY(startY.coord);
                const x2 = getX(endX.coord);
                const y2 = getY(endY.coord);

                const isSelected = selectedElement?.type === "beam" && selectedElement.id === b.id;
                const isFail = b.calcResult?.status === "FAIL" || b.calcResult?.status === "REDESIGN";

                let strokeColor = cadBackground === "classic" ? "#F59E0B" : "#D97706"; // Amber
                if (isSelected) strokeColor = "#3B82F6"; // Sky Blue
                if (isFail) strokeColor = "#EF4444"; // Red alarm

                const isCurved = !!b.isCurved;
                const bulge = b.curveBulge !== undefined ? b.curveBulge : 0.5;

                // Support both straight, diagonal and curved drawings dynamically
                let pathD = `M ${x1} ${y1} L ${x2} ${y2}`;
                let tx = (x1 + x2) / 2;
                let ty = (y1 + y2) / 2;

                if (isCurved) {
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2;
                  const dx = x2 - x1;
                  const dy = y2 - y1;
                  const len = Math.sqrt(dx * dx + dy * dy) || 1;
                  // normal perpendicular vector
                  const px = -dy / len;
                  const py = dx / len;
                  const cx = mx + px * bulge * scaleMetersToPx;
                  const cy = my + py * bulge * scaleMetersToPx;
                  pathD = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
                  
                  // Text coordinates at t = 0.5 of Bezier curve Q(t)
                  tx = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
                  ty = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
                }

                return (
                  <g key={b.id} style={{ pointerEvents: activeTabTool === "select" ? "auto" : "none" }}>
                    {/* Beam click proxy (wider area) */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="24"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedElement({ type: "beam", id: b.id });
                      }}
                      className="cursor-pointer"
                    />
                    {/* Beam base member */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? "11" : "8"}
                      strokeLinecap="round"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedElement({ type: "beam", id: b.id });
                      }}
                      className="cursor-pointer hover:brightness-125 transition-all"
                    />
                    {/* Internal core detailing representation */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke={cadBackground === "classic" ? "#E2E8F0" : "#FFFFFF"}
                      strokeWidth="1.5"
                      strokeDasharray="4,4"
                      className="pointer-events-none"
                    />
                    {/* Floating beam load labels */}
                    <g transform={`translate(${tx}, ${ty - 8})`}>
                      <text
                        fill={cadBackground === "classic" ? "#10B981" : "#047857"}
                        fontSize="9"
                        fontWeight="semibold"
                        fontFamily="mono"
                        textAnchor="middle"
                        className="pointer-events-none"
                      >
                        {b.name}{isCurved ? " (Curved)" : ""} ({b.width}x{b.depth})
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Columns Layer (Drawn over beams) */}
              {columns.map((col) => {
                const gX = xGrids.find(g => g.id === col.gridXId);
                const gY = yGrids.find(g => g.id === col.gridYId);

                if (!gX || !gY) return null;

                const cx = getX(gX.coord);
                const cy = getY(gY.coord);
                const sizePx = 20; // column base px sizing

                const isSelected = selectedElement?.type === "column" && selectedElement.id === col.id;
                const isFail = col.calcResult?.status === "FAIL";

                let fillCol = "#10B981"; // Emerald
                if (isSelected) fillCol = "#2563EB"; // Blue
                if (isFail) fillCol = "#EF4444"; // failure

                return (
                  <g key={col.id} style={{ pointerEvents: activeTabTool === "select" ? "auto" : "none" }}>
                    {col.shape === ColumnShape.RECTANGULAR ? (
                      <rect
                        x={cx - sizePx / 2}
                        y={cy - sizePx / 2}
                        width={sizePx}
                        height={sizePx}
                        fill={fillCol}
                        stroke={cadBackground === "classic" ? "#FFFFFF" : "#1E293B"}
                        strokeWidth={isSelected ? "2.5" : "1.5"}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedElement({ type: "column", id: col.id });
                        }}
                        className="cursor-pointer hover:brightness-125 hover:stroke-blue-400 transition-all font-sans"
                        id={`column_rect_${col.id}`}
                      />
                    ) : (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={sizePx / 2}
                        fill={fillCol}
                        stroke={cadBackground === "classic" ? "#FFFFFF" : "#1E293B"}
                        strokeWidth={isSelected ? "2.5" : "1.5"}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedElement({ type: "column", id: col.id });
                        }}
                        className="cursor-pointer hover:brightness-125 hover:stroke-blue-400 transition-all font-sans"
                        id={`column_circle_${col.id}`}
                      />
                    )}
                    {/* Add Column Intersection Marker text */}
                    <text
                      x={cx}
                      y={cy - sizePx / 2 - 4}
                      fill={cadBackground === "classic" ? "#F1F5F9" : "#334155"}
                      fontSize="8"
                      fontFamily="monospace"
                      textAnchor="middle"
                      className="pointer-events-none"
                    >
                      {col.name || `${gX.label}${gY.label}`}
                    </text>
                  </g>
                );
              })}

              {/* Draft Spanning connection helper line (User is drawing elements) */}
              {draftStartJunction && activeTabTool !== "select" && (
                <g>
                  {(() => {
                    const startXG = xGrids.find(g => g.id === draftStartJunction.xId);
                    const startYG = yGrids.find(g => g.id === draftStartJunction.yId);
                    if (!startXG || !startYG) return null;
                    const sx = getX(startXG.coord);
                    const sy = getY(startYG.coord);

                    return (
                      <>
                        <circle
                          cx={sx}
                          cy={sy}
                          r="16"
                          fill="none"
                          stroke="#EF4444"
                          strokeWidth="2"
                          strokeDasharray="3,3"
                        />
                        <text
                          x={sx + 15}
                          y={sy - 15}
                          fill="#EF4444"
                          fontSize="9"
                          fontFamily="monospace"
                          fontWeight="bold"
                        >
                          Draft Span Anchor
                        </text>

                        {/* Real-time drafting guide lines connecting to the hovering junction point */}
                        {hoveredJunction && (() => {
                          const endXG = xGrids.find(g => g.id === hoveredJunction.xId);
                          const endYG = yGrids.find(g => g.id === hoveredJunction.yId);
                          if (!endXG || !endYG) return null;

                          const ex = getX(endXG.coord);
                          const ey = getY(endYG.coord);

                          if (activeTabTool === "beam") {
                            return (
                              <g>
                                <line
                                  x1={sx}
                                  y1={sy}
                                  x2={ex}
                                  y2={ey}
                                  stroke="rgba(245, 158, 11, 0.7)"
                                  strokeWidth="5"
                                  strokeDasharray="5,5"
                                  className="pointer-events-none animate-pulse"
                                />
                                <text
                                  x={(sx + ex) / 2}
                                  y={(sy + ey) / 2 - 12}
                                  fill="#F1F5F9"
                                  fontSize="9"
                                  fontFamily="monospace"
                                  fontWeight="bold"
                                  textAnchor="middle"
                                  className="pointer-events-none"
                                >
                                  {(Math.sqrt(Math.pow(endXG.coord - startXG.coord, 2) + Math.pow(endYG.coord - startYG.coord, 2))).toFixed(2)}m
                                </text>
                              </g>
                            );
                          }

                          if (activeTabTool === "slab") {
                            const xMin = Math.min(sx, ex);
                            const xMax = Math.max(sx, ex);
                            const yMin = Math.min(sy, ey);
                            const yMax = Math.max(sy, ey);

                            return (
                              <rect
                                x={xMin}
                                y={yMin}
                                width={Math.max(4, xMax - xMin)}
                                height={Math.max(4, yMax - yMin)}
                                fill="rgba(139, 92, 246, 0.18)"
                                stroke="rgba(139, 92, 246, 0.7)"
                                strokeWidth="2"
                                strokeDasharray="4,4"
                                className="pointer-events-none animate-pulse"
                              />
                            );
                          }
                          return null;
                        })()}
                      </>
                    );
                  })()}
                </g>
              )}

              {/* Active Interactive Clickable Junction Dots */}
              {Math.abs(padLeft) > 0 && gridLines.length > 0 && (
                <g style={{ pointerEvents: activeTabTool === "select" ? "none" : "auto" }}>
                  {xGrids.map((gx) => 
                    yGrids.map((gy) => {
                      const cx = getX(gx.coord);
                      const cy = getY(gy.coord);
                      return (
                        <g 
                          key={`${gx.id}-${gy.id}`}
                          className="cursor-pointer group"
                          onClick={() => handleJunctionClick(gx.id, gy.id)}
                          onMouseEnter={() => setHoveredJunction({ xId: gx.id, yId: gy.id })}
                          onMouseLeave={() => setHoveredJunction(null)}
                        >
                          {/* Rich High-tolerance invisible proxy circle for effortless tapping/snapping on grid junctions */}
                          <circle
                            cx={cx}
                            cy={cy}
                            r="18"
                            fill="transparent"
                          />
                          {/* Crisp precision visual coordinate dot indicator */}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={activeTabTool !== "select" ? "7" : "3"}
                            fill={activeTabTool !== "select" ? "rgba(220, 38, 38, 0.45)" : "rgba(100, 116, 139, 0.35)"}
                            stroke={activeTabTool !== "select" ? "#EF4444" : "none"}
                            strokeWidth="1"
                            className="transition-all duration-150 group-hover:fill-red-600 group-hover:stroke-white group-hover:stroke-[1.5px]"
                          />
                        </g>
                      );
                    })
                  )}
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>
       {/* Real-time Structural Inspector Sidebar */}
      <div className="lg:col-span-1 flex flex-col bg-[#252526] rounded-xl border border-[#2d2d2d] p-4 overflow-auto text-[#d4d4d4] shadow-md text-xs" style={{ minHeight: "650px" }}>
        
        {/* Sidebar Tabs */}
        <div className="flex border-b border-[#3c3c3c] pb-2 mb-4 gap-1">
          <button
            onClick={() => setSidebarTab("grid")}
            className={`flex-1 py-1 px-1.5 text-center font-mono font-extrabold text-[9.5px] rounded transition-all uppercase cursor-pointer ${
              sidebarTab === "grid"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Design and manage structural grid spacings"
          >
            📐 Grid Axes
          </button>
          <button
            onClick={() => setSidebarTab("navigator")}
            className={`flex-1 py-1 px-1.5 text-center font-mono font-extrabold text-[9.5px] rounded transition-all uppercase cursor-pointer ${
              sidebarTab === "navigator"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Navigator for structural elements and mass delete actions"
          >
            🗂️ Navigator
          </button>
          <button
            onClick={() => setSidebarTab("inspector")}
            className={`flex-1 py-1 px-1.5 text-center font-mono font-extrabold text-[9.5px] rounded transition-all uppercase cursor-pointer ${
              sidebarTab === "inspector"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Inspect currently selected element properties"
          >
            🔍 Inspector
          </button>
        </div>

        {/* 1. INTERACTIVES: GRID AXES DESIGNER TAB */}
        {sidebarTab === "grid" && (
          <div className="space-y-4 animate-fadeIn">
            <div className="p-3 bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg space-y-2.5">
              <span className="font-mono text-[10px] text-white font-extrabold uppercase block tracking-wider">📐 ADD CUSTOM CAD GRID LINE</span>
              
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888] mb-0.5">AXIS DIRECTION</label>
                  <select
                    value={newGridAxis}
                    onChange={(e) => {
                      const axis = e.target.value as "X" | "Y";
                      setNewGridAxis(axis);
                      // Suggest smart label
                      if (axis === "X") {
                        const lastChar = xGrids[xGrids.length - 1]?.label || "C";
                        const nextChar = String.fromCharCode(lastChar.charCodeAt(0) + 1);
                        setNewGridLabel(nextChar);
                        const lastCoord = xGrids[xGrids.length - 1]?.coord || 8.0;
                        setNewGridCoord((lastCoord + 4.0).toString());
                      } else {
                        const lastChar = yGrids[yGrids.length - 1]?.label || "3";
                        const nextNum = (parseInt(lastChar) || 3) + 1;
                        setNewGridLabel(nextNum.toString());
                        const lastCoord = yGrids[yGrids.length - 1]?.coord || 9.0;
                        setNewGridCoord((lastCoord + 4.5).toString());
                      }
                    }}
                    className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] text-white rounded text-[11px] focus:outline-none"
                  >
                    <option value="X">X (Vertical Line)</option>
                    <option value="Y">Y (Horizontal Line)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888] mb-0.5">GRID LABEL/AXIS</label>
                  <input
                    type="text"
                    value={newGridLabel}
                    onChange={(e) => setNewGridLabel(e.target.value.toUpperCase())}
                    placeholder={newGridAxis === "X" ? "D" : "4"}
                    className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] text-white rounded font-mono text-[11px] focus:outline-none uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[8px] uppercase font-mono font-bold text-[#888888] mb-0.5">COORDINATE FROM ORIGIN (METERS)</label>
                <input
                  type="number"
                  step="0.1"
                  value={newGridCoord}
                  onChange={(e) => setNewGridCoord(e.target.value)}
                  placeholder="12.0"
                  className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] text-white rounded font-mono text-[11px] focus:outline-none"
                />
              </div>

              <button
                onClick={() => {
                  const label = newGridLabel.trim();
                  const coord = parseFloat(newGridCoord);
                  if (!label) return alert("Please specify a label for the grid line.");
                  if (isNaN(coord)) return alert("Please specify a valid numeric coordinate.");
                  
                  // Check duplicate labels on the same axis
                  const duplicateLabel = gridLines.find(g => g.axis === newGridAxis && g.label === label);
                  if (duplicateLabel) return alert(`Grid line ${label} already exists on Axis ${newGridAxis}.`);

                  const nextGrid: GridLine = {
                    id: `grid_${newGridAxis.toLowerCase()}_${Date.now()}`,
                    axis: newGridAxis,
                    label,
                    coord
                  };

                  onUpdateGridLines([...gridLines, nextGrid]);
                  setNewGridLabel("");
                  setNewGridCoord("");
                }}
                className="w-full py-1 bg-blue-600 hover:bg-blue-500 transition-colors text-white font-mono font-bold text-[10px] rounded cursor-pointer"
              >
                ➕ CREATE GRID LINE
              </button>
            </div>

            {/* List and edit existing coordinates */}
            <div className="space-y-4">
              <div>
                <h4 className="font-mono text-[9.5px] font-bold text-sky-400 mb-1 tracking-wider uppercase">X-AXIS GRID LINES (VERTICALS)</h4>
                <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                  {xGrids.map(g => (
                    <div key={g.id} className="flex gap-2 items-center bg-[#1e1e1e] p-1.5 rounded border border-[#2d2d2d] text-[11px]">
                      <span className="font-mono font-bold text-amber-500 w-6 text-center bg-[#252526] py-0.5 rounded text-[10px]">{g.label}</span>
                      <div className="flex-1 flex items-center gap-1">
                        <input
                          type="number"
                          step="0.1"
                          value={g.coord}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              onUpdateGridLines(gridLines.map(gl => gl.id === g.id ? { ...gl, coord: val } : gl));
                            }
                          }}
                          className="w-full px-1.5 py-0.5 bg-[#121212] border border-[#333333] font-mono text-white text-[11px] rounded"
                        />
                        <span className="text-[9px] text-[#555555]">m</span>
                      </div>
                      <button
                        onClick={() => {
                          if (gridLines.filter(gl => gl.axis === "X").length <= 2) {
                            return alert("Cannot delete. A minimum of 2 lines are required.");
                          }
                          onUpdateGridLines(gridLines.filter(gl => gl.id !== g.id));
                        }}
                        className="text-red-400 hover:text-red-300 p-0.5 cursor-pointer"
                        title="Delete Grid line"
                      >
                        <Trash className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-mono text-[9.5px] font-bold text-violet-400 mb-1 tracking-wider uppercase">Y-AXIS GRID LINES (HORIZONTALS)</h4>
                <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                  {yGrids.map(g => (
                    <div key={g.id} className="flex gap-2 items-center bg-[#1e1e1e] p-1.5 rounded border border-[#2d2d2d] text-[11px]">
                      <span className="font-mono font-bold text-violet-300 w-6 text-center bg-[#252526] py-0.5 rounded text-[10px]">{g.label}</span>
                      <div className="flex-1 flex items-center gap-1">
                        <input
                          type="number"
                          step="0.1"
                          value={g.coord}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              onUpdateGridLines(gridLines.map(gl => gl.id === g.id ? { ...gl, coord: val } : gl));
                            }
                          }}
                          className="w-full px-1.5 py-0.5 bg-[#121212] border border-[#333333] font-mono text-white text-[11px] rounded"
                        />
                        <span className="text-[9px] text-[#555555]">m</span>
                      </div>
                      <button
                        onClick={() => {
                          if (gridLines.filter(gl => gl.axis === "Y").length <= 2) {
                            return alert("Cannot delete. A minimum of 2 lines are required.");
                          }
                          onUpdateGridLines(gridLines.filter(gl => gl.id !== g.id));
                        }}
                        className="text-red-400 hover:text-red-300 p-0.5 cursor-pointer"
                        title="Delete Grid line"
                      >
                        <Trash className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. INTERACTIVES: PROJECT NAVIGATOR TAB */}
        {sidebarTab === "navigator" && (
          <div className="space-y-4 animate-fadeIn">
            <div className="p-2.5 bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg">
              <div className="flex justify-between items-center mb-2">
                <span className="font-mono text-[9px] text-[#aaaaaa] font-bold uppercase">MULTIPLE SELECTION ({Object.keys(checkedIds).filter(k => checkedIds[k]).length} checked)</span>
                {Object.keys(checkedIds).filter(k => checkedIds[k]).length > 0 && (
                  <button
                    onClick={() => {
                      const selectedList = Object.keys(checkedIds)
                        .filter(k => checkedIds[k])
                        .map(key => {
                          const [type, ...rest] = key.split(":");
                          return { type: type as "column" | "beam" | "slab", id: rest.join(":") };
                        });
                      if (selectedList.length > 0) {
                        if (confirm(`Are you sure you want to delete ${selectedList.length} elements? This is irreversible.`)) {
                          onDeleteMultipleElements(selectedList);
                          setCheckedIds({});
                        }
                      }
                    }}
                    className="p-1 px-2 text-[9px] font-mono font-bold bg-red-600 animate-pulse hover:bg-red-500 text-white rounded cursor-pointer transition-colors"
                  >
                    🗑️ Mass Delete Selected
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#888888]">
                Check boxes below to select multiple elements for mass deletion, or click on an element to quick-select and inspect.
              </p>
            </div>

            {/* List Categories */}
            <div className="space-y-4">
              {/* Columns container */}
              <div>
                <div className="flex justify-between items-center border-b border-[#3c3c3c] pb-1 mb-1 bg-[#1e1e1e] px-1.5 py-1 rounded">
                  <span className="font-bold text-[10px] font-mono text-emerald-400">Pillar Columns ({columns.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      columns.forEach(c => { newChecks[`column:${c.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded"
                  >
                    Check All
                  </button>
                </div>
                {columns.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No columns placed.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {columns.map(c => {
                      const labelX = xGrids.find(g => g.id === c.gridXId)?.label || "";
                      const labelY = yGrids.find(g => g.id === c.gridYId)?.label || "";
                      const keyName = `column:${c.id}`;
                      const colName = c.name || `Col-${labelX}${labelY}`;
                      const isSelected = selectedElement?.type === "column" && selectedElement.id === c.id;
                      return (
                        <div key={c.id} className={`flex items-center justify-between text-[11px] p-1 rounded hover:bg-[#2d2d2d] transition-colors ${isSelected ? "bg-blue-900/45 border-l-2 border-blue-500" : ""}`}>
                          <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={!!checkedIds[keyName]}
                              onChange={(e) => setCheckedIds({ ...checkedIds, [keyName]: e.target.checked })}
                              className="accent-emerald-500 cursor-pointer w-3 h-3"
                            />
                            <span 
                              onClick={(e) => {
                                e.preventDefault();
                                setSelectedElement({ type: "column", id: c.id });
                              }}
                              className="font-mono truncate hover:text-emerald-400 flex-1 py-0.5 text-[10.5px]"
                            >
                              {colName} ({c.width}x{c.depth})
                            </span>
                          </label>
                          <button
                            onClick={() => onDeleteColumn(c.id)}
                            className="text-[#888888] hover:text-red-400 p-0.5"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Beams container */}
              <div>
                <div className="flex justify-between items-center border-b border-[#3c3c3c] pb-1 mb-1 bg-[#1e1e1e] px-1.5 py-1 rounded">
                  <span className="font-bold text-[10px] font-mono text-amber-400">Support Beams ({beams.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      beams.forEach(b => { newChecks[`beam:${b.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded"
                  >
                    Check All
                  </button>
                </div>
                {beams.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No beams placed.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {beams.map(b => {
                      const keyName = `beam:${b.id}`;
                      const isSelected = selectedElement?.type === "beam" && selectedElement.id === b.id;
                      return (
                        <div key={b.id} className={`flex items-center justify-between text-[11px] p-1 rounded hover:bg-[#2d2d2d] transition-colors ${isSelected ? "bg-blue-900/45 border-l-2 border-blue-500" : ""}`}>
                          <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={!!checkedIds[keyName]}
                              onChange={(e) => setCheckedIds({ ...checkedIds, [keyName]: e.target.checked })}
                              className="accent-amber-500 cursor-pointer w-3 h-3"
                            />
                            <span 
                              onClick={(e) => {
                                e.preventDefault();
                                setSelectedElement({ type: "beam", id: b.id });
                              }}
                              className="font-mono truncate hover:text-amber-400 flex-1 py-0.5 text-[10.5px]"
                            >
                              {b.name} ({b.width}x{b.depth})
                            </span>
                          </label>
                          <button
                            onClick={() => onDeleteBeam(b.id)}
                            className="text-[#888888] hover:text-red-400 p-0.5"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Slabs container */}
              <div>
                <div className="flex justify-between items-center border-b border-[#3c3c3c] pb-1 mb-1 bg-[#1e1e1e] px-1.5 py-1 rounded">
                  <span className="font-bold text-[10px] font-mono text-violet-400">Slab Panels ({slabs.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      slabs.forEach(s => { newChecks[`slab:${s.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded"
                  >
                    Check All
                  </button>
                </div>
                {slabs.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No slabs placed.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {slabs.map(s => {
                      const labelX1 = xGrids.find(g => g.id === s.gridX1Id)?.label || "";
                      const labelY1 = yGrids.find(g => g.id === s.gridY1Id)?.label || "";
                      const keyName = `slab:${s.id}`;
                      const slabName = s.name || `Slab-${labelX1}${labelY1}`;
                      const isSelected = selectedElement?.type === "slab" && selectedElement.id === s.id;
                      return (
                        <div key={s.id} className={`flex items-center justify-between text-[11px] p-1 rounded hover:bg-[#2d2d2d] transition-colors ${isSelected ? "bg-blue-900/45 border-l-2 border-blue-500" : ""}`}>
                          <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={!!checkedIds[keyName]}
                              onChange={(e) => setCheckedIds({ ...checkedIds, [keyName]: e.target.checked })}
                              className="accent-violet-500 cursor-pointer w-3 h-3"
                            />
                            <span 
                              onClick={(e) => {
                                e.preventDefault();
                                setSelectedElement({ type: "slab", id: s.id });
                              }}
                              className="font-mono truncate hover:text-violet-400 flex-1 py-0.5 text-[10.5px]"
                            >
                              {slabName} ({s.thickness}mm)
                            </span>
                          </label>
                          <button
                            onClick={() => onDeleteSlab(s.id)}
                            className="text-[#888888] hover:text-red-400 p-0.5"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. INTERACTIVES: COMPONENT PROPERTIES INSPECTOR TAB */}
        {sidebarTab === "inspector" && (
          <div className="space-y-4 animate-fadeIn">
            {!selectedElement ? (
              <div className="flex flex-col items-center justify-center text-center text-[#999999] py-16">
                <div className="text-2xl mb-2">⚙️</div>
                <p className="text-xs font-mono font-bold">NO UNIT SELECTED</p>
                <p className="text-[11px] text-[#888888] mt-2 px-2 leading-relaxed font-sans">
                  Click on any structural Column, Beam line, or Slab panel on the CAD board to run physical loading checks.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* ELEMENT - COLUMN */}
                {activeCol && (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center bg-[#1b3424] border border-[#22c55e]/30 px-3 py-1.5 rounded text-[#4ade80]">
                      <span className="text-xs font-mono font-bold leading-none uppercase truncate">
                        {activeCol.name || `Col-${xGrids.find(g => g.id === activeCol.gridXId)?.label || ""}${yGrids.find(g => g.id === activeCol.gridYId)?.label || ""}`}
                      </span>
                      <button 
                        onClick={() => onDeleteColumn(activeCol.id)}
                        className="text-rose-400 hover:text-rose-200 transition-colors p-1 cursor-pointer"
                        title="Remove Pillar"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Element custom name selection input */}
                    <div className="space-y-1.5 text-xs bg-[#1e1e1e] p-2 rounded border border-[#3c3c3c]">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Custom Element Name</label>
                      <input
                        type="text"
                        value={activeCol.name || `Col-${xGrids.find(g => g.id === activeCol.gridXId)?.label || ""}${yGrids.find(g => g.id === activeCol.gridYId)?.label || ""}`}
                        onChange={(e) => onUpdateColumn({ ...activeCol, name: e.target.value })}
                        className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all text-xs"
                        placeholder="e.g. Col-1"
                      />
                      <span className="text-[8px] text-[#666666] leading-none block">Change this to set a custom identifier.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Concrete Width b (mm)</label>
                      <input
                        type="number"
                        value={activeCol.width === 0 ? "" : activeCol.width}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          onUpdateColumn({ ...activeCol, width: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(100, parseInt(e.target.value) || 225);
                          onUpdateColumn({ ...activeCol, width: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="225"
                      />
                      <span className="text-[9px] text-[#777777] leading-none block">Note: 225mm matches local solid/hollow blocks standard in Nigeria.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Concrete Depth h (mm)</label>
                      <input
                        type="number"
                        value={activeCol.depth === 0 ? "" : activeCol.depth}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          onUpdateColumn({ ...activeCol, depth: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(100, parseInt(e.target.value) || 225);
                          onUpdateColumn({ ...activeCol, depth: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="225"
                      />
                      <span className="text-[9px] text-[#777777] leading-none block">For larger loads: use rectangular columns (e.g. 225x300 or 225x450).</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Tributary Floor Area (m²)</label>
                      <input
                        type="number"
                        value={activeCol.tributaryArea === 0 ? "" : activeCol.tributaryArea}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateColumn({ ...activeCol, tributaryArea: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(1, parseFloat(e.target.value) || 12);
                          onUpdateColumn({ ...activeCol, tributaryArea: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="12"
                      />
                      <span className="text-[9px] text-[#777777] leading-none block">Floor area loading transferred directly to column bases.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Column Height (meters)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={activeCol.height === 0 ? "" : activeCol.height}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateColumn({ ...activeCol, height: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(1, parseFloat(e.target.value) || 3);
                          onUpdateColumn({ ...activeCol, height: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="3.0"
                      />
                    </div>

                    {/* Calculation outcomes badge */}
                    {activeCol.calcResult && (
                      <div className={`p-2.5 rounded border text-[10.5px] space-y-1.5 ${
                        activeCol.calcResult.status === "PASS"
                          ? "bg-[#1b3424] border-[#22c55e]/30 text-[#4ade80]"
                          : "bg-[#3c1e22] border-[#ef4444]/30 text-[#f87171]"
                      }`}>
                        <div className="flex justify-between font-bold font-mono">
                          <span>BS 8110 Design Check:</span>
                          <span className={`px-1.5 py-0.5 rounded-sm uppercase text-[9px] font-extrabold ${
                            activeCol.calcResult.status === "PASS" ? "bg-[#22c55e] text-black font-extrabold" : "bg-red-600 text-white"
                          }`}>
                            {activeCol.calcResult.status}
                          </span>
                        </div>
                        <p className="text-[10px] leading-snug text-[#eaeaea] font-medium">{activeCol.calcResult.message}</p>
                        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#3c3c3c]/50 text-[10px] font-mono mt-1.5">
                          <div>Axial Load N: <strong className="text-white">{activeCol.calcResult.ultimateAxialLoad} kN</strong></div>
                          <div>Required Steel: <strong className="text-white">{activeCol.calcResult.requiredSteelArea} mm²</strong></div>
                          <div>Bar Details: <strong className="text-[#facc15]">{activeCol.calcResult.mainBarCount}Y{activeCol.calcResult.mainBarSize}</strong></div>
                          <div>Concrete Vol: <strong className="text-white">{activeCol.calcResult.concreteVolume.toFixed(3)} m³</strong></div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ELEMENT - BEAM */}
                {activeBm && (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center bg-[#463517] border border-[#facc15]/30 px-3 py-1.5 rounded text-[#facc15]">
                      <span className="text-xs font-mono font-bold leading-none uppercase truncate">{activeBm.name} DESIGN</span>
                      <button 
                        onClick={() => onDeleteBeam(activeBm.id)}
                        className="text-rose-400 hover:text-rose-200 transition-colors p-1 cursor-pointer"
                        title="Remove Beam"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Element custom name selection input */}
                    <div className="space-y-1.5 text-xs bg-[#1e1e1e] p-2 rounded border border-[#3c3c3c]">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Custom Element Name</label>
                      <input
                        type="text"
                        value={activeBm.name}
                        onChange={(e) => onUpdateBeam({ ...activeBm, name: e.target.value })}
                        className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all text-xs"
                      />
                      <span className="text-[8px] text-[#666666] leading-none block">Change this to set a custom identifier.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Beam Width bw (mm)</label>
                      <input
                        type="number"
                        value={activeBm.width === 0 ? "" : activeBm.width}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          onUpdateBeam({ ...activeBm, width: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(100, parseInt(e.target.value) || 225);
                          onUpdateBeam({ ...activeBm, width: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="225"
                      />
                      <span className="text-[9px] text-[#777777] col-span-2 block leading-none">225mm standard matching 9 inch sandcrete block thickness.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Beam Depth h (mm)</label>
                      <input
                        type="number"
                        value={activeBm.depth === 0 ? "" : activeBm.depth}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          onUpdateBeam({ ...activeBm, depth: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(100, parseInt(e.target.value) || 225);
                          onUpdateBeam({ ...activeBm, depth: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="450"
                      />
                      <span className="text-[9px] text-[#777777] block leading-none">Usually 450mm deep or 600mm deep for wider spans.</span>
                    </div>

                    {/* Geometrical Curved Beam controls with bulge configuration */}
                    <div className="space-y-2 bg-[#1e1e1e] p-2 rounded border border-[#3c3c3c]">
                      <div className="flex items-center justify-between">
                        <label className="text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Curved Beam Geometry</label>
                        <input
                          type="checkbox"
                          checked={!!activeBm.isCurved}
                          onChange={(e) => onUpdateBeam({ ...activeBm, isCurved: e.target.checked })}
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </div>
                      {activeBm.isCurved && (
                        <div className="space-y-1.5 pt-1.5 border-t border-[#2d2d2d]">
                          <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[8px]">Curvature Bulge Offset (m)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={activeBm.curveBulge !== undefined ? activeBm.curveBulge : 0.5}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdateBeam({ ...activeBm, curveBulge: isNaN(val) ? 0 : val });
                            }}
                            onBlur={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdateBeam({ ...activeBm, curveBulge: isNaN(val) ? 0.5 : val });
                            }}
                            className="w-full px-2 py-1 bg-[#121212] border border-[#333] rounded text-[#f1f1f1] font-mono focus:outline-none text-xs"
                            placeholder="0.5"
                          />
                          <span className="text-[8px] text-[#666666] leading-none block">Maximum arc deflection distance perpendicular to span chord line.</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Wall Blockwork System</label>
                      <select
                        value={activeBm.blockWallType}
                        onChange={(e) => onUpdateBeam({ ...activeBm, blockWallType: e.target.value as BlockType })}
                        className="w-full px-2 py-1 bg-[#1e1e1e] text-[#f1f1f1] border border-[#3c3c3c] rounded text-xs font-semibold focus:border-[#007acc] cursor-pointer focus:outline-none"
                      >
                        <option value={BlockType.HOLLOW_9_INCH}>9" Hollow Sandcrete Block Wall</option>
                        <option value={BlockType.HOLLOW_6_INCH}>6" Hollow Sandcrete Block Wall</option>
                        <option value={BlockType.SOLID_9_INCH}>9" Solid Sandcrete Wall (Foundation)</option>
                        <option value={BlockType.LIGHTWEIGHT}>Lightweight Partition</option>
                        <option value={BlockType.NONE}>No Blockwork (Free span)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Wall Height (meters)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={activeBm.wallHeight === 0 ? "" : activeBm.wallHeight}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateBeam({ ...activeBm, wallHeight: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(0, parseFloat(e.target.value) || 0);
                          onUpdateBeam({ ...activeBm, wallHeight: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                      />
                    </div>

                    {activeBm.calcResult && (
                      <div className={`p-3 rounded border text-xs space-y-2.5 ${
                        activeBm.calcResult.status === "PASS"
                          ? "bg-[#3e2f17] border-[#eab308]/30 text-[#facc15]"
                          : "bg-[#3c1e22] border-[#ef4444]/30 text-[#f87171]"
                      }`}>
                        <div className="flex justify-between font-bold font-mono text-[10.5px]">
                          <span>Beam Design Results:</span>
                          <span className={`px-1.5 py-0.5 rounded-sm uppercase text-[9px] font-extrabold ${
                            activeBm.calcResult.status === "PASS" ? "bg-[#eab308] text-black font-extrabold" : "bg-red-600 text-white"
                          }`}>
                            {activeBm.calcResult.status}
                          </span>
                        </div>
                        <p className="text-[10px] leading-snug text-[#eaeaea] font-medium">{activeBm.calcResult.message}</p>
                        
                        {/* Bending / Shear curves preview representation */}
                        <div className="bg-[#111111] text-[#999999] p-2 rounded border border-[#2d2d2d] font-mono text-[9px] space-y-1">
                          <div className="text-[10px] font-bold text-[#3fc1ff] border-b border-[#222222] pb-1">ULS Loading Diagrams:</div>
                          <div className="flex justify-between">
                            <span>Total UDL Load:</span>
                            <span className="text-white font-bold">{activeBm.calcResult.totalDesignLoad} kN/m</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Max Moment (M):</span>
                            <span className="text-amber-400 font-bold">{activeBm.calcResult.maxBendingMoment} kNm</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Max Shear (V):</span>
                            <span className="text-emerald-400 font-bold">{activeBm.calcResult.maxShearForce} kN</span>
                          </div>
                          
                          {/* Bending Moment Diagram mini representation */}
                          <div className="pt-2">
                            <div className="text-[8px] text-[#555555] mb-0.5">Bending Moment Curve (ULS)</div>
                            <div className="h-6 w-full border border-[#2d2d2d] rounded bg-[#050505] relative overflow-hidden">
                              <svg className="w-full h-full" viewBox="0 0 150 24" preserveAspectRatio="none">
                                <path
                                  d="M 10 5 Q 75 22 140 5"
                                  fill="none"
                                  stroke="#D97706"
                                  strokeWidth="1.5"
                                />
                              </svg>
                              <span className="absolute bottom-0 right-1 text-[7px] text-[#444444]">wL²/8</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ELEMENT - SLAB */}
                {activeSl && (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center bg-[#29223e] border border-[#a78bfa]/30 px-3 py-1.5 rounded text-[#c084fc]">
                      <span className="text-xs font-mono font-bold leading-none uppercase truncate">
                        {activeSl.name || `Slab-${xGrids.find(g => g.id === activeSl.gridX1Id)?.label || ""}${yGrids.find(g => g.id === activeSl.gridY1Id)?.label || ""}`}
                      </span>
                      <button 
                        onClick={() => onDeleteSlab(activeSl.id)}
                        className="text-rose-400 hover:text-rose-200 transition-colors p-1 cursor-pointer"
                        title="Remove Slab"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Element custom name selection input */}
                    <div className="space-y-1.5 text-xs bg-[#1e1e1e] p-2 rounded border border-[#3c3c3c]">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Custom Element Name</label>
                      <input
                        type="text"
                        value={activeSl.name || `Slab-${xGrids.find(g => g.id === activeSl.gridX1Id)?.label || ""}${yGrids.find(g => g.id === activeSl.gridY1Id)?.label || ""}`}
                        onChange={(e) => onUpdateSlab({ ...activeSl, name: e.target.value })}
                        className="w-full px-2 py-1 bg-[#121212] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all text-xs"
                      />
                      <span className="text-[8px] text-[#666666] leading-none block">Change this to set a custom identifier.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Slab Thickness hf (mm)</label>
                      <input
                        type="number"
                        value={activeSl.thickness === 0 ? "" : activeSl.thickness}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          onUpdateSlab({ ...activeSl, thickness: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(80, parseInt(e.target.value) || 150);
                          onUpdateSlab({ ...activeSl, thickness: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                        placeholder="150"
                      />
                      <span className="text-[9px] text-[#777777] block leading-none">150mm is the structural default for Nigerian concrete slab runs.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Finishes & Screeding (kN/m²)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={activeSl.finishesLoad === 0 ? "" : activeSl.finishesLoad}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateSlab({ ...activeSl, finishesLoad: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(0, parseFloat(e.target.value) || 1.5);
                          onUpdateSlab({ ...activeSl, finishesLoad: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                      />
                      <span className="text-[9px] text-[#777777] block leading-none">Includes floor screeding sand, mortar and heavy tiles.</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="block text-[#aaaaaa] font-mono font-bold uppercase text-[9px]">Imposed Live Load (kN/m²)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={activeSl.liveLoad === 0 ? "" : activeSl.liveLoad}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateSlab({ ...activeSl, liveLoad: isNaN(val) ? 0 : val });
                        }}
                        onBlur={(e) => {
                          const val = Math.max(0.5, parseFloat(e.target.value) || 1.5);
                          onUpdateSlab({ ...activeSl, liveLoad: val });
                        }}
                        className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] focus:ring-1 focus:ring-[#007acc] font-mono focus:outline-none transition-all"
                      />
                    </div>

                    {activeSl.calcResult && (
                      <div className={`p-3 rounded border text-xs space-y-2.5 ${
                        activeSl.calcResult.status === "PASS"
                          ? "bg-[#251f38] border-[#a78bfa]/30 text-[#a78bfa]"
                          : "bg-[#3c1e22] border-[#ef4444]/30 text-[#f87171]"
                      }`}>
                        <div className="flex justify-between font-bold font-mono text-[10.5px]">
                          <span>Slab Design Results:</span>
                          <span className={`px-1.5 py-0.5 rounded-sm uppercase text-[9px] font-extrabold ${
                            activeSl.calcResult.status === "PASS" ? "bg-[#a78bfa] text-black font-extrabold" : "bg-red-600 text-white"
                          }`}>
                            {activeSl.calcResult.status}
                          </span>
                        </div>
                        <p className="text-[10px] leading-snug text-[#eaeaea] font-medium">{activeSl.calcResult.message}</p>
                        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#3c3c3c]/50 text-[10px] font-mono mt-1 pt-1.5">
                          <div>ULS Load n: <strong className="text-white">{activeSl.calcResult.designLoad} kN/m²</strong></div>
                          <div>Max Moment: <strong className="text-white">{activeSl.calcResult.maxMoment} kNm</strong></div>
                          <div>Main Bars: <strong className="text-[#facc15]">{activeSl.calcResult.provBottomRebar}</strong></div>
                          <div>Deflect Ratio: <strong className="text-white">{activeSl.calcResult.deflectionRatio}</strong></div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
