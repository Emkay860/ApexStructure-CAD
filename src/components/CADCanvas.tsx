/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { GridLine, Column, Beam, Slab, ColumnShape, BlockType, Project, Level } from "../types";
import { getBlockWallUnitWeight, getSlabBoundarySpans, designFooting } from "../utils/engineering";
import IntegrityAuditor from "./IntegrityAuditor";
import { 
  Plus, 
  Trash, 
  Edit, 
  RefreshCw, 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  Move, 
  Copy, 
  Upload, 
  Layers, 
  ChevronUp, 
  ChevronDown, 
  HelpCircle,
  FileCode,
  Sparkles,
  Loader2
} from "lucide-react";

const splitBeamsBySupports = (beams: Beam[], columns: Column[], grids: GridLine[]): Beam[] => {
  const getCoord = (gridId: string) => grids.find(g => g.id === gridId)?.coord ?? 0;
  const resultBeams: Beam[] = [];

  // Gather all unique support coordinates (columns and other beam ends) on this level
  const candidateMap = new Map<string, { x: number; y: number; gridXId: string; gridYId: string }>();

  columns.forEach(c => {
    const cx = getCoord(c.gridXId);
    const cy = getCoord(c.gridYId);
    const key = `${c.gridXId}_${c.gridYId}`;
    candidateMap.set(key, { x: cx, y: cy, gridXId: c.gridXId, gridYId: c.gridYId });
  });

  beams.forEach(b => {
    const sX = getCoord(b.startGridXId);
    const sY = getCoord(b.startGridYId);
    const eX = getCoord(b.endGridXId);
    const eY = getCoord(b.endGridYId);
    candidateMap.set(`${b.startGridXId}_${b.startGridYId}`, { x: sX, y: sY, gridXId: b.startGridXId, gridYId: b.startGridYId });
    candidateMap.set(`${b.endGridXId}_${b.endGridYId}`, { x: eX, y: eY, gridXId: b.endGridXId, gridYId: b.endGridYId });
  });

  const candidates = Array.from(candidateMap.values());

  beams.forEach((beam) => {
    const xA = getCoord(beam.startGridXId);
    const yA = getCoord(beam.startGridYId);
    const xB = getCoord(beam.endGridXId);
    const yB = getCoord(beam.endGridYId);

    const dx = xB - xA;
    const dy = yB - yA;
    const L = Math.sqrt(dx * dx + dy * dy);

    if (L < 0.1) {
      resultBeams.push(beam);
      return;
    }

    // Find all candidates that lie on this segment
    const splitPoints: { x: number; y: number; gridXId: string; gridYId: string; t: number }[] = [];

    candidates.forEach(p => {
      // Avoid splitting at the beam's own endpoints
      if ((p.gridXId === beam.startGridXId && p.gridYId === beam.startGridYId) ||
          (p.gridXId === beam.endGridXId && p.gridYId === beam.endGridYId)) {
        return;
      }

      // 1. Distance from point P to infinite line AB
      const cross = dy * p.x - dx * p.y + xB * yA - yB * xA;
      const dist = Math.abs(cross) / L;

      // 15cm tolerance to catch columns placed slightly off or with different snaps
      if (dist < 0.15) {
        // 2. Projection ratio along the segment AB
        const dot = (p.x - xA) * dx + (p.y - yA) * dy;
        const t = dot / (L * L);

        // Must be strictly between the endpoints A and B
        if (t > 0.01 && t < 0.99) {
          splitPoints.push({ ...p, t });
        }
      }
    });

    if (splitPoints.length > 0) {
      // Sort split points by projection ratio t from start (0) to end (1)
      splitPoints.sort((a, b) => a.t - b.t);

      let prevXId = beam.startGridXId;
      let prevYId = beam.startGridYId;

      splitPoints.forEach((pt, segmentIdx) => {
        const segDx = getCoord(pt.gridXId) - getCoord(prevXId);
        const segDy = getCoord(pt.gridYId) - getCoord(prevYId);
        const segLength = Math.sqrt(segDx * segDx + segDy * segDy);

        resultBeams.push({
          ...beam,
          id: `${beam.id}_split_${segmentIdx}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
          name: `${beam.name}.${segmentIdx + 1}`,
          startGridXId: prevXId,
          startGridYId: prevYId,
          endGridXId: pt.gridXId,
          endGridYId: pt.gridYId,
          spanLength: segLength > 0.1 ? segLength : 0.5
        });

        prevXId = pt.gridXId;
        prevYId = pt.gridYId;
      });

      // Add final segment
      const finalDx = getCoord(beam.endGridXId) - getCoord(prevXId);
      const finalDy = getCoord(beam.endGridYId) - getCoord(prevYId);
      const finalLength = Math.sqrt(finalDx * finalDx + finalDy * finalDy);

      resultBeams.push({
        ...beam,
        id: `${beam.id}_split_final_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        name: `${beam.name}.${splitPoints.length + 1}`,
        startGridXId: prevXId,
        startGridYId: prevYId,
        endGridXId: beam.endGridXId,
        endGridYId: beam.endGridYId,
        spanLength: finalLength > 0.1 ? finalLength : 0.5
      });
    } else {
      resultBeams.push(beam);
    }
  });

  return resultBeams;
};

const deduplicateBeams = (beams: Beam[], grids: GridLine[]): Beam[] => {
  const getCoord = (gridId: string) => grids.find(g => g.id === gridId)?.coord ?? 0;
  
  // Sort beams by length descending so we keep the longest spans and remove smaller contained segments
  const sortedBeams = [...beams].map(b => {
    const sX = getCoord(b.startGridXId);
    const sY = getCoord(b.startGridYId);
    const eX = getCoord(b.endGridXId);
    const eY = getCoord(b.endGridYId);
    const length = Math.sqrt(Math.pow(eX - sX, 2) + Math.pow(eY - sY, 2));
    return { beam: b, sX, sY, eX, eY, length };
  }).sort((a, b) => b.length - a.length);

  const cleanBeams: typeof sortedBeams = [];

  sortedBeams.forEach(item => {
    const b1 = item.beam;
    const isH1 = b1.startGridYId === b1.endGridYId;
    const isV1 = b1.startGridXId === b1.endGridXId;
    
    const minX1 = Math.min(item.sX, item.eX);
    const maxX1 = Math.max(item.sX, item.eX);
    const minY1 = Math.min(item.sY, item.eY);
    const maxY1 = Math.max(item.sY, item.eY);

    // Check if this beam is an exact duplicate or fully contained inside an already added longer beam
    const isRedundant = cleanBeams.some(existing => {
      const b2 = existing.beam;
      const isH2 = b2.startGridYId === b2.endGridYId;
      const isV2 = b2.startGridXId === b2.endGridXId;

      const minX2 = Math.min(existing.sX, existing.eX);
      const maxX2 = Math.max(existing.sX, existing.eX);
      const minY2 = Math.min(existing.sY, existing.eY);
      const maxY2 = Math.max(existing.sY, existing.eY);

      // Exact duplicate grid endpoints
      const isExact = 
        (b1.startGridXId === b2.startGridXId && b1.startGridYId === b2.startGridYId && b1.endGridXId === b2.endGridXId && b1.endGridYId === b2.endGridYId) ||
        (b1.startGridXId === b2.endGridXId && b1.startGridYId === b2.endGridYId && b1.endGridXId === b2.startGridXId && b1.endGridYId === b2.startGridYId);

      if (isExact) return true;

      // Fully contained inside a longer horizontal beam
      if (isH1 && isH2 && b1.startGridYId === b2.startGridYId) {
        if (minX1 >= minX2 - 0.05 && maxX1 <= maxX2 + 0.05) {
          return true;
        }
      }

      // Fully contained inside a longer vertical beam
      if (isV1 && isV2 && b1.startGridXId === b2.startGridXId) {
        if (minY1 >= minY2 - 0.05 && maxY1 <= maxY2 + 0.05) {
          return true;
        }
      }

      return false;
    });

    if (!isRedundant) {
      cleanBeams.push(item);
    }
  });

  return cleanBeams.map(item => item.beam);
};

const findDxfOverlaps = (beams: Beam[], columns: Column[], grids: GridLine[]) => {
  const overlaps: { id: string; type: 'BEAM' | 'COLUMN'; title: string; desc: string; ids: string[] }[] = [];

  const getCoord = (gridId: string) => grids.find(g => g.id === gridId)?.coord ?? 0;
  const getLabelX = (gridId: string) => grids.find(g => g.id === gridId)?.label ?? "";
  const getLabelY = (gridId: string) => grids.find(g => g.id === gridId)?.label ?? "";

  // Column duplicates
  const colMap = new Map<string, Column[]>();
  columns.forEach(col => {
    const key = `${col.gridXId}_${col.gridYId}`;
    if (!colMap.has(key)) colMap.set(key, []);
    colMap.get(key)!.push(col);
  });

  colMap.forEach((cols, key) => {
    if (cols.length > 1) {
      const labelX = getLabelX(cols[0].gridXId);
      const labelY = getLabelY(cols[0].gridYId);
      overlaps.push({
        id: `col_overlap_${key}`,
        type: 'COLUMN',
        title: `Overlapping Column at ${labelX}-${labelY}`,
        desc: `Found ${cols.length} duplicate column points mapped to the exact same grid intersection (${labelX}, ${labelY}).`,
        ids: cols.map(c => c.id)
      });
    }
  });

  // Beam overlaps (Collinear or exact duplicates)
  for (let i = 0; i < beams.length; i++) {
    const b1 = beams[i];
    const sX1 = getCoord(b1.startGridXId);
    const sY1 = getCoord(b1.startGridYId);
    const eX1 = getCoord(b1.endGridXId);
    const eY1 = getCoord(b1.endGridYId);

    const isH1 = b1.startGridYId === b1.endGridYId;
    const isV1 = b1.startGridXId === b1.endGridXId;

    const minX1 = Math.min(sX1, eX1);
    const maxX1 = Math.max(sX1, eX1);
    const minY1 = Math.min(sY1, eY1);
    const maxY1 = Math.max(sY1, eY1);

    for (let j = i + 1; j < beams.length; j++) {
      const b2 = beams[j];
      const sX2 = getCoord(b2.startGridXId);
      const sY2 = getCoord(b2.startGridYId);
      const eX2 = getCoord(b2.endGridXId);
      const eY2 = getCoord(b2.endGridYId);

      const isH2 = b2.startGridYId === b2.endGridYId;
      const isV2 = b2.startGridXId === b2.endGridXId;

      const minX2 = Math.min(sX2, eX2);
      const maxX2 = Math.max(sX2, eX2);
      const minY2 = Math.min(sY2, eY2);
      const maxY2 = Math.max(sY2, eY2);

      let overlapsDetected = false;
      let reason = "";

      // Exact duplication check (same grid nodes)
      const isExactDuplicate = 
        (b1.startGridXId === b2.startGridXId && b1.startGridYId === b2.startGridYId && b1.endGridXId === b2.endGridXId && b1.endGridYId === b2.endGridYId) ||
        (b1.startGridXId === b2.endGridXId && b1.startGridYId === b2.endGridYId && b1.endGridXId === b2.startGridXId && b1.endGridYId === b2.startGridYId);

      if (isExactDuplicate) {
        overlapsDetected = true;
        reason = "Exact duplicate path on grid intersections";
      } else if (isH1 && isH2 && b1.startGridYId === b2.startGridYId) {
        // Horizontal collinear overlap
        const startOverlap = Math.max(minX1, minX2);
        const endOverlap = Math.min(maxX1, maxX2);
        if (startOverlap < endOverlap - 0.1) {
          overlapsDetected = true;
          reason = `Horizontal collinear overlap along gridline ${getLabelY(b1.startGridYId)}`;
        }
      } else if (isV1 && isV2 && b1.startGridXId === b2.startGridXId) {
        // Vertical collinear overlap
        const startOverlap = Math.max(minY1, minY2);
        const endOverlap = Math.min(maxY1, maxY2);
        if (startOverlap < endOverlap - 0.1) {
          overlapsDetected = true;
          reason = `Vertical collinear overlap along gridline ${getLabelX(b1.startGridXId)}`;
        }
      }

      if (overlapsDetected) {
        overlaps.push({
          id: `beam_overlap_${b1.id}_${b2.id}`,
          type: 'BEAM',
          title: `Overlapping Beam Span: ${b1.name} & ${b2.name}`,
          desc: `Reason: ${reason}. These two structural beams cross paths, which creates redundant overlapping loads.`,
          ids: [b1.id, b2.id]
        });
      }
    }
  }

  return overlaps;
};

interface CADCanvasProps {
  project: Project;
  onUpdateProject: (proj: Project) => void;
  activeLevelId: string;
  setActiveLevelId: (id: string) => void;
  levels: Level[];
  onCopyLevelElements: (fromLvl: string, toLvl: string) => void;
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
  onAddLevel: (name: string, height: number) => void;
  onDeleteLevel: (levelId: string) => void;
  onUpdateLevel: (lvl: Level) => void;
  showAlert: (title: string, message: string) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void) => void;
}

export default function CADCanvas({
  project,
  onUpdateProject,
  activeLevelId,
  setActiveLevelId,
  levels,
  onCopyLevelElements,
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
  onUpdateGridLines,
  onAddLevel,
  onDeleteLevel,
  onUpdateLevel,
  showAlert,
  showConfirm
}: CADCanvasProps) {
  // UI states
  const [activeTabTool, setActiveTabTool] = useState<"select" | "column" | "beam" | "slab">("select");
  const [cadBackground, setCadBackground] = useState<"classic" | "light">(() => {
    try {
      const saved = localStorage.getItem("apexstructure_cad_background");
      return saved === "light" ? "light" : "classic";
    } catch {
      return "classic";
    }
  });
  const [sidebarTab, setSidebarTab] = useState<"inspector" | "navigator" | "grid" | "levels" | "integrity">("grid");
  const [checkedIds, setCheckedIds] = useState<{ [key: string]: boolean }>({});
  const [canvasMaximized, setCanvasMaximized] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);

  const [newLvlName, setNewLvlName] = useState("");
  const [newLvlHeight, setNewLvlHeight] = useState("3.0");

  const [newGridAxis, setNewGridAxis] = useState<"X" | "Y">("X");
  const [newGridLabel, setNewGridLabel] = useState("");
  const [newGridCoord, setNewGridCoord] = useState("");
  
  // Creation helpers state
  const [draftStartJunction, setDraftStartJunction] = useState<{ xId: string; yId: string } | null>(null);
  const [hoveredJunction, setHoveredJunction] = useState<{ xId: string; yId: string } | null>(null);

  // Zoom & Pan states
  const [zoom, setZoom] = useState<number>(0.95);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // AutoCAD Import state
  const [dxfImportActive, setDxfImportActive] = useState<boolean>(false);
  const [dxfOutputFeed, setDxfOutputFeed] = useState<string>("");
  const [dxfImportScale, setDxfImportScale] = useState<number>(0.001); // Millimeter default (1mm = 0.001m)
  const [navigatorShowCurrentFloorOnly, setNavigatorShowCurrentFloorOnly] = useState<boolean>(true);

  // Interactive DXF Layer Verification states
  const [rawDxfColumns, setRawDxfColumns] = useState<{ x: number; y: number; layer: string }[]>([]);
  const [rawDxfLines, setRawDxfLines] = useState<{ x1: number; y1: number; x2: number; y2: number; layer: string }[]>([]);
  const [detectedLayers, setDetectedLayers] = useState<string[]>([]);
  const [selectedColumnLayers, setSelectedColumnLayers] = useState<string[]>([]);
  const [selectedBeamLayers, setSelectedBeamLayers] = useState<string[]>([]);
  const [selectedGridLayers, setSelectedGridLayers] = useState<string[]>([]);
  const [isVerifyingLayers, setIsVerifyingLayers] = useState<boolean>(false);
  const [autoDeduplicate, setAutoDeduplicate] = useState<boolean>(true);
  const [importColumnsOption, setImportColumnsOption] = useState<boolean>(true);
  const [importBeamsOption, setImportBeamsOption] = useState<boolean>(true);
  const [importGridsOption, setImportGridsOption] = useState<boolean>(true);
  
  // DXF Parsing progress states
  const [isParsingDxf, setIsParsingDxf] = useState<boolean>(false);
  const [dxfParseProgress, setDxfParseProgress] = useState<number>(0);

  React.useEffect(() => {
    try {
      localStorage.setItem("apexstructure_cad_background", cadBackground);
    } catch {
      // Keep the current session usable when browser storage is unavailable.
    }
  }, [cadBackground]);

  const overlapStats = React.useMemo(() => {
    if (!isVerifyingLayers || (selectedColumnLayers.length === 0 && selectedBeamLayers.length === 0)) {
      return { columnOverlaps: 0, beamOverlaps: 0, collinearOverlaps: 0, total: 0 };
    }
    
    // Dry-run alignment logic
    try {
      const filteredCols = rawDxfColumns.filter(c => selectedColumnLayers.includes(c.layer));
      const filteredBeams = rawDxfLines.filter(l => selectedBeamLayers.includes(l.layer));

      const gridSourceCols = rawDxfColumns.filter(c => 
        selectedColumnLayers.includes(c.layer) || selectedGridLayers.includes(c.layer)
      );
      const gridSourceBeams = rawDxfLines.filter(l => 
        selectedBeamLayers.includes(l.layer) || selectedGridLayers.includes(l.layer)
      );

      const allX = Array.from(new Set([
        ...gridSourceCols.map(c => Math.round(c.x * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.x1 * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.x2 * 20) / 20)
      ])).sort((a,b) => a - b);

      const allY = Array.from(new Set([
        ...gridSourceCols.map(c => Math.round(c.y * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.y1 * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.y2 * 20) / 20)
      ])).sort((a,b) => a - b);

      const filteredX: number[] = [];
      allX.forEach(x => {
        if (!filteredX.some(existing => Math.abs(existing - x) < 0.6)) {
          filteredX.push(x);
        }
      });
      const filteredY: number[] = [];
      allY.forEach(y => {
        if (!filteredY.some(existing => Math.abs(existing - y) < 0.6)) {
          filteredY.push(y);
        }
      });

      const tempGrids = [
        ...filteredX.map((x, idx) => ({ id: `x_${idx}`, axis: "X" as const, coord: x })),
        ...filteredY.map((y, idx) => ({ id: `y_${idx}`, axis: "Y" as const, coord: y }))
      ];

      // Columns alignment
      const colIntersections = new Set<string>();
      let colOverlaps = 0;
      filteredCols.forEach(col => {
        if (tempGrids.length === 0) return;
        const bestX = tempGrids.filter(g => g.axis === "X").reduce((prev, curr) => 
          Math.abs(curr.coord - col.x) < Math.abs(prev.coord - col.x) ? curr : prev, tempGrids[0]
        );
        const bestY = tempGrids.filter(g => g.axis === "Y").reduce((prev, curr) => 
          Math.abs(curr.coord - col.y) < Math.abs(prev.coord - col.y) ? curr : prev, tempGrids[0]
        );
        const key = `${bestX.id}_${bestY.id}`;
        if (colIntersections.has(key)) {
          colOverlaps++;
        } else {
          colIntersections.add(key);
        }
      });

      // Beams alignment
      const tempBeams: { sXId: string; sYId: string; eXId: string; eYId: string; sX: number; sY: number; eX: number; eY: number }[] = [];
      filteredBeams.forEach(line => {
        if (tempGrids.length === 0) return;
        const sX = tempGrids.filter(g => g.axis === "X").reduce((prev, curr) => 
          Math.abs(curr.coord - line.x1) < Math.abs(prev.coord - line.x1) ? curr : prev, tempGrids[0]
        );
        const sY = tempGrids.filter(g => g.axis === "Y").reduce((prev, curr) => 
          Math.abs(curr.coord - line.y1) < Math.abs(prev.coord - line.y1) ? curr : prev, tempGrids[0]
        );
        const eX = tempGrids.filter(g => g.axis === "X").reduce((prev, curr) => 
          Math.abs(curr.coord - line.x2) < Math.abs(prev.coord - line.x2) ? curr : prev, tempGrids[0]
        );
        const eY = tempGrids.filter(g => g.axis === "Y").reduce((prev, curr) => 
          Math.abs(curr.coord - line.y2) < Math.abs(prev.coord - line.y2) ? curr : prev, tempGrids[0]
        );

        if (sX.id !== eX.id || sY.id !== eY.id) {
          tempBeams.push({
            sXId: sX.id,
            sYId: sY.id,
            eXId: eX.id,
            eYId: eY.id,
            sX: sX.coord,
            sY: sY.coord,
            eX: eX.coord,
            eY: eY.coord
          });
        }
      });

      // Find redundant/overlapping beam segments
      let beamOverlaps = 0;
      let collinearOverlaps = 0;
      for (let i = 0; i < tempBeams.length; i++) {
        const b1 = tempBeams[i];
        const isH1 = b1.sYId === b1.eYId;
        const isV1 = b1.sXId === b1.eXId;
        const minX1 = Math.min(b1.sX, b1.eX);
        const maxX1 = Math.max(b1.sX, b1.eX);
        const minY1 = Math.min(b1.sY, b1.eY);
        const maxY1 = Math.max(b1.sY, b1.eY);

        for (let j = i + 1; j < tempBeams.length; j++) {
          const b2 = tempBeams[j];
          const isH2 = b2.sYId === b2.eYId;
          const isV2 = b2.sXId === b2.eXId;
          const minX2 = Math.min(b2.sX, b2.eX);
          const maxX2 = Math.max(b2.sX, b2.eX);
          const minY2 = Math.min(b2.sY, b2.eY);
          const maxY2 = Math.max(b2.sY, b2.eY);

          const isExact = 
            (b1.sXId === b2.sXId && b1.sYId === b2.sYId && b1.eXId === b2.eXId && b1.eYId === b2.eYId) ||
            (b1.sXId === b2.eXId && b1.sYId === b2.eYId && b1.eXId === b2.sXId && b1.eYId === b2.sYId);

          if (isExact) {
            beamOverlaps++;
          } else if (isH1 && isH2 && b1.sYId === b2.sYId) {
            const startOverlap = Math.max(minX1, minX2);
            const endOverlap = Math.min(maxX1, maxX2);
            if (startOverlap < endOverlap - 0.1) {
              collinearOverlaps++;
            }
          } else if (isV1 && isV2 && b1.sXId === b2.sXId) {
            const startOverlap = Math.max(minY1, minY2);
            const endOverlap = Math.min(maxY1, maxY2);
            if (startOverlap < endOverlap - 0.1) {
              collinearOverlaps++;
            }
          }
        }
      }

      return {
        columnOverlaps: colOverlaps,
        beamOverlaps: beamOverlaps,
        collinearOverlaps: collinearOverlaps,
        total: colOverlaps + beamOverlaps + collinearOverlaps
      };
    } catch (e) {
      return { columnOverlaps: 0, beamOverlaps: 0, collinearOverlaps: 0, total: 0 };
    }
  }, [isVerifyingLayers, selectedColumnLayers, selectedBeamLayers, selectedGridLayers, rawDxfColumns, rawDxfLines]);

  const canvasContainerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el) return;

    const handleWheelEvent = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = 0.05;
      if (e.deltaY < 0) {
        setZoom(prev => Math.min(4.0, prev + zoomFactor));
      } else {
        setZoom(prev => Math.max(0.1, prev - zoomFactor));
      }
    };

    el.addEventListener("wheel", handleWheelEvent, { passive: false });

    return () => {
      el.removeEventListener("wheel", handleWheelEvent);
    };
  }, []);

  // Auto-switch to properties tab when an element is clicked/selected
  React.useEffect(() => {
    if (selectedElement) {
      setSidebarTab("inspector");
    }
  }, [selectedElement]);

  // Filter grid coordinates
  const xGrids = [...gridLines].filter(g => g.axis === "X").sort((a, b) => a.coord - b.coord);
  const yGrids = [...gridLines].filter(g => g.axis === "Y").sort((a, b) => a.coord - b.coord);

  // Filter project elements per floor level
  const isFoundationLevel = activeLevelId === "lvl_foundation";
  const activeLevelColumns = isFoundationLevel
    ? (columns.filter(c => c.levelId === "lvl_foundation").length > 0
       ? columns.filter(c => c.levelId === "lvl_foundation")
       : columns.filter(c => c.levelId === "lvl_ground" || !c.levelId).map(col => ({
           ...col,
           levelId: "lvl_foundation"
         })))
    : columns.filter(c => c.levelId === activeLevelId);
  const activeLevelBeams = isFoundationLevel
    ? (beams.filter(b => b.levelId === "lvl_foundation").length > 0
       ? beams.filter(b => b.levelId === "lvl_foundation")
       : beams.filter(b => b.levelId === "lvl_ground" || !b.levelId))
    : beams.filter(b => b.levelId === activeLevelId);
  const activeLevelSlabs = isFoundationLevel
    ? []
    : slabs.filter(s => s.levelId === activeLevelId);

  const otherLevelColumns = isFoundationLevel
    ? columns.filter(c => c.levelId !== "lvl_ground" && c.levelId !== "lvl_foundation" && !!c.levelId)
    : columns.filter(c => c.levelId !== activeLevelId);
  const otherLevelBeams = isFoundationLevel
    ? beams.filter(b => b.levelId !== "lvl_ground" && b.levelId !== "lvl_foundation" && !!b.levelId)
    : beams.filter(b => b.levelId !== activeLevelId);
  const otherLevelSlabs = isFoundationLevel
    ? slabs
    : slabs.filter(s => s.levelId !== activeLevelId);

  // SVG Dimension mappings
  const padLeft = 80;
  const padTop = 60;
  const scaleMetersToPx = 80; // 1 meter = 80 pixels

  const canvasWidth = Math.max(900, (xGrids[xGrids.length - 1]?.coord || 5) * scaleMetersToPx + padLeft * 2);
  const canvasHeight = Math.max(650, (yGrids[yGrids.length - 1]?.coord || 5) * scaleMetersToPx + padTop * 2);

  // Convert real coordinates to SVG coords
  const getX = (coord: number) => padLeft + coord * scaleMetersToPx;
  const getY = (coord: number) => canvasHeight - padTop - coord * scaleMetersToPx; // Invert to draw upwards

  // Mouse pan triggers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (activeTabTool === "select" && e.button === 0 && !selectedElement)) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      e.preventDefault();
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y
      });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  // Handle intersection click (grid cross clicks)
  const handleJunctionClick = (gxId: string, gyId: string) => {
    if (activeTabTool === "column") {
      // Check if column already exists on this floor
      const exists = activeLevelColumns.find(c => c.gridXId === gxId && c.gridYId === gyId);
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
          // Verify if beam already exists on this floor
          const exists = activeLevelBeams.find(b => 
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
          const x2Id = xGrids[Math.max(idxStartValX, idxEndValX)].id;
          const x1Id = xGrids[Math.min(idxStartValX, idxEndValX)].id;
          const y2Id = yGrids[Math.max(idxStartValY, idxEndValY)].id;
          const y1Id = yGrids[Math.min(idxStartValY, idxEndValY)].id;

          if (x1Id !== x2Id && y1Id !== y2Id) {
            // Verify if slab already exists on this floor
            const exists = activeLevelSlabs.find(s => 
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

  // Convert uploaded AutoCAD DXF drawing text file format into real nodes
  const handleAutoCADImport = (text: string) => {
    setIsParsingDxf(true);
    setDxfParseProgress(10);
    const progressInterval = setInterval(() => {
      setDxfParseProgress(prev => Math.min(prev + 15, 95));
    }, 100);

    setTimeout(() => {
      try {
        const dxfLines = text.split(/\r?\n/).map(l => l.trim());
        
        let currentEntity: string | null = null;
        let currentEntityIsPaperSpace = false;
        let currentLayer = "0";
        let verticesX: number[] = [];
        let verticesY: number[] = [];
        let singleX: number | null = null;
        let singleY: number | null = null;
        let singleX2: number | null = null;
        let singleY2: number | null = null;

        const dColumns: { x: number; y: number; layer: string }[] = [];
        const dLines: { x1: number; y1: number; x2: number; y2: number; layer: string }[] = [];
        const allDxfLayers = new Set<string>();

        const commitEntity = () => {
          if (!currentEntity) return;

          // Paper-space entities are sheet layout graphics, not building geometry.
          if (currentEntityIsPaperSpace) {
            currentEntity = null;
            currentEntityIsPaperSpace = false;
            currentLayer = "0";
            verticesX = [];
            verticesY = [];
            singleX = null;
            singleY = null;
            singleX2 = null;
            singleY2 = null;
            return;
          }

          const layer = currentLayer.trim() || "0";
          if (layer) {
            allDxfLayers.add(layer);
          }

          const type = currentEntity.toUpperCase();

          if (type === "CIRCLE" || type === "POINT" || type === "INSERT") {
            const cx = (singleX !== null ? singleX : 0) * dxfImportScale;
            const cy = (singleY !== null ? singleY : 0) * dxfImportScale;
            dColumns.push({ x: cx, y: cy, layer });
          } else if (type === "LINE") {
            const x1 = (singleX !== null ? singleX : 0) * dxfImportScale;
            const y1 = (singleY !== null ? singleY : 0) * dxfImportScale;
            const x2 = (singleX2 !== null ? singleX2 : 0) * dxfImportScale;
            const y2 = (singleY2 !== null ? singleY2 : 0) * dxfImportScale;
            dLines.push({ x1, y1, x2, y2, layer });
          } else if (type === "LWPOLYLINE" || type === "POLYLINE") {
            const count = Math.min(verticesX.length, verticesY.length);
            if (count > 0) {
              let sumX = 0;
              let sumY = 0;
              for (let j = 0; j < count; j++) {
                sumX += verticesX[j];
                sumY += verticesY[j];
              }
              const cx = (sumX / count) * dxfImportScale;
              const cy = (sumY / count) * dxfImportScale;
              dColumns.push({ x: cx, y: cy, layer });

              // Generate individual line segments for the polyline
              for (let j = 0; j < count - 1; j++) {
                dLines.push({
                  x1: verticesX[j] * dxfImportScale,
                  y1: verticesY[j] * dxfImportScale,
                  x2: verticesX[j+1] * dxfImportScale,
                  y2: verticesY[j+1] * dxfImportScale,
                  layer
                });
              }
              if (count > 2) {
                dLines.push({
                  x1: verticesX[count-1] * dxfImportScale,
                  y1: verticesY[count-1] * dxfImportScale,
                  x2: verticesX[0] * dxfImportScale,
                  y2: verticesY[0] * dxfImportScale,
                  layer
                });
              }
            }
          }

          // Reset entity variables
          currentEntity = null;
          currentEntityIsPaperSpace = false;
          currentLayer = "0";
          verticesX = [];
          verticesY = [];
          singleX = null;
          singleY = null;
          singleX2 = null;
          singleY2 = null;
        };

        let idx = 0;
        while (idx < dxfLines.length) {
          const codeLine = dxfLines[idx];
          if (codeLine === "") {
            idx++;
            continue;
          }
          const parsedCode = parseInt(codeLine);
          idx++;
          if (idx >= dxfLines.length) break;
          const line = dxfLines[idx];
          idx++;

          if (isNaN(parsedCode)) {
            continue;
          }

          if (parsedCode === 0) {
            commitEntity();
            currentEntity = line.toUpperCase().trim();
            currentEntityIsPaperSpace = false;
          } else {
            if (parsedCode === 67) {
              currentEntityIsPaperSpace = line.trim() === "1";
            } else if (parsedCode === 8) {
              currentLayer = line.trim();
              if (currentLayer) {
                allDxfLayers.add(currentLayer);
              }
            } else if (parsedCode === 2 && currentEntity === "LAYER") {
              const layerName = line.trim();
              if (layerName) {
                allDxfLayers.add(layerName);
              }
            } else if (parsedCode === 10) {
              const val = parseFloat(line);
              singleX = val;
              verticesX.push(val);
            } else if (parsedCode === 20) {
              const val = parseFloat(line);
              singleY = val;
              verticesY.push(val);
            } else if (parsedCode === 11) {
              singleX2 = parseFloat(line);
            } else if (parsedCode === 21) {
              singleY2 = parseFloat(line);
            }
          }
        }
        commitEntity();

        if (allDxfLayers.size === 0) {
          showAlert("Warning", "No layers or entities detected in the DXF drawing. Please check if the file format is a standard AutoCAD text-based (ASCII) DXF.");
          return;
        }

        // Find unique layer names sorted
        const uniqueLayers = Array.from(allDxfLayers).filter(Boolean).sort();

        // Smart Default Auto-detection mappings
        const isColumnLayerName = (layerName: string): boolean => {
          const l = layerName.trim().toLowerCase();
          return l.includes("column") || 
                 l.includes("col") || 
                 l.includes("pillar") || 
                 l.includes("post") || 
                 l.includes("stanchion") || 
                 l.includes("pier") || 
                 l.includes("rc-col") ||
                 l === "c" || 
                 l === "cols";
        };

        const isBeamLayerName = (layerName: string): boolean => {
          const l = layerName.trim().toLowerCase();
          if (l.includes("dim") || l.includes("demo") || l.includes("text") || l.includes("grid") || l.includes("axis")) return false;
          return l.includes("beam") || 
                 l.includes("bm") || 
                 l.includes("girder") || 
                 l.includes("framing") || 
                 l.includes("joist") || 
                 l.includes("lintel") || 
                 l.includes("rc-bm") ||
                 l === "b" || 
                 l === "beams";
        };

        const isGridLayerName = (layerName: string): boolean => {
          const l = layerName.trim().toLowerCase();
          return l.includes("grid") || 
                 l.includes("axis") || 
                 l.includes("center") || 
                 l.includes("centre");
        };

        const detectedColumnLayers = uniqueLayers.filter(isColumnLayerName);
        const detectedBeamLayers = uniqueLayers.filter(isBeamLayerName);
        const detectedGridLayers = uniqueLayers.filter(isGridLayerName);

        // Find minimum coords among all entities to normalize/shift bottom-left coordinates to (0,0)
        let minX = Infinity;
        let minY = Infinity;

        dColumns.forEach(c => {
          if (c.x < minX) minX = c.x;
          if (c.y < minY) minY = c.y;
        });

        dLines.forEach(l => {
          if (l.x1 < minX) minX = l.x1;
          if (l.x2 < minX) minX = l.x2;
          if (l.y1 < minY) minY = l.y1;
          if (l.y2 < minY) minY = l.y2;
        });

        if (minX === Infinity) minX = 0;
        if (minY === Infinity) minY = 0;

        const normalizedColumns = dColumns.map(c => ({
          ...c,
          x: c.x - minX,
          y: c.y - minY
        }));

        const normalizedLines = dLines.map(l => ({
          ...l,
          x1: l.x1 - minX,
          y1: l.y1 - minY,
          x2: l.x2 - minX,
          y2: l.y2 - minY
        }));

        // Save raw data to interactive wizard state
        setRawDxfColumns(normalizedColumns);
        setRawDxfLines(normalizedLines);
        setDetectedLayers(uniqueLayers);
        
        // Select best-guessed defaults
        setSelectedColumnLayers(detectedColumnLayers.length > 0 ? detectedColumnLayers : []);
        setSelectedBeamLayers(detectedBeamLayers.length > 0 ? detectedBeamLayers : []);
        setSelectedGridLayers(detectedGridLayers);
        
        setIsVerifyingLayers(true);
      } catch (err) {
        showAlert("CAD Parser Failure", "Error: General CAD drawing parser exception. Please ensure you are pasting / uploading standard AutoCAD text .DXF files.");
        console.error(err);
      } finally {
        setIsParsingDxf(false);
        clearInterval(progressInterval);
        setDxfParseProgress(100);
      }
    }, 800);
  };

  // Process the final user-confirmed or auto-selected layers
  const executeFinalDxfImport = () => {
    try {
      // Filter components based on manual user layer selection lists
      const filteredCols = rawDxfColumns.filter(c => selectedColumnLayers.includes(c.layer));
      const filteredBeams = rawDxfLines.filter(l => selectedBeamLayers.includes(l.layer));

      // Grid/axis coordinate alignment sources
      const gridSourceCols = rawDxfColumns.filter(c => 
        selectedColumnLayers.includes(c.layer) || selectedGridLayers.includes(c.layer)
      );
      const gridSourceBeams = rawDxfLines.filter(l => 
        selectedBeamLayers.includes(l.layer) || selectedGridLayers.includes(l.layer)
      );

      // Generate grid coordinate lines automatically based on actual chosen layer items
      const allX = Array.from(new Set([
        ...gridSourceCols.map(c => Math.round(c.x * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.x1 * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.x2 * 20) / 20)
      ])).sort((a,b) => a - b);

      const allY = Array.from(new Set([
        ...gridSourceCols.map(c => Math.round(c.y * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.y1 * 20) / 20),
        ...gridSourceBeams.map(l => Math.round(l.y2 * 20) / 20)
      ])).sort((a,b) => a - b);

      // Map unique grid lines filtered by standard distance (0.6 meters tolerance to avoid duplicate axes)
      const filteredX: number[] = [];
      allX.forEach(x => {
        if (!filteredX.some(existing => Math.abs(existing - x) < 0.6)) {
          filteredX.push(x);
        }
      });
      const filteredY: number[] = [];
      allY.forEach(y => {
        if (!filteredY.some(existing => Math.abs(existing - y) < 0.6)) {
          filteredY.push(y);
        }
      });

      // Construct GridLine structures
      const importedGrids: GridLine[] = importGridsOption ? [
        ...filteredX.map((x, idx) => ({
          id: `gx_import_${idx}_${Date.now()}`,
          axis: "X" as const,
          label: String.fromCharCode(65 + (idx % 26)) + (idx >= 26 ? Math.floor(idx/26) : ""),
          coord: x
        })),
        ...filteredY.map((y, idx) => ({
          id: `gy_import_${idx}_${Date.now()}`,
          axis: "Y" as const,
          label: String(idx + 1),
          coord: y
        }))
      ] : project.gridLines;

      // Re-assign imported elements to nearest grid coordinate line intersections
      const newColumns: Column[] = [];
      const newBeams: Beam[] = [];

      if (importColumnsOption) {
        filteredCols.forEach((col, cIdx) => {
          if (importedGrids.length === 0) return;
          const xGrids = importedGrids.filter(g => g.axis === "X");
          const yGrids = importedGrids.filter(g => g.axis === "Y");
          if (xGrids.length === 0 || yGrids.length === 0) return;

          // Find closest X and Y grid intersection
          const bestX = xGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - col.x) < Math.abs(prev.coord - col.x) ? curr : prev
          );
          const bestY = yGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - col.y) < Math.abs(prev.coord - col.y) ? curr : prev
          );

          const alreadyClaimed = newColumns.some(existing => existing.gridXId === bestX.id && existing.gridYId === bestY.id);
          if (!alreadyClaimed) {
            newColumns.push({
              id: `col_dxf_${cIdx}_${Date.now()}`,
              levelId: activeLevelId,
              gridXId: bestX.id,
              gridYId: bestY.id,
              shape: ColumnShape.RECTANGULAR,
              width: 225,
              depth: 225,
              height: 3.0,
              concreteGrade: 20,
              steelGrade: 410,
              tributaryArea: 12,
              axialLoadGk: 0,
              axialLoadQk: 0
            });
          }
        });
      }

      if (importBeamsOption) {
        filteredBeams.forEach((line, bIdx) => {
          if (importedGrids.length === 0) return;
          const xGrids = importedGrids.filter(g => g.axis === "X");
          const yGrids = importedGrids.filter(g => g.axis === "Y");
          if (xGrids.length === 0 || yGrids.length === 0) return;

          const sX = xGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - line.x1) < Math.abs(prev.coord - line.x1) ? curr : prev
          );
          const sY = yGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - line.y1) < Math.abs(prev.coord - line.y1) ? curr : prev
          );
          const eX = xGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - line.x2) < Math.abs(prev.coord - line.x2) ? curr : prev
          );
          const eY = yGrids.reduce((prev, curr) => 
            Math.abs(curr.coord - line.y2) < Math.abs(prev.coord - line.y2) ? curr : prev
          );

          if (sX.id !== eX.id || sY.id !== eY.id) {
            const length = Math.max(0.5, Math.sqrt(Math.pow(eX.coord - sX.coord, 2) + Math.pow(eY.coord - sY.coord, 2)));
            newBeams.push({
              id: `beam_dxf_${bIdx}_${Date.now()}`,
              levelId: activeLevelId,
              name: `AG-${bIdx + 1}`,
              startGridXId: sX.id,
              startGridYId: sY.id,
              endGridXId: eX.id,
              endGridYId: eY.id,
              width: 225,
              depth: 450,
              blockWallType: BlockType.HOLLOW_9_INCH,
              wallHeight: 2.7,
              additionalDeadLoad: 1.0,
              additionalLiveLoad: 0,
              spanLength: length
            });
          }
        });
      }

      const activeGrids = importGridsOption ? [...project.gridLines, ...importedGrids] : project.gridLines;
      const activeColumns = [
        ...project.columns.filter(c => c.levelId === activeLevelId),
        ...newColumns
      ];

      // Split the continuous beams into span-by-span segments at columns and joint intersections
      const splitBeams = splitBeamsBySupports(newBeams, activeColumns, activeGrids);
      const finalBeams = autoDeduplicate ? deduplicateBeams(splitBeams, activeGrids) : splitBeams;

      // Filter out existing columns and beams on this level to prevent duplicate/overlapping members
      const otherColumns = project.columns.filter(c => c.levelId !== activeLevelId);
      const otherBeams = project.beams.filter(b => b.levelId !== activeLevelId);

      // Commit the updated imported layout
      onUpdateProject({
        ...project,
        gridLines: activeGrids,
        columns: [...otherColumns, ...newColumns],
        beams: [...otherBeams, ...finalBeams],
        slabs: project.slabs || []
      });

      let alertMsg = `CAD Custom Import Complete!
Successfully interpreted and isolated structural layers from DXF.
          
• Final Pillars: ${newColumns.length} (aligned to grids)
• Final Beams: ${finalBeams.length} (aligned to grids)
• Final Grid Lines: ${importGridsOption ? importedGrids.length : "Used existing project grid lines"}`;

      if (autoDeduplicate && newBeams.length !== finalBeams.length) {
        alertMsg += `\n\n🛡️ Deduplication: Consolidated ${newBeams.length - finalBeams.length} redundant/overlapping beam segments.`;
      }

      showAlert("CAD Import Success", alertMsg);
      
      // Reset wizard states
      setDxfImportActive(false);
      setIsVerifyingLayers(false);
      setDxfOutputFeed("");
      setRawDxfColumns([]);
      setRawDxfLines([]);
      setDetectedLayers([]);
    } catch (err) {
      showAlert("CAD Alignment Failure", "An error occurred during final grid coordinates compilation.");
      console.error(err);
    }
  };

  const handleGenerateSampleDXF = () => {
    const sample = `0
SECTION
2
HEADER
9
$ACADVER
1
AC1009
0
ENDSEC
0
SECTION
2
ENTITIES
0
CIRCLE
8
COLUMNS
10
0.0
20
0.0
40
300.0
0
CIRCLE
8
COLUMNS
10
4000.0
20
0.0
40
300.0
0
CIRCLE
8
COLUMNS
10
0.0
20
5000.0
40
300.0
0
CIRCLE
8
COLUMNS
10
4000.0
20
5000.0
40
300.0
0
LINE
8
BEAMS
10
0.0
20
0.0
11
4000.0
21
0.0
0
LINE
8
BEAMS
10
0.0
20
5000.0
11
4000.0
21
5000.0
0
LINE
8
BEAMS
10
0.0
20
0.0
11
0.0
21
5000.0
0
LINE
8
BEAMS
10
4000.0
20
0.0
11
4000.0
21
5000.0
0
ENDSEC
0
EOF`;
    setDxfOutputFeed(sample);
    showAlert("Sample DXF Loaded", "Loaded sample DXF blueprint string into the importer. Click 'Parse and Run GA Import' above to test!");
  };

  // Find concrete elements details for displaying selected sidebar inspector
  const activeCol = selectedElement?.type === "column" ? columns.find(c => c.id === selectedElement.id) : null;
  const activeBm = selectedElement?.type === "beam" ? beams.find(b => b.id === selectedElement.id) : null;
  const activeSl = selectedElement?.type === "slab" ? slabs.find(s => s.id === selectedElement.id) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6" id="cad_canvas_root">
      {/* Visual Canvas Panel */}
      <div className={`${canvasMaximized ? "lg:col-span-4" : "lg:col-span-3"} flex flex-col bg-[#1e1e1e] rounded-xl border border-[#2d2d2d] overflow-hidden shadow-lg`}>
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

          {/* Toggle background, story levels, zoom and hints */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* 1. Story Switcher Dropdown */}
            <div className="flex items-center gap-1.5 bg-[#2d2d2d] rounded-md px-2 py-1 border border-[#3c3c3c]">
              <Layers className="w-3.5 h-3.5 text-[#007acc]" />
              <label className="text-[10px] font-mono font-bold text-[#aaaaaa]">FLOOR STORY:</label>
              <select
                value={activeLevelId}
                onChange={(e) => {
                  setActiveLevelId(e.target.value);
                  setDraftStartJunction(null);
                }}
                className="bg-[#1e1e1e] text-white text-[11px] font-mono outline-none border border-[#444] rounded px-1.5 py-0.5 cursor-pointer"
              >
                {levels.map(lvl => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.name} (H: {lvl.height}m)
                  </option>
                ))}
              </select>
            </div>

            {/* Substructure Booster Button (Generate Pad Footings) */}
            {isFoundationLevel && (
              <button
                onClick={() => {
                  const upperCols = columns.filter(c => c.levelId !== "lvl_foundation");
                  const existingFdnCols = columns.filter(c => c.levelId === "lvl_foundation");
                  const missingFdnCols: Column[] = [];

                  const coordinateMap = new Set<string>();
                  existingFdnCols.forEach(c => coordinateMap.add(`${c.gridXId}_${c.gridYId}`));

                  upperCols.forEach((c, idx) => {
                    const key = `${c.gridXId}_${c.gridYId}`;
                    if (!coordinateMap.has(key)) {
                      coordinateMap.add(key);
                      missingFdnCols.push({
                        id: `col_fdn_gen_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000000)}`,
                        levelId: "lvl_foundation",
                        gridXId: c.gridXId,
                        gridYId: c.gridYId,
                        shape: c.shape || ColumnShape.RECTANGULAR,
                        width: c.width || 225,
                        depth: c.depth || 225,
                        height: 1.5,
                        concreteGrade: c.concreteGrade || 20,
                        steelGrade: c.steelGrade || 410,
                        tributaryArea: c.tributaryArea || 12,
                        axialLoadGk: c.axialLoadGk || 0,
                        axialLoadQk: c.axialLoadQk || 0,
                        customFootingWidth: c.customFootingWidth || 1200,
                        customFootingThickness: c.customFootingThickness || 350,
                        customFootingBarSize: c.customFootingBarSize || 12,
                        customFootingBarSpacing: c.customFootingBarSpacing || 150
                      });
                    }
                  });

                  if (missingFdnCols.length === 0) {
                    showAlert("Alignment Complete", "All continuous support columns already have corresponding pad footing substructures in place on the Foundation Level!");
                    return;
                  }

                  const updatedProject = {
                    ...project,
                    columns: [...columns, ...missingFdnCols]
                  };
                  onUpdateProject(updatedProject);
                  showAlert(
                    "Pad Footings Generated",
                    `Success! Automatically aligned and generated ${missingFdnCols.length} pad footing structures with starter pillars at all continuous floor column coordinate locations.`
                  );
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[10.5px] font-bold px-2.5 py-1 rounded shadow border border-emerald-500 hover:scale-[1.03] active:scale-95 transition-all duration-150 cursor-pointer flex items-center gap-1 shrink-0 animate-pulse"
                title="Automatically generate pad footings & starter columns under all continuous columns in the project"
              >
                <span>⚡ GENERATE PAD FOOTINGS</span>
              </button>
            )}

            {/* 2. AutoCAD DXF GA Importer Activator */}
            <button
              onClick={() => {
                setDxfImportActive(!dxfImportActive);
              }}
              className={`px-2.5 py-1 rounded text-[10.5px] font-mono font-bold flex items-center gap-1.5 transition-all border cursor-pointer ${
                dxfImportActive
                  ? "bg-yellow-500 text-black border-yellow-600"
                  : "bg-yellow-600/10 text-yellow-400 hover:bg-yellow-600/20 border-yellow-500/20"
              }`}
              title="Import drawn General arrangement drawings from AutoCAD DXF file for this floor"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>IMPORT GA DRAWING</span>
            </button>

            {/* 3. Zoom Controls */}
            <div className="flex bg-[#2d2d2d] rounded p-0.5 border border-[#3c3c3c] items-center gap-0.5">
              <button
                onClick={() => setZoom(prev => Math.min(4.0, prev + 0.1))}
                className="p-1 hover:bg-[#383838] hover:text-white rounded text-xs text-[#cccccc] cursor-pointer"
                title="Zoom In (Max 400%)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setZoom(prev => Math.max(0.1, prev - 0.1))}
                className="p-1 hover:bg-[#383838] hover:text-white rounded text-xs text-[#cccccc] cursor-pointer"
                title="Zoom Out (Min 10%)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => { setZoom(0.95); setPan({ x: 0, y: 0 }); }}
                className="p-1 hover:bg-[#383838] hover:text-white rounded text-xs text-[#cccccc] cursor-pointer"
                title="Reset Fit"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <span className="text-[9px] font-mono font-bold text-gray-500 px-1 select-none">{(zoom * 100).toFixed(0)}%</span>
            </div>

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

            <div className="flex bg-[#2d2d2d] rounded p-0.5 border border-[#3c3c3c]">
              <button
                onClick={() => setCanvasMaximized(!canvasMaximized)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-extrabold transition-all flex items-center gap-1 cursor-pointer ${
                  canvasMaximized ? "bg-[#007acc] text-white border border-[#0098ff]" : "text-[#8cb4ff] hover:text-white"
                }`}
                id="btn_workspace_maximize"
                title="Show larger structure layout area by folding inspector panel"
              >
                <Maximize2 className="w-3 h-3 text-[#00a2ff]" />
                <span>{canvasMaximized ? "📐 COMPACT VIEW" : "🖥️ MAXIMIZE DESIGNER"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* CAD Canvas Viewer Container */}
        <div 
          ref={canvasContainerRef}
          className="flex-1 overflow-hidden p-4 flex items-center justify-center transition-all duration-300 min-h-[640px] xl:min-h-[750px] relative cursor-grab active:cursor-grabbing"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          style={{
            backgroundColor: cadBackground === "classic" ? "#090d16" : "#F8FAFC",
            backgroundImage: cadBackground === "classic" 
              ? "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 0)"
              : "radial-gradient(#CBD5E1 1px, transparent 0)",
            backgroundSize: `${20 * zoom}px ${20 * zoom}px`
          }}
        >
          {/* AutoCAD DXF Importer Overlay Panel */}
          {dxfImportActive && (
            <div 
              onWheel={(e) => e.stopPropagation()}
              onScroll={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute top-4 left-4 right-4 bg-[#18181b] border border-yellow-500/30 rounded-xl p-4 shadow-xl z-30 mx-auto text-[#e4e4e7] animate-fadeIn transition-all ${
                isVerifyingLayers ? "max-w-4xl" : "max-w-2xl"
              }`}
            >
              <div className="flex items-center justify-between border-b border-[#2d2d30] pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-yellow-500" />
                  <span className="font-mono font-bold text-xs uppercase tracking-wider text-yellow-400">
                    {isVerifyingLayers ? "🔍 AutoCAD DXF Layer Verification & Alignment" : "AutoCAD GA Drawing Importer (DXF)"}
                  </span>
                </div>
                <button 
                  onClick={() => {
                    setDxfImportActive(false);
                    setIsVerifyingLayers(false);
                  }} 
                  className="text-[#9e9e9e] hover:text-white text-xs font-mono font-bold px-1.5 py-0.5 hover:bg-[#333] rounded cursor-pointer"
                >
                  ✕ CLOSE
                </button>
              </div>

              {!isVerifyingLayers ? (
                <>
                  <p className="text-[11px] text-[#acacb1] mb-2 leading-relaxed">
                    Skip manually sketching support systems! Import General Arrangement (GA) alignments from DXF exports. We parse AutoCAD <code className="bg-[#27272a] text-[#f4f4f5] px-1 py-0.5 rounded">CIRCLE</code> commands as columns, and <code className="bg-[#27272a] text-[#f4f4f5] px-1 py-0.5 rounded">LINE</code> commands as beams.
                  </p>

                  {/* AutoCAD DXF Drafting & Axis Alignment Guide */}
                  <div className="bg-[#1c1917]/95 border border-amber-500/20 p-3 rounded-lg mb-3 text-[10.5px] leading-relaxed select-text font-sans max-h-[220px] overflow-y-auto custom-scrollbar">
                    <span className="font-mono font-extrabold text-[#f59e0b] block border-b border-amber-950/50 pb-1 mb-1.5 uppercase tracking-wide text-[10px]">
                      📋 AutoCAD DXF Drafting & Axis Alignment Guide
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-gray-300">
                      <li><strong>Coordinate Origin Point (0,0)</strong>: Before exporting your DXF, select all drawing elements in CAD and move them so your bottom-left column intersection sits exactly at <strong>X=0, Y=0 (the absolute WCS origin)</strong>. This avoids giant offsets.</li>
                      <li><strong>Active Layer Filtering (Auto-Detector)</strong>:
                        <ul className="list-decimal pl-4.5 mt-0.5 space-y-0.5 text-[9.5px]/1.3 text-yellow-300/90">
                          <li><strong>Columns</strong>: Any circles on layers containing <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">column</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">col</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">pillar</code>, or <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">c</code> will be parsed.</li>
                          <li><strong>Beams</strong>: Any lines on layers containing <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">beam</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">bm</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">girder</code>, or <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">b</code> will be parsed.</li>
                          <li><strong>Smart Noise Filter</strong>: Axis circles, bubbles, dimensions, viewport grids, and text lines (e.g. layers containing <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">grid</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">dim</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">axis</code>, <code className="bg-zinc-800 px-1 py-0.5 rounded text-white">note</code>) are safely filtered out to prevent layout distortion.</li>
                        </ul>
                      </li>
                      <li><strong>Column Representation (Circles)</strong>: Columns must be drawn as circular AutoCAD <code>CIRCLE</code> geometry representing pillar sizes.</li>
                      <li><strong>Beam Representation (Lines)</strong>: Beams must be drawn as single <code>LINE</code> geometry connecting center points.</li>
                      <li><strong>Exporting Settings</strong>: Standard text-based <strong>AutoCAD ASCII DXF (*.dxf)</strong> is recommended.</li>
                    </ul>
                    
                    <div className="mt-2 border-t border-amber-900/20 pt-2 font-mono text-[9.5px]/1.3 text-[#a1a1aa] bg-[#121214] p-2 rounded border border-[#27272a]">
                      <span className="text-[#a78bfa] block font-bold mb-1">📐 AutoCAD Blueprint Layout Standard:</span>
                      <pre className="whitespace-pre">
{`   Y Axis
     ▲ [B] ---------------------- (Line element = Beam)
     │     │                    │
     │   (Circle = Column)      │
     │    (O)                  (O)
     │     │                    │
     │     │                    │
    0,0 ──[A]───────────────────[C]──► X Axis
  (Origin Pillar sits on 0,0 Coordinate)`}
                      </pre>
                      <span className="block mt-1.5 text-[9px] text-[#3fc1ff] leading-normal font-sans">
                        💡 <em>Note: Our smart analyzer will scan these endpoints, snap nearby alignments (&lt;600mm) into uniform grid axes (A, B, C / 1, 2, 3), and set up columns & beams automatically!</em>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[10px] font-mono font-extrabold text-[#9e9e9e] mb-1">1. MEASUREMENT UNIT SYSTEM</label>
                      <select 
                        value={dxfImportScale}
                        onChange={(e) => setDxfImportScale(parseFloat(e.target.value))}
                        className="w-full bg-[#27272a] text-white text-xs font-mono outline-none border border-[#3f3f46] rounded p-1.5 cursor-pointer"
                      >
                        <option value={0.001}>AutoCAD Millimeters (1 unit = 1mm / 1000mm = 1m) - Standard Structural drafting</option>
                        <option value={1.0}>AutoCAD Meters (1 unit = 1 meter) - Architectural drafting</option>
                        <option value={0.0254}>AutoCAD Inches (1 unit = 1 inch)</option>
                      </select>
                    </div>

                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="block text-[10px] font-mono font-extrabold text-[#9e9e9e]">2. PASTE DXF BLUEPRINT CODE OR DRAG FILE HERE</label>
                        <button 
                          onClick={handleGenerateSampleDXF}
                          className="text-[10px] text-yellow-400 hover:underline hover:text-yellow-300 font-mono flex items-center gap-1 cursor-pointer"
                        >
                          💡 Use Demo Template DXF Layout
                        </button>
                      </div>

                      {/* Drag & Drop File Upload Area */}
                      <div 
                        onDragOver={(e) => { e.preventDefault(); setIsDragActive(true); }}
                        onDragLeave={() => setIsDragActive(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDragActive(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              if (event.target?.result) {
                                setDxfOutputFeed(event.target.result as string);
                              }
                            };
                            reader.readAsText(file);
                          }
                        }}
                        className={`border-2 border-dashed rounded-lg p-5 mb-3 flex flex-col items-center justify-center transition-all cursor-pointer ${
                          isDragActive 
                            ? "border-yellow-500 bg-yellow-500/10" 
                            : "border-[#3f3f46] bg-[#1e1e20] hover:border-yellow-500/50 hover:bg-[#202023]"
                        }`}
                        onClick={() => {
                          document.getElementById("dxf-file-input")?.click();
                        }}
                      >
                        <input 
                          type="file" 
                          id="dxf-file-input" 
                          accept=".dxf" 
                          className="hidden" 
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = (event) => {
                                if (event.target?.result) {
                                  setDxfOutputFeed(event.target.result as string);
                                }
                              };
                              reader.readAsText(file);
                            }
                          }}
                        />
                        <Upload className="w-8 h-8 text-yellow-500 mb-2 animate-bounce" />
                        <span className="text-[11px] font-mono font-bold text-gray-200">
                          Drag & Drop AutoCAD .DXF file here, or click to browse
                        </span>
                        <span className="text-[9px] font-mono text-gray-500 mt-1">
                          Instantly parses circular columns (CIRCLE) and linear pathways (LINE)
                        </span>
                      </div>

                      <div className="relative">
                        {isParsingDxf && (
                          <div className="absolute inset-x-0 -top-40 bottom-0 bg-black/85 backdrop-blur-xs z-50 flex flex-col items-center justify-center p-4 rounded-lg space-y-4 text-center">
                            <Loader2 className="w-8 h-8 text-yellow-500 animate-spin" />
                            <div className="space-y-1">
                              <span className="text-xs font-mono font-bold text-yellow-500 uppercase tracking-wide block">
                                Parsing drawing database...
                              </span>
                              <span className="text-[10px] text-zinc-400 font-mono">
                                Extracting circular nodes (columns), vectors (beams), and user axes.
                              </span>
                            </div>
                            <div className="w-48 space-y-1">
                              <div className="flex justify-between text-[9px] font-mono text-zinc-500 px-1">
                                <span>CAD VERIFICATION</span>
                                <span className="text-yellow-500 font-bold">{dxfParseProgress}%</span>
                              </div>
                              <div className="w-full h-1.5 bg-zinc-900 rounded overflow-hidden border border-zinc-850 p-0.5">
                                <div 
                                  className="h-full bg-gradient-to-r from-yellow-600 via-amber-500 to-emerald-500 rounded transition-all duration-150"
                                  style={{ width: `${dxfParseProgress}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        <textarea
                          rows={4}
                          value={dxfOutputFeed}
                          onChange={(e) => setDxfOutputFeed(e.target.value)}
                          placeholder="Alternatively, open your AutoCAD DXF export in a text editor (e.g., Notepad) and paste the entire code contents here."
                          className="w-full bg-[#1e1e1e] border border-[#2d2d30] rounded p-2 text-[11px] font-mono placeholder:text-[#555] text-[#22c55e] outline-none leading-relaxed focus:border-yellow-500/50"
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 justify-end pt-1">
                      <button 
                        onClick={() => setDxfImportActive(false)}
                        className="px-3 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-white text-xs font-mono rounded transition-all cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={() => handleAutoCADImport(dxfOutputFeed)}
                        disabled={!dxfOutputFeed || isParsingDxf}
                        className="px-4 py-1.5 bg-yellow-500 hover:bg-yellow-400 disabled:bg-[#333] disabled:text-[#888] text-black font-extrabold text-xs font-mono rounded transition-all flex items-center gap-1.5 shadow-lg shadow-yellow-950/20 cursor-pointer"
                      >
                        {isParsingDxf ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Parsing {dxfParseProgress}%</span>
                          </>
                        ) : (
                          <span>⚡ Parse and Verify Layers</span>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[11px] text-[#acacb1] mb-3 leading-relaxed">
                    Check which layers in the uploaded DXF should be used for Columns (pillars) and Beams. You can also select dedicated center-line or axis layers to help align coordinates and avoid layout gaps.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border border-zinc-800 bg-[#121214] p-4 rounded-xl mb-4 max-h-[380px] overflow-y-auto custom-scrollbar">
                    {/* Columns Layer List */}
                    <div className="flex flex-col">
                      <div className="flex justify-between items-center mb-1.5 border-b border-zinc-800 pb-1">
                        <span className="text-[11px] font-mono font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1">
                          🎯 Column Layers
                        </span>
                        <div className="flex gap-1 text-[9px] font-mono">
                          <button 
                            onClick={() => setSelectedColumnLayers([...detectedLayers])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            All
                          </button>
                          <span className="text-zinc-600">|</span>
                          <button 
                            onClick={() => setSelectedColumnLayers([])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-400 mb-2 leading-relaxed">
                        Select layers with columns (parsed from <code>CIRCLE</code>s, <code>POINT</code>s, block insertions, or polyline centroids).
                      </span>
                      <div className="space-y-1 overflow-y-auto max-h-[250px] pr-1">
                        {detectedLayers.map((layer) => {
                          const colsCount = rawDxfColumns.filter(c => c.layer === layer).length;
                          return (
                            <label 
                              key={`col-${layer}`}
                              className={`flex items-center justify-between p-1.5 rounded text-[11px] font-mono border cursor-pointer transition-all ${
                                selectedColumnLayers.includes(layer)
                                  ? "bg-yellow-500/10 border-yellow-500/30 text-yellow-300"
                                  : "bg-[#18181b] border-zinc-800/60 text-zinc-400 hover:bg-zinc-800/30"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <input 
                                  type="checkbox"
                                  checked={selectedColumnLayers.includes(layer)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedColumnLayers(prev => [...prev, layer]);
                                    } else {
                                      setSelectedColumnLayers(prev => prev.filter(l => l !== layer));
                                    }
                                  }}
                                  className="accent-yellow-500"
                                />
                                <span className="truncate" title={layer}>{layer}</span>
                              </div>
                              <span className={`text-[9px] px-1.5 rounded ${colsCount > 0 ? "bg-yellow-500/25 text-yellow-400 font-bold" : "text-zinc-600"}`}>
                                {colsCount} pts
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Beams Layer List */}
                    <div className="flex flex-col">
                      <div className="flex justify-between items-center mb-1.5 border-b border-zinc-800 pb-1">
                        <span className="text-[11px] font-mono font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1">
                          📏 Beam Layers
                        </span>
                        <div className="flex gap-1 text-[9px] font-mono">
                          <button 
                            onClick={() => setSelectedBeamLayers([...detectedLayers])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            All
                          </button>
                          <span className="text-zinc-600">|</span>
                          <button 
                            onClick={() => setSelectedBeamLayers([])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-400 mb-2 leading-relaxed">
                        Select layers with beam pathways (parsed from <code>LINE</code>s or polyline segments).
                      </span>
                      <div className="space-y-1 overflow-y-auto max-h-[250px] pr-1">
                        {detectedLayers.map((layer) => {
                          const linesCount = rawDxfLines.filter(l => l.layer === layer).length;
                          return (
                            <label 
                              key={`beam-${layer}`}
                              className={`flex items-center justify-between p-1.5 rounded text-[11px] font-mono border cursor-pointer transition-all ${
                                selectedBeamLayers.includes(layer)
                                  ? "bg-yellow-500/10 border-yellow-500/30 text-yellow-300"
                                  : "bg-[#18181b] border-zinc-800/60 text-zinc-400 hover:bg-zinc-800/30"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <input 
                                  type="checkbox"
                                  checked={selectedBeamLayers.includes(layer)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedBeamLayers(prev => [...prev, layer]);
                                    } else {
                                      setSelectedBeamLayers(prev => prev.filter(l => l !== layer));
                                    }
                                  }}
                                  className="accent-yellow-500"
                                />
                                <span className="truncate" title={layer}>{layer}</span>
                              </div>
                              <span className={`text-[9px] px-1.5 rounded ${linesCount > 0 ? "bg-amber-500/25 text-amber-400 font-bold" : "text-zinc-600"}`}>
                                {linesCount} segs
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Grids / Axes Source Layer List */}
                    <div className="flex flex-col">
                      <div className="flex justify-between items-center mb-1.5 border-b border-zinc-800 pb-1">
                        <span className="text-[11px] font-mono font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1">
                          🧱 Grid Align Sources
                        </span>
                        <div className="flex gap-1 text-[9px] font-mono">
                          <button 
                            onClick={() => setSelectedGridLayers([...detectedLayers])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            All
                          </button>
                          <span className="text-zinc-600">|</span>
                          <button 
                            onClick={() => setSelectedGridLayers([])}
                            className="text-gray-400 hover:text-white cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-400 mb-2 leading-relaxed">
                        Select layers with center-lines or grids to align coordinate systems (e.g. GRID, AXIS).
                      </span>
                      <div className="space-y-1 overflow-y-auto max-h-[250px] pr-1">
                        {detectedLayers.map((layer) => {
                          const circles = rawDxfColumns.filter(c => c.layer === layer).length;
                          const lines = rawDxfLines.filter(l => l.layer === layer).length;
                          const total = circles + lines;
                          return (
                            <label 
                              key={`grid-${layer}`}
                              className={`flex items-center justify-between p-1.5 rounded text-[11px] font-mono border cursor-pointer transition-all ${
                                selectedGridLayers.includes(layer)
                                  ? "bg-yellow-500/10 border-yellow-500/30 text-yellow-300"
                                  : "bg-[#18181b] border-zinc-800/60 text-zinc-400 hover:bg-zinc-800/30"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <input 
                                  type="checkbox"
                                  checked={selectedGridLayers.includes(layer)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedGridLayers(prev => [...prev, layer]);
                                    } else {
                                      setSelectedGridLayers(prev => prev.filter(l => l !== layer));
                                    }
                                  }}
                                  className="accent-yellow-500"
                                />
                                <span className="truncate" title={layer}>{layer}</span>
                              </div>
                              <span className={`text-[9px] px-1 text-zinc-500`}>
                                {total} entities
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Overlap integrity pre-check */}
                  {overlapStats.total > 0 && (
                    <div className="bg-amber-950/20 border border-amber-500/30 p-2.5 rounded-lg mb-3 text-[10.5px] font-sans flex items-start gap-2 text-amber-300">
                      <span className="text-base select-none shrink-0">⚠️</span>
                      <div className="space-y-1">
                        <div className="font-bold font-mono text-[11px] uppercase tracking-wide">
                          Integrity Alert: {overlapStats.total} Overlapping Members Detected in Layer Combination
                        </div>
                        <p className="text-zinc-400 text-[10px]/1.4">
                          Your layer selection has <strong>{overlapStats.columnOverlaps} duplicate column spots</strong> and <strong>{overlapStats.beamOverlaps + overlapStats.collinearOverlaps} duplicate/collinear beam spans</strong>.
                        </p>
                      </div>
                    </div>
                  )}

                   {/* Selective members to import */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 bg-[#1e1e22] border border-[#2d2d32] p-2.5 rounded-lg select-none">
                    <label className="flex items-center gap-2 text-[10.5px] font-mono text-zinc-300 cursor-pointer">
                      <input 
                        type="checkbox"
                        checked={importColumnsOption}
                        onChange={(e) => setImportColumnsOption(e.target.checked)}
                        className="accent-yellow-500 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>🧱 <strong>Import Columns</strong></span>
                    </label>
                    <label className="flex items-center gap-2 text-[10.5px] font-mono text-zinc-300 cursor-pointer">
                      <input 
                        type="checkbox"
                        checked={importBeamsOption}
                        onChange={(e) => setImportBeamsOption(e.target.checked)}
                        className="accent-yellow-500 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>📏 <strong>Import Beams</strong></span>
                    </label>
                    <label className="flex items-center gap-2 text-[10.5px] font-mono text-zinc-300 cursor-pointer">
                      <input 
                        type="checkbox"
                        checked={importGridsOption}
                        onChange={(e) => setImportGridsOption(e.target.checked)}
                        className="accent-yellow-500 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>🌐 <strong>Import Grids</strong></span>
                    </label>
                  </div>

                  {/* Deduplication check */}
                  <div className="flex items-center gap-2 mb-3 bg-[#1e1e22] border border-[#2d2d32] p-2.5 rounded-lg select-none">
                    <input 
                      type="checkbox"
                      id="cad-auto-dedup"
                      checked={autoDeduplicate}
                      onChange={(e) => setAutoDeduplicate(e.target.checked)}
                      className="accent-yellow-500 w-3.5 h-3.5 cursor-pointer"
                    />
                    <label htmlFor="cad-auto-dedup" className="text-[10.5px] font-mono text-zinc-300 cursor-pointer">
                      🛡️ <strong>Auto-Deduplicate Members</strong> (Recommended: consolidates concentric pillars and collinear beam crossings)
                    </label>
                  </div>

                  {/* Summary bar */}
                  <div className="flex items-center justify-between bg-zinc-900/50 border border-zinc-800/80 p-3 rounded-lg mb-4 text-xs font-mono text-zinc-300">
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <div>
                        Selected Columns: <strong className="text-yellow-400">{rawDxfColumns.filter(c => selectedColumnLayers.includes(c.layer)).length}</strong>
                      </div>
                      <div>
                        Selected Beams: <strong className="text-yellow-400">{rawDxfLines.filter(l => selectedBeamLayers.includes(l.layer)).length}</strong>
                      </div>
                      <div>
                        Auxiliary Grid Sources: <strong className="text-zinc-400">{rawDxfColumns.filter(c => selectedGridLayers.includes(c.layer)).length + rawDxfLines.filter(l => selectedGridLayers.includes(l.layer)).length} entities</strong>
                      </div>
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Auto-aligned tolerance: <strong>&lt;600mm</strong>
                    </div>
                  </div>

                  <div className="flex gap-2 justify-between">
                    <button 
                      onClick={() => {
                        setIsVerifyingLayers(false);
                        setRawDxfColumns([]);
                        setRawDxfLines([]);
                        setDetectedLayers([]);
                      }}
                      className="px-3 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-white text-xs font-mono rounded transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <span>← Back to Upload</span>
                    </button>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => {
                          setDxfImportActive(false);
                          setIsVerifyingLayers(false);
                        }}
                        className="px-3 py-1.5 bg-[#1c1917] hover:bg-zinc-800 text-[#acacb1] hover:text-white text-xs font-mono rounded transition-all border border-zinc-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={executeFinalDxfImport}
                        disabled={selectedColumnLayers.length === 0 && selectedBeamLayers.length === 0}
                        className="px-4 py-1.5 bg-yellow-500 hover:bg-yellow-400 disabled:bg-[#333] disabled:text-[#888] text-black font-extrabold text-xs font-mono rounded transition-all flex items-center gap-1.5 shadow-lg shadow-yellow-950/20 cursor-pointer"
                      >
                        <span>⚡ Apply Verified Layers</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="relative pointer-events-auto" style={{ width: canvasWidth, height: canvasHeight }}>
            <svg 
              width={canvasWidth} 
              height={canvasHeight} 
              className="absolute top-0 left-0 overflow-visible"
              style={{ userSelect: "none" }}
            >
              {/* Grid Translation & Scaling Transform Block */}
              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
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
              {/* OTHERS / UNDERLAY LAYER (Faded backdrop coordinates from adjacent storeys) */}
              {otherLevelColumns.map((col) => {
                const gX = xGrids.find(g => g.id === col.gridXId);
                const gY = yGrids.find(g => g.id === col.gridYId);
                if (!gX || !gY) return null;
                const cx = getX(gX.coord);
                const cy = getY(gY.coord);
                return (
                  <rect
                    key={`backdrop_col_${col.id}`}
                    x={cx - 10}
                    y={cy - 10}
                    width={20}
                    height={20}
                    fill="none"
                    stroke={cadBackground === "classic" ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.08)"}
                    strokeDasharray="2,2"
                    strokeWidth="1.2"
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}
              {otherLevelBeams.map((b) => {
                const startX = xGrids.find(g => g.id === b.startGridXId);
                const startY = yGrids.find(g => g.id === b.startGridYId);
                const endX = xGrids.find(g => g.id === b.endGridXId);
                const endY = yGrids.find(g => g.id === b.endGridYId);
                if (!startX || !startY || !endX || !endY) return null;
                return (
                  <line
                    key={`backdrop_beam_${b.id}`}
                    x1={getX(startX.coord)}
                    y1={getY(startY.coord)}
                    x2={getX(endX.coord)}
                    y2={getY(endY.coord)}
                    stroke={cadBackground === "classic" ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.06)"}
                    strokeDasharray="3,3"
                    strokeWidth="1.5"
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}

              {activeLevelSlabs.map((s) => {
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
               {activeLevelBeams.map((b) => {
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
                      stroke={isFoundationLevel ? (cadBackground === "classic" ? "#00c3ff" : "#1e40af") : strokeColor}
                      strokeWidth={isFoundationLevel ? (isSelected ? "14" : "10") : (isSelected ? "11" : "8")}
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
                      stroke={isFoundationLevel ? (cadBackground === "classic" ? "#090d16" : "#ffffff") : (cadBackground === "classic" ? "#E2E8F0" : "#FFFFFF")}
                      strokeWidth={isFoundationLevel ? "7" : "1.5"}
                      strokeDasharray={isFoundationLevel ? "none" : "4,4"}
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

              {/* Pad Footings Layer (Rendered only on foundation level) */}
              {isFoundationLevel && activeLevelColumns.map((col) => {
                const gX = xGrids.find(g => g.id === col.gridXId);
                const gY = yGrids.find(g => g.id === col.gridYId);
                if (!gX || !gY) return null;

                const cx = getX(gX.coord);
                const cy = getY(gY.coord);

                // Design footing dynamically
                const footing = designFooting(
                  col,
                  beams,
                  slabs,
                  gridLines,
                  project.materials,
                  columns,
                  levels
                );
                const padWPx = (footing.width / 1000) * scaleMetersToPx;
                const padHPx = (footing.length / 1000) * scaleMetersToPx;

                const isSelected = selectedElement?.type === "column" && selectedElement.id === col.id;
                
                // Classic CAD vs Light background coloring
                const isClassic = cadBackground === "classic";
                const padColor = isClassic ? "#38bdf8" : "#2563eb"; // Cyan vs Royal Blue
                const midColor = isClassic ? "#0284c7" : "#3b82f6";
                const labelTextFill = isClassic ? "#38bdf8" : "#1e3a8a";

                // Mapping size to a unique footing type label (e.g., F-A for 1.2m, F-B for 1.5m etc.)
                let baseType = "F-A";
                if (footing.width > 1200 && footing.width <= 1500) baseType = "F-B";
                else if (footing.width > 1500) baseType = "F-C";

                return (
                  <g key={`canvas-pad-footing-${col.id}`}>
                    {/* Footing pad boundary double outlines */}
                    <rect
                      x={cx - padWPx / 2}
                      y={cy - padHPx / 2}
                      width={padWPx}
                      height={padHPx}
                      fill={isClassic ? "rgba(34, 211, 238, 0.05)" : "rgba(37, 99, 235, 0.03)"}
                      stroke={isSelected ? "#facc15" : padColor}
                      strokeWidth={isSelected ? "2.5" : "1.8"}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedElement({ type: "column", id: col.id });
                      }}
                      className="cursor-pointer transition-all"
                    />
                    <rect
                      x={cx - (padWPx / 2 - 4)}
                      y={cy - (padHPx / 2 - 4)}
                      width={padWPx - 8}
                      height={padHPx - 8}
                      fill="none"
                      stroke={isSelected ? "#fde047" : midColor}
                      strokeWidth="1"
                      strokeDasharray="3,3"
                      className="pointer-events-none"
                    />

                    {/* Red dashed reinforcement diagonal meshes inside the footing */}
                    <g opacity="0.4" className="pointer-events-none">
                      <line
                        x1={cx - padWPx / 2 + 6}
                        y1={cy - padHPx / 2 + 6}
                        x2={cx + padWPx / 2 - 6}
                        y2={cy + padHPx / 2 - 6}
                        stroke="#ef4444"
                        strokeWidth="1"
                        strokeDasharray="2,3"
                      />
                      <line
                        x1={cx + padWPx / 2 - 6}
                        y1={cy - padHPx / 2 + 6}
                        x2={cx - padWPx / 2 + 6}
                        y2={cy + padHPx / 2 - 6}
                        stroke="#ef4444"
                        strokeWidth="1"
                        strokeDasharray="2,3"
                      />
                      <rect
                        x={cx - padWPx / 3}
                        y={cy - padHPx / 3}
                        width={(padWPx * 2) / 3}
                        height={(padHPx * 2) / 3}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="0.5"
                        strokeDasharray="1,1"
                      />
                    </g>

                    {/* Dynamic Labeling */}
                    <text
                      x={cx}
                      y={cy + padHPx / 2 + 13}
                      fill={isSelected ? "#facc15" : labelTextFill}
                      fontSize="9"
                      fontWeight="bold"
                      fontFamily="monospace"
                      textAnchor="middle"
                      className="pointer-events-none select-none font-bold"
                    >
                      {baseType} ({(footing.width / 1000).toFixed(1)}m)
                    </text>
                  </g>
                );
              })}

              {/* Columns Layer (Drawn over beams) */}
               {activeLevelColumns.map((col) => {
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
              </g>
            </svg>
          </div>
        </div>
      </div>
       {/* Real-time Structural Inspector Sidebar */}
      {!canvasMaximized && (
        <div className="lg:col-span-1 flex flex-col bg-[#252526] rounded-xl border border-[#2d2d2d] p-4 overflow-auto text-[#d4d4d4] shadow-md text-xs" style={{ minHeight: "650px" }}>
        
        {/* Sidebar Tabs */}
        <div className="flex border-b border-[#3c3c3c] pb-2 mb-4 gap-0.5 overflow-x-auto select-none no-scrollbar">
          <button
            onClick={() => setSidebarTab("grid")}
            className={`flex-1 py-1 px-1 text-center font-mono font-extrabold text-[8.5px] sm:text-[9px] rounded transition-all uppercase cursor-pointer truncate ${
              sidebarTab === "grid"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Design and manage structural grid spacings"
          >
            📐 Grid
          </button>
          <button
            onClick={() => setSidebarTab("navigator")}
            className={`flex-1 py-1 px-1 text-center font-mono font-extrabold text-[8.5px] sm:text-[9px] rounded transition-all uppercase cursor-pointer truncate ${
              sidebarTab === "navigator"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Navigator for structural elements and mass delete actions"
          >
            🗂️ Nav
          </button>
          <button
            onClick={() => setSidebarTab("inspector")}
            className={`flex-1 py-1 px-1 text-center font-mono font-extrabold text-[8.5px] sm:text-[9px] rounded transition-all uppercase cursor-pointer truncate ${
              sidebarTab === "inspector"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Inspect currently selected element properties"
          >
            🔍 Inspect
          </button>
          <button
            onClick={() => setSidebarTab("levels")}
            className={`flex-1 py-1 px-1 text-center font-mono font-extrabold text-[8.5px] sm:text-[9px] rounded transition-all uppercase cursor-pointer truncate ${
              sidebarTab === "levels"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Manage building story levels and structures layout"
          >
            🏢 Stories
          </button>
          <button
            onClick={() => setSidebarTab("integrity")}
            className={`flex-1 py-1 px-1 text-center font-mono font-extrabold text-[8.5px] sm:text-[9px] rounded transition-all uppercase cursor-pointer truncate ${
              sidebarTab === "integrity"
                ? "bg-[#007acc] text-white shadow-sm font-black"
                : "bg-[#2d2d2d] text-[#aaaaaa] hover:bg-[#383838] hover:text-white"
            }`}
            title="Check BS 8110 connectivity & stray frame elements"
          >
            🛡️ Audit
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
                  if (!label) return showAlert("Input Required", "Please specify a label for the grid line.");
                  if (isNaN(coord)) return showAlert("Input Required", "Please specify a valid numeric coordinate.");
                  
                  // Check duplicate labels on the same axis
                  const duplicateLabel = gridLines.find(g => g.axis === newGridAxis && g.label === label);
                  if (duplicateLabel) return showAlert("Duplicate Error", `Grid line ${label} already exists on Axis ${newGridAxis}.`);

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
        {sidebarTab === "navigator" && (() => {
          const navColumns = navigatorShowCurrentFloorOnly ? activeLevelColumns : columns;
          const navBeams = navigatorShowCurrentFloorOnly ? activeLevelBeams : beams;
          const navSlabs = navigatorShowCurrentFloorOnly ? activeLevelSlabs : slabs;
          return (
            <div className="space-y-4 animate-fadeIn">
              {/* Scope filter switch */}
              <div className="p-2 bg-[#1b1b1b] rounded border border-[#2d2d2d] flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#aaaaaa]">Floor Scope:</span>
                <button
                  onClick={() => setNavigatorShowCurrentFloorOnly(!navigatorShowCurrentFloorOnly)}
                  className={`px-2 py-0.5 text-[9px] font-mono font-bold rounded cursor-pointer transition-colors ${
                    navigatorShowCurrentFloorOnly 
                      ? "bg-blue-600 text-white" 
                      : "bg-[#2d2d2d] text-[#aaaaaa] hover:text-white"
                  }`}
                >
                  {navigatorShowCurrentFloorOnly ? "📍 ACTIVE FLOOR ONLY" : "🌍 SHOW ALL FLOORS"}
                </button>
              </div>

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
                        showConfirm(
                          "Mass General Deletion",
                          `Are you sure you want to delete ${selectedList.length} structural components (pillars/beams/slabs) from the workspace? This action is permanent.`,
                          () => {
                            onDeleteMultipleElements(selectedList);
                            setCheckedIds({});
                          }
                        );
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
                  <span className="font-bold text-[10px] font-mono text-emerald-400">Pillar Columns ({navColumns.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      navColumns.forEach(c => { newChecks[`column:${c.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    Check All
                  </button>
                </div>
                {navColumns.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No columns in this scope.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {navColumns.map(c => {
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
                  <span className="font-bold text-[10px] font-mono text-amber-400">Support Beams ({navBeams.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      navBeams.forEach(b => { newChecks[`beam:${b.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    Check All
                  </button>
                </div>
                {navBeams.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No beams in this scope.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {navBeams.map(b => {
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
                  <span className="font-bold text-[10px] font-mono text-violet-400">Slab Panels ({navSlabs.length})</span>
                  <button
                    onClick={() => {
                      const newChecks = { ...checkedIds };
                      navSlabs.forEach(s => { newChecks[`slab:${s.id}`] = true; });
                      setCheckedIds(newChecks);
                    }}
                    className="text-[8px] font-mono text-blue-400 hover:text-blue-300 bg-[#2d2d2d] px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    Check All
                  </button>
                </div>
                {navSlabs.length === 0 ? (
                  <p className="text-[10px] text-[#666666] italic px-2 py-1">No slabs in this scope.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {navSlabs.map(s => {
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
          );
        })()}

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

                    {/* Column & Footing Overrides */}
                    <div className="space-y-2 p-2.5 bg-[#141d2e] rounded border border-blue-900/40 text-xs text-[#93c5fd]">
                      <div className="font-bold text-[#60a5fa] font-mono flex items-center justify-between border-b border-blue-950 pb-1 mb-1.5 uppercase text-[10px]">
                        <span>🔩 REINFORCEMENT & PAD OVERRIDES</span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Col Bar Size:</label>
                          <select
                            value={activeCol.customBarSize || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customBarSize: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="12">Y12 Bars</option>
                            <option value="16">Y16 Bars</option>
                            <option value="20">Y20 Bars</option>
                            <option value="25">Y25 Bars</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Col Bar Count:</label>
                          <select
                            value={activeCol.customBarCount || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customBarCount: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="4">4 Bars (Min)</option>
                            <option value="6">6 Bars</option>
                            <option value="8">8 Bars</option>
                            <option value="10">10 Bars</option>
                            <option value="12">12 Bars</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Pad Width (mm):</label>
                          <input
                            type="number"
                            placeholder="Auto"
                            value={activeCol.customFootingWidth || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customFootingWidth: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Pad Thkness (mm):</label>
                          <input
                            type="number"
                            placeholder="Auto"
                            value={activeCol.customFootingThickness || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customFootingThickness: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Pad Bar Size:</label>
                          <select
                            value={activeCol.customFootingBarSize || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customFootingBarSize: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="12">Y12 Rebar</option>
                            <option value="16">Y16 Rebar</option>
                            <option value="20">Y20 Rebar</option>
                            <option value="25">Y25 Rebar</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Pad Spacing:</label>
                          <select
                            value={activeCol.customFootingBarSpacing || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateColumn({ ...activeCol, customFootingBarSpacing: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#0f172a] text-white border border-[#334155] rounded text-[11px] focus:outline-none focus:border-blue-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="100">100mm c/c</option>
                            <option value="125">125mm c/c</option>
                            <option value="150">150mm c/c</option>
                            <option value="175">175mm c/c</option>
                            <option value="200">200mm c/c</option>
                            <option value="250">250mm c/c</option>
                          </select>
                        </div>
                      </div>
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

                    {/* Dynamic Footing pad base parameters inside Column inspector */}
                    {(() => {
                      const footing = designFooting(
                        activeCol,
                        beams,
                        slabs,
                        gridLines,
                        project.materials,
                        columns,
                        levels
                      );
                      if (!footing) return null;
                      
                      return (
                        <div className={`p-2.5 rounded border text-[10.5px] space-y-1.5 ${
                          footing.status === "PASS"
                            ? "bg-[#1e293b] border-[#3b82f6]/30 text-[#60a5fa]"
                            : "bg-[#3c1e22] border-[#ef4444]/30 text-[#f87171]"
                        }`}>
                          <div className="flex justify-between font-bold font-mono bg-blue-950/20 px-1 py-0.5 rounded">
                            <span className="font-bold flex items-center gap-1">🧱 Pad Foundation Design:</span>
                            <span className={`px-1.5 py-0.5 rounded-sm uppercase text-[9px] font-extrabold ${
                              footing.status === "PASS" ? "bg-[#3b82f6] text-white" : "bg-red-600 text-white"
                            }`}>
                              {footing.status}
                            </span>
                          </div>
                          <p className="text-[10px] leading-snug text-[#eaeaea] font-mono font-bold">
                            Soil Bearing Check: {footing.actualBearingPressure} kN/m² (SBC: {footing.safeBearingCapacity} kN/m²)
                          </p>
                          <p className="text-[9.5px] leading-snug text-[#aaaaaa]">
                            {footing.message}
                          </p>
                          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#3c3c3c]/50 text-[10px] font-mono mt-1.5">
                            <div>Dimension: <strong className="text-white">{(footing.width / 1000).toFixed(1)}m x {(footing.length / 1000).toFixed(1)}m</strong></div>
                            <div>Thickness: <strong className="text-white">{footing.thickness} mm</strong></div>
                            <div>Bars (Mesh): <strong className="text-[#facc15]">Y{footing.barSize} @ {footing.barSpacing} c/c</strong></div>
                            <div>Steel Weight: <strong className="text-white">{footing.rebarWeightKg.toFixed(1)} kg</strong></div>
                          </div>
                        </div>
                      );
                    })()}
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

                    {/* Beam Reinforcement Overrides */}
                    <div className="space-y-2 p-2.5 bg-[#291e0f] rounded border border-amber-900/40 text-xs text-[#fde047]">
                      <div className="font-bold text-[#facc15] font-mono flex items-center justify-between border-b border-amber-950 pb-1 mb-1.5 uppercase text-[10px]">
                        <span>🔩 BEAM REINFORCEMENT OVERRIDES</span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Main Bar Size:</label>
                          <select
                            value={activeBm.customMainBarSize || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateBeam({ ...activeBm, customMainBarSize: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#1c120c] text-white border border-[#451a03] rounded text-[11px] focus:outline-none focus:border-amber-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="12">Y12 Bars</option>
                            <option value="16">Y16 Bars</option>
                            <option value="20">Y20 Bars</option>
                            <option value="25">Y25 Bars</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Main Bar Count:</label>
                          <select
                            value={activeBm.customMainBarCount || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateBeam({ ...activeBm, customMainBarCount: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#1c120c] text-white border border-[#451a03] rounded text-[11px] focus:outline-none focus:border-amber-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="2">2 Bars (paired)</option>
                            <option value="3">3 Bars (tension)</option>
                            <option value="4">4 Bars (tension)</option>
                            <option value="6">6 Bars (tension)</option>
                            <option value="8">8 Bars (tension)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-amber-950">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Stirrup Size:</label>
                          <select
                            value={activeBm.customLinkSize || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateBeam({ ...activeBm, customLinkSize: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#1c120c] text-white border border-[#451a03] rounded text-[11px] focus:outline-none focus:border-amber-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="8">Y8 links</option>
                            <option value="10">Y10 links</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Stirrup Spacing:</label>
                          <select
                            value={activeBm.customLinkSpacing || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateBeam({ ...activeBm, customLinkSpacing: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#1c120c] text-white border border-[#451a03] rounded text-[11px] focus:outline-none focus:border-amber-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="100">100mm c/c</option>
                            <option value="125">125mm c/c</option>
                            <option value="150">150mm c/c</option>
                            <option value="175">175mm c/c</option>
                            <option value="200">200mm c/c</option>
                            <option value="250">250mm c/c</option>
                            <option value="300">300mm c/c</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Calculation outcomes badge */}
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

                    {/* Slab Reinforcement Overrides */}
                    <div className="space-y-2 p-2.5 bg-[#1f162e] rounded border border-purple-900/40 text-xs text-[#d8b4fe]">
                      <div className="font-bold text-[#c084fc] font-mono flex items-center justify-between border-b border-purple-95 border-b-purple-900/40 pb-1 mb-1.5 uppercase text-[10px]">
                        <span>🔩 SLAB REINFORCEMENT OVERRIDES</span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Rebar Size:</label>
                          <select
                            value={activeSl.customBarSize || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateSlab({ ...activeSl, customBarSize: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#120b22] text-white border border-[#581c87]/50 rounded text-[11px] focus:outline-none focus:border-purple-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="10">Y10 Bars</option>
                            <option value="12">Y12 Bars</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[9px] text-[#aaaaaa] mb-1 font-mono uppercase">Rebar Spacing:</label>
                          <select
                            value={activeSl.customBarSpacing || ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : parseInt(e.target.value);
                              onUpdateSlab({ ...activeSl, customBarSpacing: val });
                            }}
                            className="w-full px-1.5 py-1 bg-[#120b22] text-white border border-[#581c87]/50 rounded text-[11px] focus:outline-none focus:border-purple-500 font-mono"
                          >
                            <option value="">Auto (BS8110)</option>
                            <option value="100">100mm c/c</option>
                            <option value="125">125mm c/c</option>
                            <option value="150">150mm c/c</option>
                            <option value="175">175mm c/c</option>
                            <option value="200">200mm c/c</option>
                            <option value="250">250mm c/c</option>
                            <option value="300">300mm c/c</option>
                          </select>
                        </div>
                      </div>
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

        {/* 4. INTERACTIVES: STORIES & MULTI-STORY MANAGER TAB */}
        {sidebarTab === "levels" && (
          <div className="space-y-4 animate-fadeIn">
            {/* Quick overview of levels */}
            <div className="p-3 bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-white font-extrabold uppercase block tracking-wider">🏢 BUILDING STORIES LEVELS</span>
              </div>
              
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {levels.map((lvl) => {
                  const isActive = lvl.id === activeLevelId;
                  const floorColsCount = columns.filter(c => c.levelId === lvl.id).length;
                  const floorBeamsCount = beams.filter(b => b.levelId === lvl.id).length;
                  const floorSlabsCount = slabs.filter(s => s.levelId === lvl.id).length;

                  return (
                    <div 
                      key={lvl.id}
                      onClick={() => setActiveLevelId(lvl.id)}
                      className={`p-2.5 rounded-lg border transition-all cursor-pointer flex flex-col gap-2 ${
                        isActive
                          ? "bg-[#0c243c] border-[#007acc] text-white"
                          : "bg-[#18181b] border-[#2e2e2e] hover:border-[#444] text-[#88888b]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            value={lvl.name}
                            onChange={(e) => {
                              e.stopPropagation();
                              onUpdateLevel({ ...lvl, name: e.target.value });
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-[#121214] border border-[#2e2e2e] hover:border-[#444] focus:border-[#007acc] px-2 py-0.5 rounded font-bold font-mono text-[11px] text-white focus:outline-none w-full"
                          />
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[9px] font-mono bg-[#27272a] text-[#aaaaaa] px-1.5 py-0.5 rounded shrink-0">
                            Elev: {lvl.elevation.toFixed(1)}m
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteLevel(lvl.id);
                            }}
                            disabled={levels.length <= 1}
                            className={`p-1 rounded transition-colors shrink-0 ${
                              levels.length <= 1 
                                ? "text-[#555] bg-transparent cursor-not-allowed" 
                                : "text-red-400 hover:text-white bg-red-950/20 hover:bg-red-900/60"
                            }`}
                            title={levels.length <= 1 ? "Cannot delete the last remaining story." : "Delete this story and all its elements"}
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono gap-1.5">
                        <div className="flex items-center gap-1">
                          <span className="text-[#888888]">Height:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="1.0"
                            value={lvl.height}
                            onChange={(e) => {
                              e.stopPropagation();
                              const val = parseFloat(e.target.value);
                              onUpdateLevel({ ...lvl, height: isNaN(val) ? 3.0 : val });
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-[#121214] border border-[#2e2e2e] hover:border-[#444] focus:border-[#007acc] px-1.5 py-0.5 rounded font-mono text-[10px] text-white focus:outline-none w-14"
                          />
                          <span className="text-[#888888]">m</span>
                        </div>
                        <div className="flex gap-1.5 text-[#aaaaaa]/70 shrink-0">
                          <span title="Support pillars">col: <strong>{floorColsCount}</strong></span>
                          <span title="Concrete beams">bm: <strong>{floorBeamsCount}</strong></span>
                          <span title="Subfloor panels">slab: <strong>{floorSlabsCount}</strong></span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Create structural story / floor space */}
            <div className="p-3 bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg space-y-2.5">
              <span className="font-mono text-[10px] text-white font-extrabold uppercase block tracking-wider">➕ ADD NEW STORY LEVEL</span>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Story Title / Floor Name</label>
                  <input
                    type="text"
                    value={newLvlName}
                    onChange={(e) => setNewLvlName(e.target.value)}
                    placeholder="e.g. Third Floor, Penthouse"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded p-1.5 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888]">Story Height (meters)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1.0"
                    value={newLvlHeight}
                    onChange={(e) => setNewLvlHeight(e.target.value)}
                    placeholder="3.0"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded p-1.5 text-xs text-white outline-none font-mono focus:border-[#007acc]"
                  />
                </div>
                <button
                  onClick={() => {
                    const heightVal = parseFloat(newLvlHeight) || 3.0;
                    const finalName = newLvlName.trim() || `Story Level ${levels.length + 1}`;
                    onAddLevel(finalName, heightVal);
                    setNewLvlName("");
                  }}
                  className="w-full py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-mono font-black rounded uppercase tracking-wider shadow-md space-x-1 border border-blue-500/50 cursor-pointer flex justify-center items-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert Story Level</span>
                </button>
              </div>
            </div>

            {/* Layout duplicator sync wizard */}
            <div className="p-3 bg-[#1e1e1e] border border-[#3c3c3c] rounded-lg space-y-2.5">
              <span className="font-mono text-[10px] text-white font-extrabold uppercase block tracking-wider">🔄 COPY / SYNC GA LAYOUT BETWEEN FLOORS</span>
              <p className="text-[9.5px] text-[#88888b] leading-tight font-mono">
                Speed up design of symmetrical multi-story frames! Overestimate or duplicate column/beam frameworks from one floor to another instantly.
              </p>

              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888] mb-0.5">1. COPY SOURCE FLOOR</label>
                  <select
                    id="copy_source_lvl"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded p-1.5 text-xs text-white outline-none font-mono cursor-pointer"
                  >
                    {levels.map(l => (
                      <option key={`src_${l.id}`} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[8px] uppercase font-mono font-bold text-[#888888] mb-0.5">2. DESTINATION TARGET FLOOR</label>
                  <select
                    id="copy_dest_lvl"
                    className="w-full bg-[#1b1b1b] border border-[#3c3c3c] rounded p-1.5 text-xs text-white outline-none font-mono cursor-pointer"
                  >
                    {levels.map(l => (
                      <option key={`dest_${l.id}`} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => {
                    const srcSelect = document.getElementById("copy_source_lvl") as HTMLSelectElement | null;
                    const destSelect = document.getElementById("copy_dest_lvl") as HTMLSelectElement | null;
                    if (srcSelect && destSelect) {
                      const srcVal = srcSelect.value;
                      const destVal = destSelect.value;
                      if (srcVal === destVal) {
                        showAlert("Cloning Blocked", "Error: Source floor and destination target floor must be different.");
                        return;
                      }
                      showConfirm(
                        "Clone Story Layout",
                        `Are you sure you want to clone structural elements from ${levels.find(l => l.id === srcVal)?.name || "source story"} to ${levels.find(l => l.id === destVal)?.name || "target story"}? This will overwrite or add to existing columns, beams, and slabs on the destination floor.`,
                        () => {
                          onCopyLevelElements(srcVal, destVal);
                        }
                      );
                    }
                  }}
                  className="w-full py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-mono font-black rounded uppercase tracking-wider shadow-md active:scale-[98.5%] transition-all cursor-pointer flex justify-center items-center gap-1.5 animate-pulse"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Execute Frame Clone</span>
                </button>
              </div>
            </div>

            {/* Quick AutoCAD GA Importer helper */}
            <div className="p-3 bg-[#1e1e1e] border border-dashed border-[#555]/30 rounded-lg space-y-1.5">
              <span className="font-mono text-[9px] text-[#ffb800]/90 font-bold uppercase block">CAD GA Auto Import Assistant</span>
              <p className="text-[9.5px] text-[#88888b] leading-tight font-mono">
                Have an existing General Arrangement (GA) drawn in AutoCAD or ProtaStructure? Export it to standard text-based DXF and load it using the main toolbar.
              </p>
              <button
                onClick={() => setDxfImportActive(true)}
                className="w-full py-1.5 bg-[#2d2d2d] hover:bg-[#383838] border border-[#3c3c3c] text-white text-[10px] font-mono rounded cursor-pointer transition-colors"
              >
                📂 Open DXF Import Wizard
              </button>
            </div>
          </div>
        )}

        {sidebarTab === "integrity" && (
          <div className="space-y-4 animate-fadeIn">
            <IntegrityAuditor
              project={project}
              activeLevelId={activeLevelId}
              setActiveLevelId={setActiveLevelId}
              selectedElement={selectedElement}
              setSelectedElement={setSelectedElement}
              showAlert={showAlert}
            />
          </div>
        )}
      </div>
      )}
    </div>
  );
}
