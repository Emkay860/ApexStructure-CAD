/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from "react";
import { Project, Column, Beam, Slab, Level } from "../types";
import { 
  AlertTriangle, 
  CheckCircle2, 
  ShieldAlert, 
  Info, 
  Layers, 
  Search, 
  Maximize2,
  Trash2,
  Check,
  AlertOctagon
} from "lucide-react";

interface IntegrityAuditorProps {
  project: Project;
  activeLevelId: string;
  setActiveLevelId: (id: string) => void;
  selectedElement: { type: "column" | "beam" | "slab"; id: string } | null;
  setSelectedElement: (el: { type: "column" | "beam" | "slab"; id: string } | null) => void;
  showAlert: (title: string, message: string) => void;
}

export interface AuditIssue {
  id: string;
  category: "COLUMN" | "BEAM" | "SLAB" | "GRID";
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  description: string;
  elementId?: string;
  elementType?: "column" | "beam" | "slab";
  levelId?: string;
  levelName?: string;
}

export default function IntegrityAuditor({
  project,
  activeLevelId,
  setActiveLevelId,
  selectedElement,
  setSelectedElement,
  showAlert
}: IntegrityAuditorProps) {
  
  const auditIssues = useMemo(() => {
    const issues: AuditIssue[] = [];
    const { columns, beams, slabs, gridLines, levels = [] } = project;

    const sortedLevels = [...levels].sort((a, b) => a.elevation - b.elevation);

    const getCoord = (gridId: string) => gridLines.find(g => g.id === gridId)?.coord ?? 0;
    const getGridLabel = (gridId: string) => gridLines.find(g => g.id === gridId)?.label ?? "?";
    const getLevelName = (lvlId: string) => levels.find(l => l.id === lvlId)?.name ?? "Unknown Level";

    // --- 1. COLUMN CHECK ---
    columns.forEach(col => {
      const colLvlId = col.levelId || "lvl_ground";
      const lvlName = getLevelName(colLvlId);
      const gridLabelX = getGridLabel(col.gridXId);
      const gridLabelY = getGridLabel(col.gridYId);
      const jointStr = `${gridLabelX}-${gridLabelY}`;

      // Check beams connected on same level
      const colBeams = beams.filter(b => 
        (b.levelId || "lvl_ground") === colLvlId && 
        ((b.startGridXId === col.gridXId && b.startGridYId === col.gridYId) || 
         (b.endGridXId === col.gridXId && b.endGridYId === col.gridYId))
      );

      // Check slabs framing in
      const colSlabs = slabs.filter(s => 
        (s.levelId || "lvl_ground") === colLvlId && 
        ((s.gridX1Id === col.gridXId || s.gridX2Id === col.gridXId) && 
         (s.gridY1Id === col.gridYId || s.gridY2Id === col.gridYId))
      );

      // Clean Straggler / Isolated Column
      if (colBeams.length === 0 && colSlabs.length === 0) {
        issues.push({
          id: `audit_isolated_col_${col.id}`,
          category: "COLUMN",
          severity: "WARNING",
          title: `Isolated Column ${jointStr}`,
          description: `Warning: This column has no structural beams or floor slabs framing into its grid junction on the ${lvlName}.`,
          elementId: col.id,
          elementType: "column",
          levelId: colLvlId,
          levelName: lvlName
        });
      }

      // Continuous support downwards check (Vertical continuity)
      const colLvlIdx = sortedLevels.findIndex(l => l.id === colLvlId);
      if (colLvlIdx > 0) {
        const levelBelow = sortedLevels[colLvlIdx - 1];
        
        // Is there a supporting column directly below on this node?
        const hasUnderlyingColumn = columns.some(c => 
          (c.levelId || "lvl_ground") === levelBelow.id && 
          c.gridXId === col.gridXId && 
          c.gridYId === col.gridYId
        );

        if (!hasUnderlyingColumn) {
          // If level below is sub-grade / foundation level, Ground floor Columns must reach foundation
          if (levelBelow.id === "lvl_foundation") {
            issues.push({
              id: `audit_missing_found_${col.id}`,
              category: "COLUMN",
              severity: "CRITICAL",
              title: `Missing Foundation Footing at Node ${jointStr}`,
              description: `Critical Error: Column at ${jointStr} is missing its matching support pillar at Foundation Level. No pad footing can be generated!`,
              elementId: col.id,
              elementType: "column",
              levelId: colLvlId,
              levelName: lvlName
            });
          } else {
            // Check if there's a transferring beam beneath this column on the lower floor level
            const hasBeamUnder = beams.some(b => {
              if ((b.levelId || "lvl_ground") !== levelBelow.id) return false;
              // Check if node is on the beam path (approximate or endpoint matches)
              const bxCoordS = getCoord(b.startGridXId);
              const bxCoordE = getCoord(b.endGridXId);
              const byCoordS = getCoord(b.startGridYId);
              const byCoordE = getCoord(b.endGridYId);
              const cx = getCoord(col.gridXId);
              const cy = getCoord(col.gridYId);

              const minX = Math.min(bxCoordS, bxCoordE);
              const maxX = Math.max(bxCoordS, bxCoordE);
              const minY = Math.min(byCoordS, byCoordE);
              const maxY = Math.max(byCoordS, byCoordE);

              // check alignment
              if (bxCoordS === bxCoordE && cx === bxCoordS) {
                return cy >= minY - 0.05 && cy <= maxY + 0.05;
              }
              if (byCoordS === byCoordE && cy === byCoordS) {
                return cx >= minX - 0.05 && cx <= maxX + 0.05;
              }
              return false;
            });

            if (!hasBeamUnder) {
              issues.push({
                id: `audit_floating_col_${col.id}`,
                category: "COLUMN",
                severity: "CRITICAL",
                title: `Floating Column at Node ${jointStr}`,
                description: `Critical Error: Column sits on the ${lvlName} without any continuous column below on ${levelBelow.name} or transferring support beam.`,
                elementId: col.id,
                elementType: "column",
                levelId: colLvlId,
                levelName: lvlName
              });
            } else {
              issues.push({
                id: `audit_transfer_col_${col.id}`,
                category: "COLUMN",
                severity: "INFO",
                title: `Beam-Transferred Column at Node ${jointStr}`,
                description: `Info: Column is supported by a continuous transfer beam on ${levelBelow.name}. Ensure the beam is designed to withstand local shear puncture.`,
                elementId: col.id,
                elementType: "column",
                levelId: colLvlId,
                levelName: lvlName
              });
            }
          }
        }
      }
    });

    // --- 2. BEAM CHECK ---
    beams.forEach(beam => {
      const beamLvlId = beam.levelId || "lvl_ground";
      const lvlName = getLevelName(beamLvlId);
      
      const startNodeStr = `${getGridLabel(beam.startGridXId)}-${getGridLabel(beam.startGridYId)}`;
      const endNodeStr = `${getGridLabel(beam.endGridXId)}-${getGridLabel(beam.endGridYId)}`;

      // Evaluate start-node support
      const startHasColumn = columns.some(c => 
        (c.levelId || "lvl_ground") === beamLvlId && 
        c.gridXId === beam.startGridXId && 
        c.gridYId === beam.startGridYId
      );
      const startHasOtherBeam = beams.some(b => 
        b.id !== beam.id && 
        (b.levelId || "lvl_ground") === beamLvlId && 
        ((b.startGridXId === beam.startGridXId && b.startGridYId === beam.startGridYId) || 
         (b.endGridXId === beam.startGridXId && b.endGridYId === beam.startGridYId))
      );
      const startSupported = startHasColumn || startHasOtherBeam;

      // Evaluate end-node support
      const endHasColumn = columns.some(c => 
        (c.levelId || "lvl_ground") === beamLvlId && 
        c.gridXId === beam.endGridXId && 
        c.gridYId === beam.endGridYId
      );
      const endHasOtherBeam = beams.some(b => 
        b.id !== beam.id && 
        (b.levelId || "lvl_ground") === beamLvlId && 
        ((b.startGridXId === beam.endGridXId && b.startGridYId === beam.endGridYId) || 
         (b.endGridXId === beam.endGridXId && b.endGridYId === beam.endGridYId))
      );
      const endSupported = endHasColumn || endHasOtherBeam;

      // Issue logic
      if (!startSupported && !endSupported) {
        issues.push({
          id: `audit_floating_beam_${beam.id}`,
          category: "BEAM",
          severity: "CRITICAL",
          title: `Floating Beam [${beam.name}]`,
          description: `Critical Error: This beam spans between ${startNodeStr} and ${endNodeStr} but BOTH ends are entirely unsupported by any pillars or intersecting frames.`,
          elementId: beam.id,
          elementType: "beam",
          levelId: beamLvlId,
          levelName: lvlName
        });
      } else if (!startSupported || !endSupported) {
        const unsupportedNode = !startSupported ? startNodeStr : endNodeStr;
        issues.push({
          id: `audit_cantilever_beam_${beam.id}`,
          category: "BEAM",
          severity: "INFO",
          title: `Cantilever Overhang [${beam.name}]`,
          description: `Info: One end of this beam is unsupported at Node ${unsupportedNode}. This creates a structural cantilever overhang (ok if intentionally designed).`,
          elementId: beam.id,
          elementType: "beam",
          levelId: beamLvlId,
          levelName: lvlName
        });
      }

      // Check Duplicates
      const duplicateBeams = beams.filter(b => 
        b.id !== beam.id && 
        (b.levelId || "lvl_ground") === beamLvlId && 
        ((b.startGridXId === beam.startGridXId && b.startGridYId === beam.startGridYId && b.endGridXId === beam.endGridXId && b.endGridYId === beam.endGridYId) || 
         (b.startGridXId === beam.endGridXId && b.startGridYId === beam.endGridYId && b.endGridXId === beam.startGridXId && b.endGridYId === beam.startGridYId))
      );
      if (duplicateBeams.length > 0 && beam.id < duplicateBeams[0].id) {
        issues.push({
          id: `audit_duplicate_beam_${beam.id}`,
          category: "BEAM",
          severity: "WARNING",
          title: `Overlapping Double Beams`,
          description: `Warning: Multiple overlapping concrete beams share the same nodes between ${startNodeStr} and ${endNodeStr} on the ${lvlName}.`,
          elementId: beam.id,
          elementType: "beam",
          levelId: beamLvlId,
          levelName: lvlName
        });
      }
    });

    // --- 3. SLAB CHECK ---
    slabs.forEach(slab => {
      const slabLvlId = slab.levelId || "lvl_ground";
      const lvlName = getLevelName(slabLvlId);
      
      const x1 = getCoord(slab.gridX1Id);
      const x2 = getCoord(slab.gridX2Id);
      const y1 = getCoord(slab.gridY1Id);
      const y2 = getCoord(slab.gridY2Id);

      const labelX1 = getGridLabel(slab.gridX1Id);
      const labelX2 = getGridLabel(slab.gridX2Id);
      const labelY1 = getGridLabel(slab.gridY1Id);
      const labelY2 = getGridLabel(slab.gridY2Id);

      // North Edge: Y = y1, spanning [x1, x2]
      const hasNorthBeam = beams.some(b => {
        if ((b.levelId || "lvl_ground") !== slabLvlId) return false;
        if (b.startGridYId !== slab.gridY1Id || b.endGridYId !== slab.gridY1Id) return false;
        const bxMin = Math.min(getCoord(b.startGridXId), getCoord(b.endGridXId));
        const bxMax = Math.max(getCoord(b.startGridXId), getCoord(b.endGridXId));
        return bxMin <= Math.min(x1, x2) + 0.05 && bxMax >= Math.max(x1, x2) - 0.05;
      });

      // South Edge: Y = y2, spanning [x1, x2]
      const hasSouthBeam = beams.some(b => {
        if ((b.levelId || "lvl_ground") !== slabLvlId) return false;
        if (b.startGridYId !== slab.gridY2Id || b.endGridYId !== slab.gridY2Id) return false;
        const bxMin = Math.min(getCoord(b.startGridXId), getCoord(b.endGridXId));
        const bxMax = Math.max(getCoord(b.startGridXId), getCoord(b.endGridXId));
        return bxMin <= Math.min(x1, x2) + 0.05 && bxMax >= Math.max(x1, x2) - 0.05;
      });

      // West Edge: X = x1, spanning [y1, y2]
      const hasWestBeam = beams.some(b => {
        if ((b.levelId || "lvl_ground") !== slabLvlId) return false;
        if (b.startGridXId !== slab.gridX1Id || b.endGridXId !== slab.gridX1Id) return false;
        const byMin = Math.min(getCoord(b.startGridYId), getCoord(b.endGridYId));
        const byMax = Math.max(getCoord(b.startGridYId), getCoord(b.endGridYId));
        return byMin <= Math.min(y1, y2) + 0.05 && byMax >= Math.max(y1, y2) - 0.05;
      });

      // East Edge: X = x2, spanning [y1, y2]
      const hasEastBeam = beams.some(b => {
        if ((b.levelId || "lvl_ground") !== slabLvlId) return false;
        if (b.startGridXId !== slab.gridX2Id || b.endGridXId !== slab.gridX2Id) return false;
        const byMin = Math.min(getCoord(b.startGridYId), getCoord(b.endGridYId));
        const byMax = Math.max(getCoord(b.startGridYId), getCoord(b.endGridYId));
        return byMin <= Math.min(y1, y2) + 0.05 && byMax >= Math.max(y1, y2) - 0.05;
      });

      const missingEdges = [];
      if (!hasNorthBeam) missingEdges.push(`North (Axis ${labelY1})`);
      if (!hasSouthBeam) missingEdges.push(`South (Axis ${labelY2})`);
      if (!hasWestBeam) missingEdges.push(`West (Axis ${labelX1})`);
      if (!hasEastBeam) missingEdges.push(`East (Axis ${labelX2})`);

      if (missingEdges.length > 0) {
        issues.push({
          id: `audit_slab_bounds_${slab.id}`,
          category: "SLAB",
          severity: "WARNING",
          title: `Inadequate Slab Support Panel`,
          description: `Warning: This subfloor slab panel bounded by Grid X:${labelX1}-${labelX2} Y:${labelY1}-${labelY2} lacks peripheral concrete beams on: ${missingEdges.join(", ")}.`,
          elementId: slab.id,
          elementType: "slab",
          levelId: slabLvlId,
          levelName: lvlName
        });
      }
    });

    // --- 4. REDUNDANT GRID CHECK ---
    gridLines.forEach(grid => {
      // Is this grid used in columns?
      const inColumns = columns.some(c => c.gridXId === grid.id || c.gridYId === grid.id);
      // Is this grid used in beams?
      const inBeams = beams.some(b => b.startGridXId === grid.id || b.startGridYId === grid.id || b.endGridXId === grid.id || b.endGridYId === grid.id);
      // Is this grid used in slabs?
      const inSlabs = slabs.some(s => s.gridX1Id === grid.id || s.gridX2Id === grid.id || s.gridY1Id === grid.id || s.gridY2Id === grid.id);

      if (!inColumns && !inBeams && !inSlabs) {
        issues.push({
          id: `audit_stray_grid_${grid.id}`,
          category: "GRID",
          severity: "INFO",
          title: `Redundant Grid Axis ${grid.axis}-${grid.label}`,
          description: `Info: Grid line Axis ${grid.label} (coord ${grid.coord}m) is empty. No structural reinforced concrete columns, beams, or slabs reference it on any floors.`
        });
      }
    });

    return issues;
  }, [project]);

  // Count statistics
  const metrics = useMemo(() => {
    let criticals = 0;
    let warnings = 0;
    let infos = 0;

    auditIssues.forEach(x => {
      if (x.severity === "CRITICAL") criticals++;
      else if (x.severity === "WARNING") warnings++;
      else infos++;
    });

    return { criticals, warnings, infos, total: auditIssues.length };
  }, [auditIssues]);

  const handleIssueSelect = (issue: AuditIssue) => {
    if (issue.elementId && issue.elementType) {
      if (issue.levelId) {
        setActiveLevelId(issue.levelId);
      }
      setSelectedElement({ type: issue.elementType, id: issue.elementId });
      showAlert(
        `Focusing ${issue.elementType.toUpperCase()}`,
        `Now focusing viewport on the selected culprit element on the '${issue.levelName || 'drawing level'}'. Inspect properties using the Inspector tab.`
      );
    } else {
      showAlert(
        `Static Audit Note`,
        `${issue.title}: ${issue.description}`
      );
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      
      {/* Overview Card */}
      <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-lg flex flex-col space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] text-zinc-400 font-extrabold uppercase block tracking-wider">🛡️ CONNECTIVITY & AUDIT STATUS</span>
          <span className="text-[9px] font-mono font-bold uppercase px-1 rounded bg-blue-950/40 text-blue-400 border border-blue-500/10">SICA Engine v1.0</span>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="p-2 py-2.5 rounded bg-red-950/20 border border-red-500/20 flex flex-col items-center">
            <span className="text-sm font-black font-mono text-red-400 leading-none">{metrics.criticals}</span>
            <span className="text-[7.5px] uppercase font-mono text-red-500 font-black mt-1">Hazard Errors</span>
          </div>
          <div className="p-2 py-2.5 rounded bg-yellow-950/20 border border-yellow-500/20 flex flex-col items-center">
            <span className="text-sm font-black font-mono text-yellow-400 leading-none">{metrics.warnings}</span>
            <span className="text-[7.5px] uppercase font-mono text-yellow-500 font-black mt-1">Design Warnings</span>
          </div>
          <div className="p-2 py-2.5 rounded bg-blue-950/20 border border-blue-500/20 flex flex-col items-center">
            <span className="text-sm font-black font-mono text-blue-400 leading-none">{metrics.infos}</span>
            <span className="text-[7.5px] uppercase font-mono text-blue-500/50 font-black mt-1">Aided Infos</span>
          </div>
        </div>

        <div className="pt-1.5 flex items-center justify-between text-[9px] font-mono text-zinc-500">
          <span>Real-time BS 8110 analysis</span>
          {metrics.criticals === 0 && metrics.warnings === 0 ? (
            <span className="text-emerald-400 font-extrabold flex items-center gap-1">
              <Check className="w-3 h-3" /> FRAME INTEGRITY CLEARED !
            </span>
          ) : (
            <span className="text-yellow-400 font-bold flex items-center gap-1 animate-pulse">
              <AlertTriangle className="w-2.5 h-2.5" /> ACTION REQ. ({metrics.criticals + metrics.warnings})
            </span>
          )}
        </div>
      </div>

      {/* Warnings List */}
      <div className="space-y-2">
        <span className="font-mono text-[9px] text-[#888888] font-bold uppercase tracking-wider block">⚠️ DIAGNOSTIC ERROR & WARNING LOGS</span>
        
        {auditIssues.length === 0 ? (
          <div className="p-6 text-center border border-emerald-900/30 rounded-lg bg-emerald-950/5 flex flex-col items-center justify-center space-y-2">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 select-none">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wide">Pristine Framework Connected!</h4>
              <p className="text-[9.5px] text-emerald-500/80 mt-0.5 leading-snug">
                Every single support pillar, transfer beam, and concrete floor slab contains watertight continuity. No floating or unconnected straggler elements are found.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1 divide-y divide-zinc-800/30">
            {auditIssues.map((issue) => {
              let icon = <Info className="w-3.5 h-3.5 text-blue-400" />;
              let cardBg = "bg-zinc-900/40 border-zinc-800/80";
              let textHeaderClass = "text-[#aaaaaa]";
              let severityLabel = "INFO";
              let badgeColor = "bg-blue-550/20 text-blue-400 border-blue-500/20";

              if (issue.severity === "CRITICAL") {
                icon = <AlertOctagon className="w-3.5 h-3.5 text-red-500" />;
                cardBg = "bg-red-950/10 border-red-900/30 hover:border-red-500/50";
                textHeaderClass = "text-red-300";
                severityLabel = "CRITICAL HAZARD";
                badgeColor = "bg-red-950/30 text-red-400 border-red-500/30";
              } else if (issue.severity === "WARNING") {
                icon = <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" />;
                cardBg = "bg-yellow-950/10 border-yellow-900/20 hover:border-yellow-500/40";
                textHeaderClass = "text-yellow-300";
                severityLabel = "DESIGN WARNING";
                badgeColor = "bg-yellow-950/30 text-yellow-400 border-yellow-500/30";
              }

              const isSelected = selectedElement && selectedElement.id === issue.elementId;

              return (
                <div
                  key={issue.id}
                  onClick={() => handleIssueSelect(issue)}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${cardBg} ${
                    isSelected ? "ring-1 ring-blue-500 border-blue-500/80 bg-blue-550/5" : ""
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0 select-none">{icon}</div>
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 className={`text-[10px] font-black uppercase font-mono tracking-wide ${textHeaderClass}`}>
                          {issue.title}
                        </h4>
                        <span className={`text-[7.5px] font-mono leading-none font-bold uppercase rounded px-1.5 py-0.5 border ${badgeColor}`}>
                          {severityLabel}
                        </span>
                      </div>
                      
                      <p className="text-[9.5px] text-[#cccccc] leading-relaxed font-sans">
                        {issue.description}
                      </p>

                      {issue.levelName && (
                        <div className="flex items-center gap-1 text-[8px] font-mono text-[#888888] font-bold">
                          <Layers className="w-2.5 h-2.5" />
                          <span>Level: {issue.levelName.toUpperCase()}</span>
                          {issue.elementId && (
                            <>
                              <span className="mx-1">•</span>
                              <span className="text-blue-400 uppercase hover:underline">Click to View on CAD</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
