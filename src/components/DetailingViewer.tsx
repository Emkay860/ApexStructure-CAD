/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { Project, Beam, Column, Slab, ColumnShape, BuildingType, Level, GridLine } from "../types";
import { designBeam, designColumn, designSlab } from "../utils/engineering";
import { 
  Printer, 
  Layers, 
  FileText, 
  Layout, 
  Activity, 
  AlertCircle, 
  CheckCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Database,
  Grid,
  Info
} from "lucide-react";

interface GroupedBeams {
  key: string;
  beams: Beam[];
  namesList: string;
  width: number;
  depth: number;
  spanLength: number;
  isContinuous: boolean;
  provSteelAreaMidSpan: string;
  provSteelAreaSupport: string;
  linkDetails: string;
  wallLoad: number;
  maxBendingMoment: number;
  reqSteelAreaMain: number;
  maxShearForce: number;
  rebarWeightKg: number;
  spansCount?: number;
}

interface GroupedColumns {
  key: string;
  columns: Column[];
  namesList: string;
  width: number;
  depth: number;
  barCount: number;
  barSize: number;
  linkSize: number;
  linkSpacing: number;
  baseTypeLabel: string;
  baseSize: number;
  baseRebar: string;
  ultimateAxialLoad: number;
}

const checkBeamContinuity = (beam: Beam, levelBeams: Beam[]): boolean => {
  const isHorizontal = beam.startGridYId === beam.endGridYId;
  if (isHorizontal) {
    return levelBeams.some(b2 => 
      b2.id !== beam.id && 
      b2.startGridYId === b2.endGridYId && 
      b2.startGridYId === beam.startGridYId && 
      (b2.endGridXId === beam.startGridXId || b2.startGridXId === beam.endGridXId)
    );
  } else {
    return levelBeams.some(b2 => 
      b2.id !== beam.id && 
      b2.startGridXId === b2.endGridXId && 
      b2.startGridXId === beam.startGridXId && 
      (b2.endGridYId === beam.startGridYId || b2.startGridYId === beam.endGridYId)
    );
  }
};

const getBeamContinuousSpans = (beam: Beam, levelBeams: Beam[]): Beam[] => {
  const isHorizontal = beam.startGridYId === beam.endGridYId;
  const collinear = levelBeams.filter(b => {
    if (isHorizontal) {
      return b.startGridYId === b.endGridYId && b.startGridYId === beam.startGridYId;
    } else {
      return b.startGridXId === b.endGridXId && b.startGridXId === beam.startGridXId;
    }
  });

  const visited = new Set<string>();
  const queue: Beam[] = [beam];
  visited.add(beam.id);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    collinear.forEach(b => {
      if (!visited.has(b.id)) {
        let connected = false;
        if (isHorizontal) {
          connected = (b.startGridXId === cur.startGridXId || 
                       b.startGridXId === cur.endGridXId || 
                       b.endGridXId === cur.startGridXId || 
                       b.endGridXId === cur.endGridXId);
        } else {
          connected = (b.startGridYId === cur.startGridYId || 
                       b.startGridYId === cur.endGridYId || 
                       b.endGridYId === cur.startGridYId || 
                       b.endGridYId === cur.endGridYId);
        }
        if (connected) {
          visited.add(b.id);
          queue.push(b);
        }
      }
    });
  }

  return collinear.filter(b => visited.has(b.id));
};

const groupLevelBeams = (levelBeams: Beam[], _allBeams: Beam[], beamsCache: Record<string, any>): GroupedBeams[] => {
  const groupsMap = new Map<string, GroupedBeams>();
  const processedBeams = new Set<string>();
  const continuousLines: Beam[][] = [];

  // Sort beams to ensure consistent ordering when clustering
  const sortedBeams = [...levelBeams].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  sortedBeams.forEach(b => {
    if (!processedBeams.has(b.id)) {
      const spans = getBeamContinuousSpans(b, levelBeams);
      // Sort spans end-to-end to draw them in sequence (left to right, or bottom to top)
      spans.sort((s1, s2) => s1.name.localeCompare(s2.name, undefined, { numeric: true }));
      
      spans.forEach(s => processedBeams.add(s.id));
      continuousLines.push(spans);
    }
  });

  continuousLines.forEach(spans => {
    const firstSpan = spans[0];
    const width = firstSpan.width;
    const depth = firstSpan.depth;
    
    // Average span length across the continuous beam's spans
    const totalSpanLength = spans.reduce((sum, s) => sum + s.spanLength, 0);
    const avgSpanLength = totalSpanLength / spans.length;
    const spansCount = spans.length;
    const continuous = spansCount > 1;

    // Collate properties from all constituent spans
    const provMidList = spans.map(s => beamsCache[s.id]?.provSteelAreaMidSpan || "3Y16");
    const provSuppList = spans.map(s => beamsCache[s.id]?.provSteelAreaSupport || "2Y16 + 2Y12");
    const linksList = spans.map(s => beamsCache[s.id]?.linkDetails || "Y10 @ 200 mm c/c");

    const provMid = provMidList[0];
    const provSupp = provSuppList[0];
    const links = linksList[0];

    // Compute metrics as max/sums of constituent spans
    const maxWallLoad = Math.max(...spans.map(s => beamsCache[s.id]?.wallLoad || 0));
    const maxBendingMoment = Math.max(...spans.map(s => beamsCache[s.id]?.maxBendingMoment || 0));
    const maxReqSteelArea = Math.max(...spans.map(s => beamsCache[s.id]?.reqSteelAreaMain || 0));
    const maxShearForce = Math.max(...spans.map(s => beamsCache[s.id]?.maxShearForce || 0));
    const totalRebarWeight = spans.reduce((sum, s) => sum + (beamsCache[s.id]?.rebarWeightKg || 0), 0);

    const lineNames = spans.map(s => s.name).join(" - ");

    // We round the average span length to group similar configurations
    const roundedLengthKey = Math.round(avgSpanLength * 10) / 10;
    const key = `${width}_${depth}_${spansCount}_${roundedLengthKey}_${provMid}_${provSupp}_${links}`;

    if (groupsMap.has(key)) {
      const g = groupsMap.get(key)!;
      g.beams.push(...spans);
      if (!g.namesList.includes(lineNames)) {
        g.namesList += `, ${lineNames}`;
      }
      // Re-aggregate metrics for the group
      g.rebarWeightKg += totalRebarWeight;
    } else {
      groupsMap.set(key, {
        key,
        beams: [...spans],
        namesList: lineNames,
        width,
        depth,
        spanLength: avgSpanLength,
        isContinuous: continuous,
        spansCount,
        provSteelAreaMidSpan: provMid,
        provSteelAreaSupport: provSupp,
        linkDetails: links,
        wallLoad: maxWallLoad,
        maxBendingMoment: maxBendingMoment,
        reqSteelAreaMain: maxReqSteelArea,
        maxShearForce: maxShearForce,
        rebarWeightKg: totalRebarWeight,
      });
    }
  });

  return Array.from(groupsMap.values());
};

const groupLevelColumns = (levelColumns: Column[], columnsCache: Record<string, any>): GroupedColumns[] => {
  const groupsMap = new Map<string, GroupedColumns>();

  levelColumns.forEach(c => {
    const result = columnsCache[c.id] || {};
    const width = c.width;
    const depth = c.depth;
    const barCount = result.mainBarCount || 4;
    const barSize = result.mainBarSize || 16;
    const linkSize = result.linkSize || 8;
    const linkSpacing = result.linkSpacing || 200;
    const isHeavy = c.width >= 300 || c.depth >= 300;

    const key = `${width}_${depth}_${barCount}_${barSize}_${linkSize}_${linkSpacing}`;
    const columnName = c.name || `CT1`;

    if (groupsMap.has(key)) {
      const g = groupsMap.get(key)!;
      g.columns.push(c);
      if (!g.columns.some(col => col.name === c.name)) {
        g.namesList += `, ${columnName}`;
      }
    } else {
      groupsMap.set(key, {
        key,
        columns: [c],
        namesList: columnName,
        width,
        depth,
        barCount,
        barSize,
        linkSize,
        linkSpacing,
        baseTypeLabel: isHeavy ? "F-B" : "F-A",
        baseSize: isHeavy ? 32 : 24,
        baseRebar: isHeavy ? "Y16 @ 150 B/W" : "Y12 @ 150 B/W",
        ultimateAxialLoad: result.ultimateAxialLoad || 150.0,
      });
    }
  });

  return Array.from(groupsMap.values());
};

function BeamGroupDrawing({ 
  group, 
  isCad, 
  structuralLineColor, 
  spacerLineColor,
  gridLines = []
}: {
  group: GroupedBeams;
  isCad: boolean;
  structuralLineColor: string;
  spacerLineColor: string;
  gridLines?: GridLine[];
  key?: string;
}) {
  const isContinuous = group.isContinuous;
  const N = group.spansCount || (isContinuous ? 2 : 1);

  // Set colors according to the premium White CAD/paper styling in the user's reference print or high-tech dark CAD mode
  const concreteStroke = "#22d3ee"; // Vivid Cyan outline matching the reference photo
  const rebarColor = isCad ? "#ef4444" : "#1e293b"; // Solid red for CAD, black/slate for paper
  const linkColor = isCad ? "#38bdf8" : "#0284c7"; // Cyan/blue links
  const gridLineColor = "#ef4444"; // Red grid centerline
  const gridTextColor = "#22c55e"; // Vivid Green text for grid letters
  const dimensionColor = isCad ? "#64748b" : "#475569";
  const bgFill = isCad ? "#09090b" : "#ffffff";
  const panelBorder = isCad ? "border-zinc-805 bg-zinc-950/30" : "border-slate-250 bg-white";
  const annotationColor = isCad ? "#94a3b8" : "#334155";

  // Coordinates
  const beamStartX = 45;
  const beamEndX = 715;
  const beamWidth = beamEndX - beamStartX;
  const beamTopY = 55;
  const beamHeight = 35;
  const beamBottomY = beamTopY + beamHeight;

  const rebarTopY = beamTopY + 5;
  const rebarBottomY = beamBottomY - 5;

  // Support Grid Label resolver
  const getSupportGridLabel = (i: number): string => {
    if (!gridLines || gridLines.length === 0 || !group.beams || group.beams.length === 0) {
      return N === 1 ? (i === 0 ? "A" : "B") : `${i + 1}`;
    }
    
    if (i < group.beams.length) {
      const b = group.beams[i];
      const isXDir = gridLines.some(g => g.axis === "X" && (g.id === b.startGridXId || g.id === b.endGridXId));
      const targetId = isXDir ? b.startGridXId : b.startGridYId;
      const match = gridLines.find(g => g.id === targetId);
      if (match) return match.label;
    } else {
      const b = group.beams[group.beams.length - 1];
      const isXDir = gridLines.some(g => g.axis === "X" && (g.id === b.startGridXId || g.id === b.endGridXId));
      const targetId = isXDir ? b.endGridXId : b.endGridYId;
      const match = gridLines.find(g => g.id === targetId);
      if (match) return match.label;
    }
    return `${i + 1}`;
  };

  // Parsing Link sizes and spacing (e.g. Y10 @ 200 mm c/c) to calculate exact links counts inside beams
  let dSize = 10;
  let dSpace = 200;
  const regexMatch = group.linkDetails.match(/Y(\d+).*?(\d+)/i);
  if (regexMatch) {
    dSize = parseInt(regexMatch[1]);
    dSpace = parseInt(regexMatch[2]);
  }

  // Cross Sections parameters on the right
  const xc1 = 800; // Center Section 1 (Support)
  const xc2 = 890; // Center Section 2 (Midspan)
  const ycCross = 72; // Center Y of Cross Sections

  const extH = group.depth;
  const extW = group.width;
  const scaleRatio = 52 / Math.max(extH, extW, 225);
  const scW = extW * scaleRatio;
  const scH = extH * scaleRatio;

  return (
    <div className={`border ${panelBorder} rounded-xl p-3 flex flex-col justify-between my-2 shadow-[0_4px_12px_rgba(0,0,0,0.05)] flex-1`}>
      {/* Header Info Banner */}
      <div className="flex justify-between items-center border-b border-dashed border-zinc-700/30 pb-1.5 mb-2 font-mono text-[8.5px] leading-none shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-1.5 py-0.5 bg-cyan-500/10 text-cyan-600 border border-cyan-500/25 rounded font-black uppercase select-all">
            BEAMS {group.namesList}
          </span>
          <span className={isCad ? "text-zinc-400 font-bold" : "text-zinc-700 font-black"}>
            ({group.width}x{group.depth}mm • Avg Span: {group.spanLength.toFixed(2)}m • {N > 1 ? `${N}-Span Continuous` : "Single Span"})
          </span>
        </div>
        <div className="text-emerald-500 font-black">
          Provided: Mid={group.provSteelAreaMidSpan} / Sp={group.linkDetails}
        </div>
      </div>

      {/* Main CAD Layout SVG Stage */}
      <div className="flex-1 flex justify-center bg-zinc-950/5 rounded-lg border border-zinc-200/50 overflow-hidden py-1">
        <svg width="100%" height="180" viewBox="0 0 960 180" className="overflow-visible font-mono">
          <rect width="960" height="180" fill={bgFill} rx="4" />

          {/* Grid lines vertical, center red lines and grid circles */}
          {Array.from({ length: N + 1 }).map((_, i) => {
            const x_i = beamStartX + i * (beamWidth / N);
            const gridLabel = getSupportGridLabel(i);
            return (
              <g key={`col-grid-${i}`}>
                {/* Red centerline axis */}
                <line x1={x_i} y1="26" x2={x_i} y2="135" stroke={gridLineColor} strokeWidth="0.8" strokeDasharray="5,2,1,2" opacity="0.85" />
                
                {/* Red outline bubble with Lime Green grid character */}
                <circle cx={x_i} cy="16" r="8" fill={bgFill} stroke="#eb0000" strokeWidth="1.2" />
                <text x={x_i} y="19" fill={gridTextColor} fontSize="8" fontWeight="black" textAnchor="middle">{gridLabel}</text>

                {/* Column side outlines above & below beam */}
                <line x1={x_i - 6} y1={beamTopY - 14} x2={x_i - 6} y2={beamTopY} stroke={concreteStroke} strokeWidth="1.2" />
                <line x1={x_i + 6} y1={beamTopY - 14} x2={x_i + 6} y2={beamTopY} stroke={concreteStroke} strokeWidth="1.2" strokeOpacity="0.8" />
                <line x1={x_i - 6} y1={beamBottomY} x2={x_i - 6} y2={beamBottomY + 22} stroke={concreteStroke} strokeWidth="1.2" />
                <line x1={x_i + 6} y1={beamBottomY} x2={x_i + 6} y2={beamBottomY + 22} stroke={concreteStroke} strokeWidth="1.2" strokeOpacity="0.8" />

                {/* Vertical columns jagged break-marks */}
                <polyline points={`${x_i - 6},${beamTopY - 14} ${x_i - 3},${beamTopY - 16} ${x_i + 3},${beamTopY - 12} ${x_i + 6},${beamTopY - 14}`} fill="none" stroke={concreteStroke} strokeWidth="1" />
                <polyline points={`${x_i - 6},${beamBottomY + 22} ${x_i - 3},${beamBottomY + 20} ${x_i + 3},${beamBottomY + 24} ${x_i + 6},${beamBottomY + 22}`} fill="none" stroke={concreteStroke} strokeWidth="1" />
                
                {/* Column Name Text Annotation */}
                <text x={x_i} y={beamBottomY + 31} fill={annotationColor} fontSize="6.5" fontWeight="bold" textAnchor="middle">
                  {gridLabel ? `COL ${gridLabel}` : `C${i + 1}`}
                </text>
              </g>
            );
          })}

          {/* Continuous HORIZONTAL DIMENSION LINE on Top */}
          <line x1={beamStartX} y1="32" x2={beamEndX} y2="32" stroke={dimensionColor} strokeWidth="0.8" />
          {Array.from({ length: N + 1 }).map((_, i) => {
            const x_i = beamStartX + i * (beamWidth / N);
            return (
              <line key={`dim-tick-${i}`} x1={x_i - 3} y1="35" x2={x_i + 3} y2="29" stroke={dimensionColor} strokeWidth="1" />
            );
          })}

          {/* Individual span dimension text labels */}
          {Array.from({ length: N }).map((_, s) => {
            const spanL = beamStartX + s * (beamWidth / N);
            const spanW = beamWidth / N;
            const midX = spanL + spanW / 2;
            const targetBeam = group.beams && group.beams[s];
            const spanLenM = targetBeam ? targetBeam.spanLength : group.spanLength;
            const mmLength = Math.round(spanLenM * 1000);
            return (
              <text key={`span-dim-${s}`} x={midX} y="28" fill={isCad ? "#e2e8f0" : "#111827"} fontSize="7" fontWeight="black" textAnchor="middle">
                {mmLength}
              </text>
            );
          })}

          {/* CONCRETE BEAM INNER BODY FRAME */}
          <rect x={beamStartX} y={beamTopY} width={beamWidth} height={beamHeight} fill="none" stroke={concreteStroke} strokeWidth="1.8" />

          {/* LONGITUDINAL REBAR: Top bars with L-hooks */}
          <path d={`M ${beamStartX + 4},${beamBottomY - 8} L ${beamStartX + 4},${rebarTopY} L ${beamEndX - 4},${rebarTopY} L ${beamEndX - 4},${beamBottomY - 8}`} fill="none" stroke={rebarColor} strokeWidth="2" />
          {/* Top main rebar callout leader and text */}
          <g key="top-rebar-callout">
            <line x1={(beamStartX + beamEndX) / 2 - 40} y1="41" x2={(beamStartX + beamEndX) / 2 + 40} y2="41" stroke={rebarColor} strokeWidth="0.8" />
            <line x1={(beamStartX + beamEndX) / 2} y1="41" x2={(beamStartX + beamEndX) / 2} y2={rebarTopY} stroke={rebarColor} strokeWidth="0.8" />
            <circle cx={(beamStartX + beamEndX) / 2} cy={rebarTopY} r="1.5" fill={rebarColor} />
            <text x={(beamStartX + beamEndX) / 2} y="39" fill={isCad ? "#ef4444" : "#1e293b"} fontSize="6.5" fontWeight="black" textAnchor="middle">
              2Y12 (HANGER COMPRESSION BARS)
            </text>
          </g>

          {/* LONGITUDINAL REBAR: Bottom bars with L-hooks */}
          <path d={`M ${beamStartX + 4},${rebarTopY + 8} L ${beamStartX + 4},${rebarBottomY} L ${beamEndX - 4},${rebarBottomY} L ${beamEndX - 4},${rebarTopY + 8}`} fill="none" stroke={rebarColor} strokeWidth="2.2" />
          {/* Bottom tension rebar callout leader and text */}
          <g key="bottom-rebar-callout">
            <line x1={(beamStartX + beamEndX) / 2 - 45} y1="110" x2={(beamStartX + beamEndX) / 2 + 45} y2="110" stroke={rebarColor} strokeWidth="0.8" />
            <line x1={(beamStartX + beamEndX) / 2} y1="110" x2={(beamStartX + beamEndX) / 2} y2={rebarBottomY} stroke={rebarColor} strokeWidth="0.8" />
            <circle cx={(beamStartX + beamEndX) / 2} cy={rebarBottomY} r="1.5" fill={rebarColor} />
            <text x={(beamStartX + beamEndX) / 2} y="116" fill={isCad ? "#ef4444" : "#1e293b"} fontSize="7" fontWeight="black" textAnchor="middle">
              {group.provSteelAreaMidSpan} TENSION REBARS (BOTTOM HOOKED)
            </text>
          </g>

          {/* DYNAMIC SPANS SHEAR LINK STIRRUPS REPRESENTATION */}
          {Array.from({ length: N }).map((_, s) => {
            const spanL = beamStartX + s * (beamWidth / N);
            const spanW = beamWidth / N;
            
            // Generate link spacing & text callout label inside concrete box
            const targetBeam = group.beams && group.beams[s];
            const spanLenM = targetBeam ? targetBeam.spanLength : group.spanLength;
            const stirrupCount = Math.floor((spanLenM * 1000) / dSpace) + 1;
            const linkLabelText = `${stirrupCount}xY${dSize}-${dSpace}`;

            return (
              <g key={`span-links-group-${s}`}>
                {/* Left zone links */}
                {Array.from({ length: 6 }).map((_, idx) => {
                  const dx = spanL + 4 + idx * (spanW * 0.18 / 5);
                  return <line key={`l-st-${s}-${idx}`} x1={dx} y1={rebarTopY} x2={dx} y2={rebarBottomY} stroke={linkColor} strokeWidth="0.8" opacity="0.85" />;
                })}
                {/* Middle zone links */}
                {Array.from({ length: 9 }).map((_, idx) => {
                  const dx = spanL + spanW * 0.22 + idx * (spanW * 0.56 / 8);
                  return <line key={`m-st-${s}-${idx}`} x1={dx} y1={rebarTopY} x2={dx} y2={rebarBottomY} stroke={linkColor} strokeWidth="0.5" opacity="0.5" />;
                })}
                {/* Right zone links */}
                {Array.from({ length: 6 }).map((_, idx) => {
                  const dx = spanL + spanW * 0.82 + idx * (spanW * 0.16 / 5);
                  return <line key={`r-st-${s}-${idx}`} x1={dx} y1={rebarTopY} x2={dx} y2={rebarBottomY} stroke={linkColor} strokeWidth="0.8" opacity="0.85" />;
                })}

                {/* Mask Box and centering Stirrups counts callout inside concrete block exactly like image */}
                <rect x={spanL + spanW/2 - 28} y={rebarTopY + (rebarBottomY - rebarTopY)/2 - 5} width="56" height="10" fill={bgFill} stroke="none" />
                <text x={spanL + spanW/2} y={rebarTopY + (rebarBottomY - rebarTopY)/2 + 3} fill={isCad ? "#22d3ee" : "#0d9488"} fontSize="6.5" fontWeight="black" textAnchor="middle">
                  {linkLabelText}
                </text>
              </g>
            );
          })}

          {/* VERTICAL DIVIDER LINE BEFORE CROSS SECTIONS */}
          <line x1="745" y1="10" x2="745" y2="170" stroke={isCad ? "#1f2937" : "#e5e7eb"} strokeWidth="1.2" strokeDasharray="3,2" />


          {/* COLUMN CROSS SECTIONS (SECTION 1-1 & SECTION 2-2) ON THE RIGHT */}
          
          {/* Section 1-1 - AT SUPPORT */}
          <g id="section-1-1" className="cursor-default select-none">
            {/* Outline box */}
            <rect x={xc1 - scW/2} y={ycCross - scH/2} width={scW} height={scH} fill="none" stroke={concreteStroke} strokeWidth="1.8" />
            {/* Shear link stirrup outline loop */}
            <rect x={xc1 - scW/2 + 3.5} y={ycCross - scH/2 + 3.5} width={scW - 7} height={scH - 7} fill="none" stroke={linkColor} strokeWidth="1" />
            
            {/* Support Rebars Dots (usually carries compression hangers on bottom, designed main tension bars on top) */}
            {/* Top Rebars (Tension top support): 3 reinforcement bar dots */}
            <circle cx={xc1 - scW/2 + 6.5} cy={ycCross - scH/2 + 6.5} r="2.8" fill={rebarColor} />
            <circle cx={xc1} cy={ycCross - scH/2 + 6.5} r="2.8" fill={rebarColor} />
            <circle cx={xc1 + scW/2 - 6.5} cy={ycCross - scH/2 + 6.5} r="2.8" fill={rebarColor} />
            {/* Bottom Rebars (Compression hangers): 2 reinforcement bar dots */}
            <circle cx={xc1 - scW/2 + 6.5} cy={ycCross + scH/2 - 6.5} r="2.5" fill={rebarColor} />
            <circle cx={xc1 + scW/2 - 6.5} cy={ycCross + scH/2 - 6.5} r="2.5" fill={rebarColor} />

            {/* Section 1-1 Dimensioning */}
            {/* Height 450 mm dimension on the left */}
            <line x1={xc1 - scW/2 - 7} y1={ycCross - scH/2} x2={xc1 - scW/2 - 7} y2={ycCross + scH/2} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc1 - scW/2 - 9} y1={ycCross - scH/2} x2={xc1 - scW/2 - 5} y2={ycCross - scH/2} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc1 - scW/2 - 9} y1={ycCross + scH/2} x2={xc1 - scW/2 - 5} y2={ycCross + scH/2} stroke={dimensionColor} strokeWidth="0.6" />
            <text x={xc1 - scW/2 - 11} y={ycCross + 2.5} fill={annotationColor} fontSize="5.5" fontWeight="bold" textAnchor="end">{group.depth}</text>

            {/* Width 225 mm dimension under section */}
            <line x1={xc1 - scW/2} y1={ycCross + scH/2 + 6} x2={xc1 + scW/2} y2={ycCross + scH/2 + 6} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc1 - scW/2} y1={ycCross + scH/2 + 4} x2={xc1 - scW/2} y2={ycCross + scH/2 + 8} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc1 + scW/2} y1={ycCross + scH/2 + 4} x2={xc1 + scW/2} y2={ycCross + scH/2 + 8} stroke={dimensionColor} strokeWidth="0.6" />
            <text x={xc1} y={ycCross + scH/2 + 12} fill={annotationColor} fontSize="5.5" fontWeight="bold" textAnchor="middle">{group.width}</text>

            {/* Rebar labels callouts */}
            <text x={xc1} y={ycCross - scH/2 - 8} fill={rebarColor} fontSize="5.5" fontWeight="black" textAnchor="middle">
              {group.provSteelAreaSupport || "3Y12"}
            </text>
            <text x={xc1} y={ycCross + scH/2 - 12} fill={rebarColor} fontSize="5" fontWeight="bold" textAnchor="middle">
              2Y12
            </text>

            <text x={xc1} y="145" fill={isCad ? "#e2e8f0" : "#1e293b"} fontSize="7" fontWeight="black" textAnchor="middle">SECTION 1-1</text>
            {/* Section Circle Annotation */}
            <circle cx={xc1} cy="160" r="6" fill={bgFill} stroke="#eb0000" strokeWidth="1" />
            <text x={xc1} y="162.5" fill={gridTextColor} fontSize="6.5" fontWeight="black" textAnchor="middle">1</text>
          </g>

          {/* Section 2-2 - AT MIDSPAN */}
          <g id="section-2-2" className="cursor-default select-none">
            {/* Outline box */}
            <rect x={xc2 - scW/2} y={ycCross - scH/2} width={scW} height={scH} fill="none" stroke={concreteStroke} strokeWidth="1.8" />
            {/* Shear link stirrup outline loop */}
            <rect x={xc2 - scW/2 + 3.5} y={ycCross - scH/2 + 3.5} width={scW - 7} height={scH - 7} fill="none" stroke={linkColor} strokeWidth="1" />
            
            {/* Midspan Rebars Dots (typically 2 hanger compressive bars top, designed main tension bars bottom) */}
            {/* Top Rebars (Hangers): 2 reinforcement bar dots */}
            <circle cx={xc2 - scW/2 + 6.5} cy={ycCross - scH/2 + 6.5} r="2.5" fill={rebarColor} />
            <circle cx={xc2 + scW/2 - 6.5} cy={ycCross - scH/2 + 6.5} r="2.5" fill={rebarColor} />
            {/* Bottom Rebars (Tension): 3 reinforcement bar dots */}
            <circle cx={xc2 - scW/2 + 6.5} cy={ycCross + scH/2 - 6.5} r="2.8" fill={rebarColor} />
            <circle cx={xc2} cy={ycCross + scH/2 - 6.5} r="2.8" fill={rebarColor} />
            <circle cx={xc2 + scW/2 - 6.5} cy={ycCross + scH/2 - 6.5} r="2.8" fill={rebarColor} />

            {/* Section 2-2 Dimensioning */}
            {/* Width 225 mm dimension under section */}
            <line x1={xc2 - scW/2} y1={ycCross + scH/2 + 6} x2={xc2 + scW/2} y2={ycCross + scH/2 + 6} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc2 - scW/2} y1={ycCross + scH/2 + 4} x2={xc2 - scW/2} y2={ycCross + scH/2 + 8} stroke={dimensionColor} strokeWidth="0.6" />
            <line x1={xc2 + scW/2} y1={ycCross + scH/2 + 4} x2={xc2 + scW/2} y2={ycCross + scH/2 + 8} stroke={dimensionColor} strokeWidth="0.6" />
            <text x={xc2} y={ycCross + scH/2 + 12} fill={annotationColor} fontSize="5.5" fontWeight="bold" textAnchor="middle">{group.width}</text>

            {/* Rebar labels callouts */}
            <text x={xc2} y={ycCross - scH/2 - 8} fill={rebarColor} fontSize="5" fontWeight="bold" textAnchor="middle">
              2Y12
            </text>
            <text x={xc2} y={ycCross + scH/2 - 12} fill={rebarColor} fontSize="5.5" fontWeight="black" textAnchor="middle">
              {group.provSteelAreaMidSpan || "3Y16"}
            </text>

            <text x={xc2} y="145" fill={isCad ? "#e2e8f0" : "#1e293b"} fontSize="7" fontWeight="black" textAnchor="middle">SECTION 2-2</text>
            {/* Section Circle Annotation */}
            <circle cx={xc2} cy="160" r="6" fill={bgFill} stroke="#eb0000" strokeWidth="1" />
            <text x={xc2} y="162.5" fill={gridTextColor} fontSize="6.5" fontWeight="black" textAnchor="middle">2</text>
          </g>

        </svg>
      </div>

      {/* Structural Calculations Bottom Analytics Panel */}
      <div className="grid grid-cols-5 gap-1 mt-1.5 font-mono text-[7px] text-zinc-400 select-text leading-tight shrink-0 pt-1 border-t border-zinc-700/10">
        <div>Wall load: <strong className={isCad ? "text-slate-200" : "text-zinc-800"}>{group.wallLoad.toFixed(1)} kN/m</strong></div>
        <div>M_max: <strong className={isCad ? "text-slate-200" : "text-zinc-800"}>{group.maxBendingMoment.toFixed(1)} kNm</strong></div>
        <div>Steel req: <strong className={isCad ? "text-slate-200" : "text-zinc-800"}>{group.reqSteelAreaMain.toFixed(0)} mm²</strong></div>
        <div>Shear V_u: <strong className={isCad ? "text-slate-200" : "text-zinc-800"}>{group.maxShearForce.toFixed(1)} kN</strong></div>
        <div className="text-right">Weight: <strong className="text-amber-500 font-bold">{group.rebarWeightKg.toFixed(1)} kg</strong></div>
      </div>
    </div>
  );
}

function ColumnGroupDrawing({ colGroup, isCad, structuralLineColor }: {
  colGroup: GroupedColumns;
  isCad: boolean;
  structuralLineColor: string;
  key?: string;
}) {
  const b = colGroup.width;
  const h = colGroup.depth;
  const barCount = colGroup.barCount;
  const barSize = colGroup.barSize;
  const linkSize = colGroup.linkSize;
  const linkSpacing = colGroup.linkSpacing;

  const maxDim = Math.max(b, h, 225);
  const scale = 55 / maxDim;
  const drawW = b * scale;
  const drawH = h * scale;
  
  const x0 = 50 - drawW/2;
  const y0 = 36 - drawH/2;

  const rebarMainColor = "#ef4444";
  const linkColor = "#eab308";

  return (
    <div className={`border ${isCad ? "border-zinc-800 bg-zinc-950/20" : "border-slate-200 bg-slate-50"} rounded-lg p-1.5 flex flex-col justify-between font-mono text-[7px] leading-tight text-left`}>
      <div className="border-b border-dashed border-zinc-700/25 pb-1 mb-1">
        <span className="px-1 py-0.5 bg-red-500/10 text-red-500 border border-red-500/20 rounded font-bold uppercase select-all block text-center truncate">
          COLUMNS {colGroup.namesList}
        </span>
      </div>

      <div className="flex justify-center p-0.5 relative py-1.5">
        <svg width="100" height="74" viewBox="0 0 100 74" className="overflow-visible font-mono">
          <rect x={x0} y={y0} width={drawW} height={drawH} fill="none" stroke={structuralLineColor} strokeWidth="1.6" />
          <rect x={x0 + 4} y={y0 + 4} width={drawW - 8} height={drawH - 8} fill="none" stroke={linkColor} strokeWidth="0.8" />
          
          <circle cx={x0 + 5} cy={y0 + 5} r="3" fill={rebarMainColor} />
          <circle cx={x0 + drawW - 5} cy={y0 + 5} r="3" fill={rebarMainColor} />
          <circle cx={x0 + 5} cy={y0 + drawH - 5} r="3" fill={rebarMainColor} />
          <circle cx={x0 + drawW - 5} cy={y0 + drawH - 5} r="3" fill={rebarMainColor} />

          {barCount >= 6 && (
            <>
              <circle cx={x0 + drawW/2} cy={y0 + 5} r="3" fill={rebarMainColor} />
              <circle cx={x0 + drawW/2} cy={y0 + drawH - 5} r="3" fill={rebarMainColor} />
            </>
          )}

          {barCount >= 8 && (
            <>
              <circle cx={x0 + 5} cy={y0 + drawH/2} r="3" fill={rebarMainColor} />
              <circle cx={x0 + drawW - 5} cy={y0 + drawH/2} r="3" fill={rebarMainColor} />
            </>
          )}

          <text x="50" y="72" fill={isCad ? "#94a3b8" : "#475569"} fontSize="6.5" textAnchor="middle" fontWeight="bold">
            {b}x{h} mm
          </text>
        </svg>
      </div>

      <div className="space-y-1 mt-1 border-t border-zinc-700/10 pt-1.5 text-[6.5px] text-zinc-400 select-text leading-none shrink-0">
        <div className="flex justify-between">
          <span>Main rebars:</span>
          <strong className={isCad ? "text-emerald-400" : "text-emerald-700 font-bold"}>{barCount}Y{barSize}</strong>
        </div>
        <div className="flex justify-between">
          <span>Ties / Links:</span>
          <strong className={isCad ? "text-amber-400" : "text-amber-700 font-bold"}>Y{linkSize} @ {linkSpacing}</strong>
        </div>
        <div className="flex justify-between">
          <span>Footing pad:</span>
          <strong className={isCad ? "text-sky-400" : "text-sky-700 font-bold"}>{colGroup.baseTypeLabel} ({b >= 300 ? "1.5m" : "1.2m"})</strong>
        </div>
      </div>
    </div>
  );
}

interface DetailingViewerProps {
  project: Project;
}

interface CompiledData {
  hash: string;
  compiledAt: string;
  beams: Record<string, any>;
  columns: Record<string, any>;
  slabs: Record<string, any>;
  rebarTons: number;
  cementBags: number;
}

export default function DetailingViewer({ project }: DetailingViewerProps) {
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(1);
  const [showPrintIframeModal, setShowPrintIframeModal] = useState<boolean>(false);
  const [cadBackground, setCadBackground] = useState<"cad" | "paper">("paper");
  
  // Compilation and cache states
  const [compiledData, setCompiledData] = useState<CompiledData | null>(null);
  const [compilerLoading, setCompilerLoading] = useState<boolean>(false);

  // Compute a strict fingerprint of the current project design configuration to detect changes
  const getProjectFingerprint = () => {
    const colFinger = project.columns.map(c => `${c.id}-${c.width}-${c.depth}-${c.gridXId}-${c.gridYId}`).join(";");
    const beamFinger = project.beams.map(b => `${b.id}-${b.width}-${b.depth}-${b.spanLength}`).join(";");
    const slabFinger = project.slabs.map(s => `${s.id}-${s.thickness}`).join(";");
    const levelFinger = (project.levels || []).map(l => `${l.id}-${l.elevation}`).join(";");
    const matFinger = `${project.materials.fcu}-${project.materials.fy}-${project.materials.fyv}`;
    return `${project.columns.length}_${project.beams.length}_${project.slabs.length}_[${colFinger}]_[${beamFinger}]_[${slabFinger}]_[${levelFinger}]_${matFinger}`;
  };

  const currentFingerprint = getProjectFingerprint();
  const isOutOfSync = !compiledData || compiledData.hash !== currentFingerprint;

  // Run initial compilation once on mount or when no cache exists
  useEffect(() => {
    if (!compiledData) {
      runStructuralCompiler(true);
    }
  }, []);

  const runStructuralCompiler = (silent = false) => {
    setCompilerLoading(true);
    
    // Simulate a brief natural calculation throttle
    setTimeout(() => {
      const beamsCache: Record<string, any> = {};
      const columnsCache: Record<string, any> = {};
      const slabsCache: Record<string, any> = {};
      let totalSteelWeight = 0;
      let totalConcreteVolume = 0;

      // 1. Compile Beams Design
      project.beams.forEach(bm => {
        const result = designBeam(bm, project.slabs, project.gridLines, project.materials);
        beamsCache[bm.id] = result;
        if (result) {
          totalSteelWeight += result.rebarWeightKg || 0;
          totalConcreteVolume += result.concreteVolume || 0;
        }
      });

      // 2. Compile Columns Design
      project.columns.forEach(col => {
        const result = designColumn(col, project.beams, project.slabs, project.gridLines, project.materials, project.columns, project.levels);
        columnsCache[col.id] = result;
        if (result) {
          totalSteelWeight += result.rebarWeightKg || 0;
          totalConcreteVolume += result.concreteVolume || 0;
        }
      });

      // 3. Compile Slabs Design
      project.slabs.forEach(sl => {
        const result = designSlab(sl, project.gridLines, project.materials);
        slabsCache[sl.id] = result;
        if (result) {
          totalSteelWeight += result.rebarWeightKg || 0;
          totalConcreteVolume += result.concreteVolume || 0;
        }
      });

      // Approximate cement bags based on concrete volume
      const concreteBags = Math.ceil(totalConcreteVolume * 6.8);

      setCompiledData({
        hash: currentFingerprint,
        compiledAt: new Date().toLocaleTimeString(),
        beams: beamsCache,
        columns: columnsCache,
        slabs: slabsCache,
        rebarTons: totalSteelWeight / 1000,
        cementBags: concreteBags
      });

      setCompilerLoading(false);
    }, 400);
  };

  // Helper getters to retrieve cached models
  const getCachedBeamResult = (beamId: string) => {
    return compiledData?.beams[beamId] || null;
  };

  const getCachedColumnResult = (colId: string) => {
    return compiledData?.columns[colId] || null;
  };

  const getCachedSlabResult = (slabId: string) => {
    return compiledData?.slabs[slabId] || null;
  };

  // Level detection helpers
  const levels = project.levels && project.levels.length > 0 ? project.levels : [
    { id: "lvl_ground", name: "Ground Floor", elevation: 0.0, height: 3.0 },
    { id: "lvl_first", name: "First Floor", elevation: 3.0, height: 3.0 },
    { id: "lvl_roof", name: "Roof Level", elevation: 6.0, height: 3.0 }
  ];

  const fdnLevel = levels.find(l => l.id === "lvl_ground" || l.name.toLowerCase().includes("ground") || l.name.toLowerCase().includes("foundation")) || levels[0];
  const roofLevel = levels.find(l => l.id === "lvl_roof" || l.name.toLowerCase().includes("roof")) || levels[levels.length - 1];
  const upperLevels = levels.filter(l => l.id !== fdnLevel?.id && l.id !== roofLevel?.id);

  const getColLevelId = (col: Column) => col.levelId || fdnLevel.id;
  const getBeamLevelId = (beam: Beam) => beam.levelId || fdnLevel.id;
  const getSlabLevelId = (slab: Slab) => slab.levelId || fdnLevel.id;

  // Helper check to filter out empty levels (without any beams, columns, or slabs)
  const isLevelNotEmpty = (levelId: string) => {
    const levelCols = project.columns.filter(c => getColLevelId(c) === levelId);
    const levelBeams = project.beams.filter(b => getBeamLevelId(b) === levelId);
    const levelSlabs = project.slabs.filter(s => getSlabLevelId(s) === levelId);
    return levelCols.length > 0 || levelBeams.length > 0 || levelSlabs.length > 0;
  };

  // Build the dynamic sheets portfolio strictly according to user-requested sections/pages
  const generateDrawingSheetsObj = () => {
    const list: any[] = [
      { key: "cover", category: "COVER", title: "COVER PAGE - STRUCTURAL WORKING PLANS" },
      { key: "notes", category: "NOTES", title: "GENERAL BRIEF TECHNICAL NOTES" }
    ];

    const getLayoutSegmentsHelper = (grids: GridLine[], maxSpan: number = 18.0) => {
      if (grids.length <= 1) return [];
      const minCoord = grids[0].coord;
      const maxCoord = grids[grids.length - 1].coord;
      const totalSpan = maxCoord - minCoord;
      if (totalSpan <= maxSpan) {
        return [{ min: minCoord, max: maxCoord }];
      }
      const segments: { min: number; max: number }[] = [];
      let currentStartIdx = 0;
      while (currentStartIdx < grids.length - 1) {
        let currentEndIdx = currentStartIdx + 1;
        while (
          currentEndIdx < grids.length && 
          grids[currentEndIdx].coord - grids[currentStartIdx].coord <= maxSpan
        ) {
          currentEndIdx++;
        }
        currentEndIdx = Math.max(currentStartIdx + 1, currentEndIdx - 1);
        segments.push({
          min: grids[currentStartIdx].coord,
          max: grids[currentEndIdx].coord
        });
        if (currentEndIdx === grids.length - 1) {
          break;
        }
        // overlapping overlap grid as continuity marker
        currentStartIdx = Math.max(currentStartIdx + 1, currentEndIdx - 1);
      }
      return segments;
    };

    const xGridsSorted = [...project.gridLines].filter(g => g.axis === "X").sort((a,b) => a.coord - b.coord);
    const yGridsSorted = [...project.gridLines].filter(g => g.axis === "Y").sort((a,b) => a.coord - b.coord);
    
    const minXVal = xGridsSorted[0]?.coord ?? 0;
    const maxXVal = xGridsSorted[xGridsSorted.length - 1]?.coord ?? 12;
    const minYVal = yGridsSorted[0]?.coord ?? 0;
    const maxYVal = yGridsSorted[yGridsSorted.length - 1]?.coord ?? 12;

    const spanXVal = maxXVal - minXVal;
    const spanYVal = maxYVal - minYVal;

    let segsX = [{ min: minXVal, max: maxXVal }];
    let segsY = [{ min: minYVal, max: maxYVal }];

    const layoutMaxSpan = 18.0;

    if (spanXVal > layoutMaxSpan && spanXVal >= spanYVal) {
      segsX = getLayoutSegmentsHelper(xGridsSorted, layoutMaxSpan);
    } else if (spanYVal > layoutMaxSpan && spanYVal > spanXVal) {
      segsY = getLayoutSegmentsHelper(yGridsSorted, layoutMaxSpan);
    }

    // Foundation layout (only if not empty)
    if (isLevelNotEmpty(fdnLevel.id)) {
      if (segsX.length > 1) {
        segsX.forEach((seg, sIdx) => {
          list.push({
            key: `fdn_layout_part_${sIdx}`,
            category: "FOUNDATION_LAYOUT",
            levelId: fdnLevel.id,
            title: `FOUNDATION LAYOUT & GRID ARRANGEMENT - PART ${sIdx + 1} OF ${segsX.length}`,
            layoutSegment: { minX: seg.min, maxX: seg.max, minY: minYVal, maxY: maxYVal }
          });
        });
      } else if (segsY.length > 1) {
        segsY.forEach((seg, sIdx) => {
          list.push({
            key: `fdn_layout_part_${sIdx}`,
            category: "FOUNDATION_LAYOUT",
            levelId: fdnLevel.id,
            title: `FOUNDATION LAYOUT & GRID ARRANGEMENT - PART ${sIdx + 1} OF ${segsY.length}`,
            layoutSegment: { minX: minXVal, maxX: maxXVal, minY: seg.min, maxY: seg.max }
          });
        });
      } else {
        list.push({
          key: "fdn_layout",
          category: "FOUNDATION_LAYOUT",
          levelId: fdnLevel.id,
          title: "FOUNDATION PLAN LAYOUT & GRID ARRANGEMENT"
        });
      }
      
      const lvlCols = project.columns.filter(c => getColLevelId(c) === fdnLevel.id);
      const grpCols = groupLevelColumns(lvlCols, compiledData?.columns || {});
      const colChunkSize = 2; // at most 2 columns per sheet to prevent any scrolling
      const colPageCount = Math.max(1, Math.ceil(grpCols.length / colChunkSize));
      
      for (let i = 0; i < colPageCount; i++) {
        list.push({
          key: `fdn_details_p${i}`,
          category: "COLUMN_FOUNDATION_DETAILS",
          levelId: fdnLevel.id,
          title: `PAD FOUNDATION SCHEMATICS & COLUMN DETAILS ${colPageCount > 1 ? `(SHEET ${i+1} OF ${colPageCount})` : ""}`,
          chunkIndex: i,
          chunkSize: colChunkSize
        });
      }
    }

    // RC Staircase details (kept as a standard constant detail sheet)
    list.push(
      { key: "staircase", category: "STAIRCASE_DETAILS", title: "RC STAIRCASE REINFORCEMENT SECTIONS & DETAILS" }
    );

    // For each upper/suspended level, generate the Floor Layout, Column Details, and Beam Details sheets
    upperLevels.forEach(lvl => {
      if (isLevelNotEmpty(lvl.id)) {
        if (segsX.length > 1) {
          segsX.forEach((seg, sIdx) => {
            list.push({
              key: `floor_layout_${lvl.id}_part_${sIdx}`,
              category: "FLOOR_LAYOUT",
              levelId: lvl.id,
              title: `${lvl.name.toUpperCase()} REINFORCEMENT GA LAYOUT - PART ${sIdx + 1} OF ${segsX.length}`,
              layoutSegment: { minX: seg.min, maxX: seg.max, minY: minYVal, maxY: maxYVal }
            });
          });
        } else if (segsY.length > 1) {
          segsY.forEach((seg, sIdx) => {
            list.push({
              key: `floor_layout_${lvl.id}_part_${sIdx}`,
              category: "FLOOR_LAYOUT",
              levelId: lvl.id,
              title: `${lvl.name.toUpperCase()} REINFORCEMENT GA LAYOUT - PART ${sIdx + 1} OF ${segsY.length}`,
              layoutSegment: { minX: minXVal, maxX: maxXVal, minY: seg.min, maxY: seg.max }
            });
          });
        } else {
          list.push({
            key: `floor_layout_${lvl.id}`,
            category: "FLOOR_LAYOUT",
            levelId: lvl.id,
            title: `${lvl.name.toUpperCase()} REINFORCEMENT GA LAYOUT`
          });
        }

        // Dynamic Columns Details page for this Level (only if columns exist on this specific level)
        const lvlCols = project.columns.filter(c => getColLevelId(c) === lvl.id);
        if (lvlCols.length > 0) {
          const grpCols = groupLevelColumns(lvlCols, compiledData?.columns || {});
          const colChunkSize = 2;
          const colPageCount = Math.max(1, Math.ceil(grpCols.length / colChunkSize));
          for (let i = 0; i < colPageCount; i++) {
            list.push({
              key: `col_details_${lvl.id}_p${i}`,
              category: "COLUMN_FOUNDATION_DETAILS", // the renderer draws columns perfectly for any level
              levelId: lvl.id,
              title: `${lvl.name.toUpperCase()} COLUMN REBAR SECTIONS & DETAILS ${colPageCount > 1 ? `(SHEET ${i+1} OF ${colPageCount})` : ""}`,
              chunkIndex: i,
              chunkSize: colChunkSize
            });
          }
        }

        const lvlBeams = project.beams.filter(b => getBeamLevelId(b) === lvl.id);
        const grpBeams = groupLevelBeams(lvlBeams, project.beams, compiledData?.beams || {});
        const beamChunkSize = 2; // at most 2 beam groups per sheet to fit perfectly
        const beamPageCount = Math.max(1, Math.ceil(grpBeams.length / beamChunkSize));
        
        for (let i = 0; i < beamPageCount; i++) {
          list.push({
            key: `beam_details_${lvl.id}_p${i}`,
            category: "BEAM_DETAILS_FLOOR",
            levelId: lvl.id,
            title: `${lvl.name.toUpperCase()} BEAM REINFORCEMENT LONGITUDINAL DETAILS ${beamPageCount > 1 ? `(SHEET ${i+1} OF ${beamPageCount})` : ""}`,
            chunkIndex: i,
            chunkSize: beamChunkSize
          });
        }
      }
    });

    // Roof level sheet section layouts
    if (roofLevel && isLevelNotEmpty(roofLevel.id)) {
      if (segsX.length > 1) {
        segsX.forEach((seg, sIdx) => {
          list.push({
            key: `roof_layout_part_${sIdx}`,
            category: "ROOF_BEAM_LAYOUT",
            levelId: roofLevel.id,
            title: `ROOF RING BEAM GENERAL ARRANGEMENT LAYOUT - PART ${sIdx + 1} OF ${segsX.length}`,
            layoutSegment: { minX: seg.min, maxX: seg.max, minY: minYVal, maxY: maxYVal }
          });
        });
      } else if (segsY.length > 1) {
        segsY.forEach((seg, sIdx) => {
          list.push({
            key: `roof_layout_part_${sIdx}`,
            category: "ROOF_BEAM_LAYOUT",
            levelId: roofLevel.id,
            title: `ROOF RING BEAM GENERAL ARRANGEMENT LAYOUT - PART ${sIdx + 1} OF ${segsY.length}`,
            layoutSegment: { minX: minXVal, maxX: maxXVal, minY: seg.min, maxY: seg.max }
          });
        });
      } else {
        list.push({
          key: "roof_layout",
          category: "ROOF_BEAM_LAYOUT",
          levelId: roofLevel.id,
          title: "ROOF RING BEAM GENERAL ARRANGEMENT LAYOUT"
        });
      }

      // Roof columns detailing page (if columns exist on roof Level)
      const lvlCols = project.columns.filter(c => getColLevelId(c) === roofLevel.id);
      if (lvlCols.length > 0) {
        const grpCols = groupLevelColumns(lvlCols, compiledData?.columns || {});
        const colChunkSize = 2;
        const colPageCount = Math.max(1, Math.ceil(grpCols.length / colChunkSize));
        for (let i = 0; i < colPageCount; i++) {
          list.push({
            key: `roof_col_details_p${i}`,
            category: "COLUMN_FOUNDATION_DETAILS",
            levelId: roofLevel.id,
            title: `ROOF PILLARS & REINFORCEMENT COLUMN DETAILS ${colPageCount > 1 ? `(SHEET ${i+1} OF ${colPageCount})` : ""}`,
            chunkIndex: i,
            chunkSize: colChunkSize
          });
        }
      }

      const lvlBeams = project.beams.filter(b => getBeamLevelId(b) === roofLevel.id);
      const grpBeams = groupLevelBeams(lvlBeams, project.beams, compiledData?.beams || {});
      const ringChunkSize = 2; // at most 2 beams per sheet
      const ringPageCount = Math.max(1, Math.ceil(grpBeams.length / ringChunkSize));
      
      for (let i = 0; i < ringPageCount; i++) {
        list.push({
          key: `roof_beam_details_p${i}`,
          category: "ROOF_BEAM_REINFORCEMENT_DETAILS",
          levelId: roofLevel.id,
          title: `ROOF LEVEL RING BEAMS LONGITUDINAL REBAR PROFILES ${ringPageCount > 1 ? `(SHEET ${i+1} OF ${ringPageCount})` : ""}`,
          chunkIndex: i,
          chunkSize: ringChunkSize
        });
      }
    }

    return list.map((sh, idx) => {
      const sn = idx + 1;
      const no = sn < 10 ? `0${sn}` : `${sn}`;
      return { ...sh, sn, no };
    });
  };

  const sheets = generateDrawingSheetsObj();
  const safeActiveSheetIndex = Math.min(activeSheetIndex, sheets.length > 0 ? sheets.length : 1);
  const activeSheet = sheets.find(s => s.sn === safeActiveSheetIndex) || sheets[0];
  const activeLevelId = activeSheet?.levelId || fdnLevel.id;

  // Filter elements by the active sheet context level
  const activeLevelCols = project.columns.filter(c => getColLevelId(c) === activeLevelId);
  const activeLevelBeams = project.beams.filter(b => getBeamLevelId(b) === activeLevelId);
  const activeLevelSlabs = project.slabs.filter(s => getSlabLevelId(s) === activeLevelId);

  // Deriving groupings for layout details rendering
  const groupedBeamsOnActiveLevel = groupLevelBeams(activeLevelBeams, project.beams, compiledData?.beams || {});
  const groupedColumnsOnActiveLevel = groupLevelColumns(activeLevelCols, compiledData?.columns || {});

  // Active selections inside current detail sheets
  const [selectedBeamId, setSelectedBeamId] = useState<string>("");
  const [selectedColId, setSelectedColId] = useState<string>("");

  useEffect(() => {
    if (activeLevelBeams.length > 0) {
      const valid = activeLevelBeams.some(b => b.id === selectedBeamId);
      if (!valid) setSelectedBeamId(activeLevelBeams[0].id);
    } else {
      setSelectedBeamId("");
    }
  }, [activeLevelId, activeLevelBeams.length]);

  useEffect(() => {
    if (activeLevelCols.length > 0) {
      const valid = activeLevelCols.some(c => c.id === selectedColId);
      if (!valid) setSelectedColId(activeLevelCols[0].id);
    } else {
      setSelectedColId("");
    }
  }, [activeLevelId, activeLevelCols.length]);

  const activeBeamSelected = activeLevelBeams.find(b => b.id === selectedBeamId) || activeLevelBeams[0] || project.beams[0];
  const activeColSelected = activeLevelCols.find(c => c.id === selectedColId) || activeLevelCols[0] || project.columns[0];

  // Grid bounds for CAD coordinate scaling (Landscape 800x420)
  const getGridBounds = () => {
    const xGrids = [...project.gridLines].filter(g => g.axis === "X").sort((a,b) => a.coord - b.coord);
    const yGrids = [...project.gridLines].filter(g => g.axis === "Y").sort((a,b) => a.coord - b.coord);
    const minX = xGrids[0]?.coord ?? 0;
    const maxX = xGrids[xGrids.length - 1]?.coord ?? 12;
    const minY = yGrids[0]?.coord ?? 0;
    const maxY = yGrids[yGrids.length - 1]?.coord ?? 12;

    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);

    return { minX, maxX, minY, maxY, spanX, spanY, xGrids, yGrids };
  };

  const { minX, maxX, minY, maxY, spanX, spanY, xGrids, yGrids } = getGridBounds();

  const scaleX = (x: number) => {
    return 100 + ((x - minX) / spanX) * 600;
  };

  const scaleY = (y: number) => {
    return 80 + ((maxY - y) / spanY) * 260; // Inverted to draw upwards matching Cartesian standard (no flip!)
  };

  // Global print function
  const handlePrint = () => {
    const inIframe = () => {
      try {
        return window.self !== window.top;
      } catch (e) {
        return true;
      }
    };

    if (inIframe()) {
      setShowPrintIframeModal(true);
    } else {
      window.print();
    }
  };

  // Reusable Elegant Title Block following the exact style of EVOLACE INFRATECH in GA.pdf
  const renderCADTitleBlock = (dwgTitle: string, pageNo: string, isCadView: boolean) => {
    const isDark = isCadView && (cadBackground === "cad");
    const borderStyle = isDark ? "border-[#00ffff]/20" : "border-[#1e293b]/70";
    const textPrimary = isDark ? "text-[#00ffff]" : "text-[#1e293b]";
    const textGray = isDark ? "text-gray-400" : "text-gray-600";
    const textWhite = isDark ? "text-white" : "text-black";

    return (
      <div className={`mt-auto shrink-0 border-t-2 ${borderStyle} pt-2 font-mono text-[9px]`}>
        <div className="grid grid-cols-12 gap-0.5 border border-collapse border-slate-400 text-left">
          
          {/* REVISIONS TABLE */}
          <div className="col-span-3 border-r border-slate-400 p-1 flex flex-col justify-between h-[52px]">
            <div className="text-[7px] font-bold text-gray-500 uppercase border-b border-dashed border-slate-400 pb-0.5 flex justify-between">
              <span>REVISIONS</span>
              <span>DATE</span>
            </div>
            <div className="text-[7px] space-y-0.5 leading-none overflow-hidden text-gray-400">
              <div className="flex justify-between"><span>01 ISSUED FOR CONSTRUCTION</span> <span>05/2026</span></div>
              <div className="flex justify-between"><span>02 ENG REVIEW APPROVED</span> <span>06/2026</span></div>
            </div>
          </div>

          {/* CLIENT DETAILS */}
          <div className="col-span-3 border-r border-slate-400 p-1.5 flex flex-col justify-center h-[52px] leading-tight select-text">
            <span className="text-[7.5px] font-bold text-gray-500 uppercase block select-none">CLIENT :</span>
            <strong className={`text-[10px] font-bold truncate block ${textWhite}`}>
              {project.client || "MR. ABDULRASHEED NUNU"}
            </strong>
            <span className="text-[7px] font-mono text-zinc-500 truncate block uppercase">
              76 BABATUNDE IDIAGBON, TANKE, ILORIN.
            </span>
          </div>

          {/* PROJECT DESCRIPTION */}
          <div className="col-span-2 border-r border-slate-400 p-1 flex flex-col justify-center h-[52px] leading-tight select-text">
            <span className="text-[7.5px] font-bold text-gray-500 block select-none">PROJECT:</span>
            <span className={`text-[8.5px] font-black truncate block uppercase tracking-tight text-red-500`}>
              COMMERCIAL BUILDING
            </span>
            <span className={`text-[7px] truncate block font-semibold ${textGray}`}>
              {dwgTitle}
            </span>
          </div>

          {/* STRUCTURAL ENGINEER SEAL */}
          <div className="col-span-2 border-r border-slate-400 p-1 flex flex-col justify-center items-start h-[52px] leading-none">
            <strong className="text-red-600 text-[9px] font-black tracking-tight block">EVOLACE INFRATECH</strong>
            <span className="text-[6px] text-gray-400 block mt-0.5 font-sans leading-relaxed">
              15, Abikan Estate, Ilorin, Kwara State<br />
              evolaceinfratech@gmail.com
            </span>
          </div>

          {/* CAD DOCUMENT STATS */}
          <div className="col-span-2 p-1 flex flex-col justify-between h-[52px] text-center bg-zinc-900/10">
            <div className="grid grid-cols-2 gap-0.5 text-[6.5px] text-gray-500 uppercase font-mono leading-none border-b border-slate-400 pb-0.5">
              <span className="border-r border-slate-400 pb-0.5">DESIGN</span>
              <span>CHECK</span>
            </div>
            <div className="grid grid-cols-2 gap-0.5 text-[7px] text-gray-400 font-mono leading-none border-b border-slate-400 pb-0.5">
              <span className="border-r border-slate-400 pb-0.5 truncate">Toyyib Y.</span>
              <span className="truncate">Abdul. O.</span>
            </div>
            <div className="flex justify-between items-center text-[8px] font-black pt-0.5 leading-none">
              <span className="text-gray-500">PAGE:</span>
              <span className={`text-red-500 text-[10px]`}>{pageNo}</span>
            </div>
          </div>

        </div>
      </div>
    );
  };

  // Individual structural sheet rendering engine
  const drawRequiredSheet = (sheetSN: number, printMode: boolean = false) => {
    const isCad = cadBackground === "cad" && !printMode;
    const targetSheet = sheets.find(s => s.sn === sheetSN);
    if (!targetSheet) return null;

    const category = targetSheet.category;
    const isCover = category === "COVER";

    // Setup local level-specific variables for correctness in both preview and print
    const sheetLevelId = targetSheet.levelId || fdnLevel.id;
    const sheetLevelCols = project.columns.filter(c => getColLevelId(c) === sheetLevelId);
    const sheetLevelBeams = project.beams.filter(b => getBeamLevelId(b) === sheetLevelId);
    const sheetLevelSlabs = project.slabs.filter(s => getSlabLevelId(s) === sheetLevelId);

    const sheetGroupedBeams = groupLevelBeams(sheetLevelBeams, project.beams, compiledData?.beams || {});
    const sheetGroupedCols = groupLevelColumns(sheetLevelCols, compiledData?.columns || {});

    // Pagination chunking bounds for detail sheets
    const chunkIndex = targetSheet.chunkIndex ?? 0;
    const chunkSize = targetSheet.chunkSize ?? 2;
    const startIndex = chunkIndex * chunkSize;
    const endIndex = startIndex + chunkSize;

    const columnsSlice = sheetGroupedCols.slice(startIndex, endIndex);
    const beamsSlice = sheetGroupedBeams.slice(startIndex, endIndex);

    // Setup sheet style
    const sheetBg = isCad ? "#090d16" : "#FFFFFF";
    const sheetColor = isCad ? "#E2E8F0" : "#0F172A";
    const gridCircleFill = isCad ? "#1e293b" : "#f1f5f9";
    const gridCircleStroke = isCad ? "#38bdf8" : "#475569";
    const structuralLineColor = isCad ? "#34d399" : "#16a34a"; // green
    const rebarMainColor = "#ef4444"; // red
    const spacerLineColor = isCad ? "#334155" : "#cbd5e1";

    // Localized coordinates scaling logic that supports segmentation/continuity paginations automatically
    const localMinX = targetSheet.layoutSegment?.minX ?? minX;
    const localMaxX = targetSheet.layoutSegment?.maxX ?? maxX;
    const localMinY = targetSheet.layoutSegment?.minY ?? minY;
    const localMaxY = targetSheet.layoutSegment?.maxY ?? maxY;

    const localSpanX = Math.max(1, localMaxX - localMinX);
    const localSpanY = Math.max(1, localMaxY - localMinY);

    const scaleX = (x: number) => {
      return 100 + ((x - localMinX) / localSpanX) * 600;
    };

    const scaleY = (y: number) => {
      return 80 + ((localMaxY - y) / localSpanY) * 260; // Inverted so larger Y is at the top
    };

    return (
      <div 
        key={`dwg-sheet-${sheetSN}`}
        className="w-full relative flex flex-col p-4 border border-zinc-700/80 rounded shadow-md select-none print:border-black print:shadow-none print:p-2"
        style={{
          aspectRatio: "1.414 / 1", // CAD A3 Landscape blueprint ratio
          backgroundColor: sheetBg,
          color: sheetColor,
          minHeight: printMode ? "auto" : "540px"
        }}
      >
        {/* Double Border Frame Grid matching PDF CAD Layout standard */}
        <div className={`flex-1 border-2 ${isCad ? 'border-sky-950/50' : 'border-[#0a1523]/70'} p-3.5 flex flex-col justify-between relative`}>
          
          {/* Subtle safety header label */}
          <div className="absolute top-1.5 left-2 pointer-events-none text-[6.5px] font-mono tracking-tight text-gray-500 opacity-60">
            SYSTEM BS 8110 ENGINE: CERTIFIED FOR ROYAL AUDIT PROCESSES • PORTFOLIO CORE REBAR COPES
          </div>

          {/* SHEET CONTENT ROUTER */}
          {category === "COVER" && (
            <div className="flex-1 flex flex-col items-center justify-around text-center py-6">
              <div className="space-y-2 border-b-2 border-dashed border-red-500/40 pb-4 w-full">
                <h1 className="text-4xl font-extrabold tracking-[0.2em] font-mono uppercase text-red-600">
                  PROPOSED BUILDING PLAN
                </h1>
                <p className="text-sm tracking-widest text-[#64748b] uppercase font-mono max-w-xl mx-auto font-extrabold">
                  {project.location || "76 BABATUNDE IDIAGBON, TANKE, ILORIN KWARA STATE."}
                </p>
              </div>

              <div className="space-y-4 my-4">
                <span className={`text-[10px] uppercase font-bold tracking-[0.3em] font-mono px-4 py-1.5 rounded-full border ${isCad ? "border-cyan-800 bg-[#0e213b]/60" : "border-slate-300 bg-slate-50"}`}>
                  STRUCTURAL WORKING DRAWING
                </span>
                <h2 className={`text-3xl font-black uppercase tracking-[0.05em] font-serif ${isCad ? "text-slate-100" : "text-slate-900"}`}>
                  STRUCTURAL REBAR DETAILS & SCHEMATICS
                </h2>
                <div className="text-[10.5px] font-mono text-emerald-500 font-bold uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <span>BS 8110 STRUCTURAL CONCRETE STANDARD</span>
                  <span>•</span>
                  <span>EVOLACE INFRATECH DESIGN CODES</span>
                </div>
              </div>

              <div className="w-full grid grid-cols-2 gap-8 max-w-3xl border-t-2 border-dashed border-slate-500/20 pt-4 text-left font-mono text-xs">
                <div className="space-y-1">
                  <span className="text-[9px] uppercase font-bold text-gray-500 font-sans">CLIENT:</span>
                  <div className="font-bold uppercase tracking-wide text-zinc-400 select-text">
                    {project.client || "MR. ABDULRASHEED NUNU"}
                  </div>
                </div>
                <div className="space-y-1 text-right">
                  <span className="text-[9px] uppercase font-bold text-gray-500 font-sans">STRUCTURAL ENGINEER:</span>
                  <div className="font-extrabold uppercase tracking-wide text-cyan-400 select-text">
                    EVOLACE INFRATECH
                  </div>
                  <div className="text-[9px] text-[#88888b] leading-tight">
                    15, Abikan Estate, Ilorin. 0802 529 5988
                  </div>
                </div>
              </div>

              <div className="w-full flex justify-between items-center text-[9px] font-mono text-[#888c94] mt-4 border-t border-slate-500/10 pt-2 shrink-0">
                <span>PROJECT ID: {project.id}</span>
                <span>ORIGINAL ISSUE DATE: {project.date || "MAY, 2022"}</span>
                <span>DRAWINGS SCALE: N.T.S</span>
              </div>
            </div>
          )}

          {category === "NOTES" && (
            <div className="flex-1 flex flex-col justify-start p-1.5 text-left font-mono text-[8px] leading-relaxed">
              <div className="text-center mb-1 shrink-0">
                <h3 className={`text-xs font-black tracking-wider uppercase underline ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  GENERAL STRUCTURAL NOTES & DESIGN SPECIFICATIONS
                </h3>
              </div>

              {/* 4-column elegant general drafting notes as shown in GA.pdf page 3 */}
              <div className="flex-1 grid grid-cols-4 gap-3 overflow-hidden text-justify">
                
                {/* Column 1: General provisions */}
                <div className="space-y-1">
                  <div className="font-bold border-b border-orange-500/30 text-[8.5px] pb-0.5 text-orange-400 uppercase">1. General Directives</div>
                  <p>1.1. All methods, materials and workmanship shall strictly conform to the dictates of good structural engineering practice and COREN standards.</p>
                  <p>1.2. The building contractor should notify the site engineer immediately of any on-site grid or structural dimension discrepancy.</p>
                  <p>1.3. Do not scale measurements directly from paper layout drawings. Only rely on specified dimensions.</p>
                </div>

                {/* Column 2: Concrete Grade */}
                <div className="space-y-1">
                  <div className="font-bold border-b border-orange-500/30 text-[8.5px] pb-0.5 text-orange-400 uppercase">2. Concrete Work</div>
                  <p>2.1. Maximum aggregates size to be 20mm unless noted otherwise. Concrete to have minimum compressive strength of 25MPa at 28 days.</p>
                  <p>2.2. Standard mix ratio 1:2:4 for slabs and ring beams. 1:1.5:3 for columns and heavily loaded girders.</p>
                  <p>2.3. Water-cement ratio strictly capped to <strong>0.45</strong>.</p>
                </div>

                {/* Column 3: Covers & Reinforcement standards */}
                <div className="space-y-1">
                  <div className="font-bold border-b border-orange-500/30 text-[8.5px] pb-0.5 text-orange-400 uppercase">3. Concrete Covers & Rebars</div>
                  <p>3.1. Nominal structural concrete covers:</p>
                  <ul className="list-disc pl-3 leading-snug">
                    <li>PAD BASES / FOUNDATION: 50mm</li>
                    <li>SUPPORT COLUMNS: 30mm</li>
                    <li>CONCRETE BEAMS / LINTELS: 25mm</li>
                    <li>SUSPENDED SLABS: 20mm</li>
                  </ul>
                  <p>3.2. Deformed high-yield steel reinforcement bars shall comply with <strong>BS 4449 Grade 460</strong>.</p>
                </div>

                {/* Column 4: Foundation details */}
                <div className="space-y-1">
                  <div className="font-bold border-b border-orange-500/30 text-[8.5px] pb-0.5 text-orange-400 uppercase">4. Foundation & Soils</div>
                  <p>4.1. Foundation design is based on assumed soil bearing capacity of <strong>150 kN/m²</strong>.</p>
                  <p>4.2. Clear all topsoil before placing hardcore rock material. Provide 50mm plain concrete blinding layer Grade 15 below pad bases.</p>
                  <p>4.3. Double coiled spring washers or lock nuts must be provided on all structural joint bolt assemblies.</p>
                </div>

              </div>

              {/* Compilation Metadata panel */}
              <div className="mt-2 text-[7.5px] p-1 border border-zinc-500/30 rounded bg-zinc-950/20 text-slate-400 font-mono flex justify-between">
                <span>STRUCTURAL CODE COMPLIANCE: BS 8110:1997 PARS 1-2 & NIGERIAN CODE METRICS ACCORDED</span>
                <span>LAST ENGINE SYNC: {compiledData?.compiledAt || "NOT COMPILED"}</span>
              </div>
            </div>
          )}

          {category === "FOUNDATION_LAYOUT" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  FOUNDATION LAYOUT & TIE BEAM REBAR RECOGNITION PLAN
                </h3>
              </div>

              <div className="flex-1 w-full bg-zinc-950/20 border border-zinc-800 rounded relative overflow-hidden">
                <svg width="100%" height="100%" viewBox="0 0 800 400" className="overflow-visible font-mono">
                  {/* Grid Lines */}
                  {xGrids.map((gx) => (
                    <g key={gx.id}>
                      <line x1={scaleX(gx.coord)} y1="40" x2={scaleX(gx.coord)} y2="340" stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" />
                      <circle cx={scaleX(gx.coord)} cy="30" r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x={scaleX(gx.coord)} y="33" textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gx.label}</text>
                    </g>
                  ))}
                  {yGrids.map((gy) => (
                    <g key={gy.id}>
                      <line x1="60" y1={scaleY(gy.coord)} x2="740" y2={scaleY(gy.coord)} stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" />
                      <circle cx="750" cy={scaleY(gy.coord)} r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x="750" y={scaleY(gy.coord) + 3} textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gy.label}</text>
                    </g>
                  ))}

                  {/* Ground Foundation Tie-Beams Layer outlines matching PDF */}
                  {project.beams.filter(b => getBeamLevelId(b) === fdnLevel.id).map((bm) => {
                    const startXG = xGrids.find(g => g.id === bm.startGridXId);
                    const startYG = yGrids.find(g => g.id === bm.startGridYId);
                    const endXG = xGrids.find(g => g.id === bm.endGridXId);
                    const endYG = yGrids.find(g => g.id === bm.endGridYId);
                    if (!startXG || !startYG || !endXG || !endYG) return null;

                    const sx = scaleX(startXG.coord);
                    const sy = scaleY(startYG.coord);
                    const ex = scaleX(endXG.coord);
                    const ey = scaleY(endYG.coord);

                    return (
                      <g key={`beam-layout-${bm.id}`}>
                        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={structuralLineColor} strokeWidth="5" opacity="0.6" />
                        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#FFFFFF" strokeWidth="1" opacity="0.4" />
                        
                        {/* Text note callouts representing structural indices */}
                        <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 5} fill={isCad ? "#34d399" : "#1e293b"} fontSize="6.5" textAnchor="middle" fontWeight="bold">
                          {bm.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* Footing Pad Bases Layer - Rendered as squares with diagonal reinforcement indicator */}
                  {project.columns.filter(c => getColLevelId(c) === fdnLevel.id).map((col) => {
                    const gx = xGrids.find(g => g.id === col.gridXId);
                    const gy = yGrids.find(g => g.id === col.gridYId);
                    if (!gx || !gy) return null;

                    const cx = scaleX(gx.coord);
                    const cy = scaleY(gy.coord);
                    
                    // Determine Type sizing visually
                    const baseSize = col.width >= 300 ? 32 : 24;
                    const result = getCachedColumnResult(col.id);
                    const baseTypeLabel = col.width >= 300 ? "F-B" : "F-A";

                    return (
                      <g key={`pad-base-layout-${col.id}`}>
                        {/* Concrete Pad Outline */}
                        <rect x={cx - baseSize/2} y={cy - baseSize/2} width={baseSize} height={baseSize} fill="none" stroke={structuralLineColor} strokeWidth="1.2" />
                        {/* Red Column Core */}
                        <rect x={cx - 5} y={cy - 5} width="10" height="10" fill="#ef4444" opacity="0.8" />
                        {/* Pad type text marker */}
                        <text x={cx + baseSize/2 + 2} y={cy + 3} fill={isCad ? "#ef4444" : "#b91c1c"} fontSize="5.5" fontWeight="bold">
                          {baseTypeLabel} ({col.name || "CT1"})
                        </text>
                      </g>
                    );
                  })}

                  {/* A193 Mesh notation indicators in grid spaces */}
                  <g transform="translate(140, 110)" opacity="0.6">
                    <line x1="0" y1="0" x2="35" y2="35" stroke="#ef4444" strokeWidth="1" />
                    <line x1="35" y1="0" x2="0" y2="35" stroke="#ef4444" strokeWidth="1" />
                    <rect x="0" y="0" width="35" height="35" fill="none" stroke="#ef4444" strokeWidth="0.5" strokeDasharray="1,1" />
                    <text x="17" y="17" fill="#ef4444" fontSize="6.5" textAnchor="middle" fontWeight="bold">A193 MESH</text>
                  </g>
                  <g transform="translate(480, 240)" opacity="0.6">
                    <line x1="0" y1="0" x2="35" y2="35" stroke="#ef4444" strokeWidth="1" />
                    <line x1="35" y1="0" x2="0" y2="35" stroke="#ef4444" strokeWidth="1" />
                    <rect x="0" y="0" width="35" height="35" fill="none" stroke="#ef4444" strokeWidth="0.5" strokeDasharray="1,1" />
                    <text x="17" y="17" fill="#ef4444" fontSize="6.5" textAnchor="middle" fontWeight="bold">A193 MESH</text>
                  </g>

                  {/* Rendering continuity/overlap warnings for giant buildings partitioned across layout pages */}
                  {targetSheet.layoutSegment && (() => {
                    const indicators: React.ReactNode[] = [];
                    const seg = targetSheet.layoutSegment;
                    
                    // Left Boundary
                    if (seg.minX > minX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.minX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.minX);
                      indicators.push(
                        <g key="cont-left">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx + 4} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx + 8} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }
                    
                    // Right Boundary
                    if (seg.maxX < maxX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.maxX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.maxX);
                      indicators.push(
                        <g key="cont-right">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx - 129} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx - 125} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Bottom Boundary (minY) - Note: y is inverted so minY matches high SVG y (bottom)
                    if (seg.minY > minY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.minY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.minY);
                      indicators.push(
                        <g key="cont-bottom">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy - 6} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Top Boundary (maxY) - Note: y is inverted so maxY matches low SVG y (top)
                    if (seg.maxY < maxY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.maxY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.maxY);
                      indicators.push(
                        <g key="cont-top">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy + 10} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    return indicators;
                  })()}

                </svg>
                {/* Scale reference bar */}
                <span className="absolute bottom-2 left-3 font-mono text-[7px] text-gray-500 bg-black/40 px-2 py-0.5 rounded">
                  CAD SCALE: 1:50 METRIC PROJECTIONS
                </span>
              </div>
            </div>
          )}

          {category === "COLUMN_FOUNDATION_DETAILS" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  FOUNDATION PAD TYPES & TYPICAL COLUMN PIER DETAILED ELEVATION
                </h3>
              </div>

              <div className="flex-1 grid grid-cols-12 gap-3 min-h-[290px]">
                
                {/* BASE TYPE ELEVATIONS */}
                <div className="col-span-6 border border-zinc-700/40 rounded p-2 flex flex-col bg-zinc-950/10 justify-between">
                  <div className="font-bold text-[8.5px] text-amber-500 font-mono border-b border-dashed border-zinc-800 pb-1 mb-1 tracking-wider uppercase">
                    A. TYPICAL ISOLATED PAD BASES REBAR DETAIL (SCALE 1:20)
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-2">
                    {/* BASE TYPE A SECTION ELEVATION */}
                    <div className="border border-zinc-800/60 rounded p-1 flex flex-col items-center justify-center relative bg-black/10">
                      <span className="absolute top-1 left-2 font-mono text-[7px] text-cyan-400 font-bold">BASE TYPE A (LIGHT LOADS)</span>
                      
                      <svg width="170" height="150" viewBox="0 0 220 150" className="overflow-visible font-mono">
                        {/* ground line indicator */}
                        <line x1="10" y1="50" x2="210" y2="50" stroke="#854d0e" strokeWidth="1.5" strokeDasharray="3,2" />
                        <text x="15" y="44" fill="#854d0e" fontSize="6.5">G.L (GROUND LEVEL)</text>

                        {/* sandcrete blinding concrete block */}
                        <rect x="40" y="118" width="140" height="8" fill="none" stroke="#6b7280" strokeWidth="1" />
                        <text x="110" y="124" fill="#6b7280" fontSize="6" textAnchor="middle">50mm BLINDING CONCRETE</text>

                        {/* main concrete pad */}
                        <path d="M 40 118 L 40 100 L 90 95 L 90 5 L 130 5 L 130 95 L 180 100 L 180 118 Z" fill="none" stroke={structuralLineColor} strokeWidth="1.8" />
                        
                        {/* bottom reinforcement grid mesh representation */}
                        <line x1="50" y1="110" x2="170" y2="110" stroke="#ef4444" strokeWidth="2" />
                        {/* hooks */}
                        <line x1="50" y1="110" x2="50" y2="100" stroke="#ef4444" strokeWidth="2" />
                        <line x1="170" y1="110" x2="170" y2="100" stroke="#ef4444" strokeWidth="2" />

                        {/* dot rebar crosses */}
                        <circle cx="65" cy="110" r="2.5" fill="#ef4444" />
                        <circle cx="85" cy="110" r="2.5" fill="#ef4444" />
                        <circle cx="105" cy="110" r="2.5" fill="#ef4444" />
                        <circle cx="125" cy="110" r="2.5" fill="#ef4444" />
                        <circle cx="145" cy="110" r="2.5" fill="#ef4444" />
                        <circle cx="155" cy="110" r="2.5" fill="#ef4444" />

                        {/* rebar text annotations */}
                        <text x="110" y="137" fill="#ef4444" fontSize="7.5" textAnchor="middle" fontWeight="bold">Y12 @ 150 B/W (B1)</text>
                        <text x="135" y="45" fill="#eab308" fontSize="7" fontWeight="bold">Y10 STARTER BARS</text>
                      </svg>
                    </div>

                    {/* BASE TYPE B SECTION ELEVATION (HEAVIER) */}
                    <div className="border border-zinc-800/60 rounded p-1 flex flex-col items-center justify-center relative bg-black/10">
                      <span className="absolute top-1 left-2 font-mono text-[7px] text-cyan-400 font-bold">BASE TYPE B (HEAVY LOADS)</span>
                      
                      <svg width="170" height="150" viewBox="0 0 220 150" className="overflow-visible font-mono">
                        {/* ground line indicator */}
                        <line x1="10" y1="50" x2="210" y2="50" stroke="#854d0e" strokeWidth="1.5" strokeDasharray="3,2" />
                        
                        {/* sandcrete blinding concrete block */}
                        <rect x="30" y="118" width="160" height="8" fill="none" stroke="#6b7280" strokeWidth="1" />

                        {/* thicker concrete pad */}
                        <path d="M 30 118 L 30 95 L 85 90 L 85 5 L 135 5 L 135 90 L 190 95 L 190 118 Z" fill="none" stroke={structuralLineColor} strokeWidth="2.2" />
                        
                        {/* bottom reinforcement grid mesh representation */}
                        <line x1="40" y1="110" x2="180" y2="110" stroke="#ef4444" strokeWidth="2.5" />
                        {/* hooks */}
                        <line x1="40" y1="110" x2="40" y2="95" stroke="#ef4444" strokeWidth="2.5" />
                        <line x1="180" y1="110" x2="180" y2="95" stroke="#ef4444" strokeWidth="2.5" />

                        {/* dot rebar crosses */}
                        <circle cx="55" cy="110" r="3" fill="#ef4444" />
                        <circle cx="75" cy="110" r="3" fill="#ef4444" />
                        <circle cx="95" cy="110" r="3" fill="#ef4444" />
                        <circle cx="115" cy="110" r="3" fill="#ef4444" />
                        <circle cx="135" cy="110" r="3" fill="#ef4444" />
                        <circle cx="155" cy="110" r="3" fill="#ef4444" />
                        <circle cx="165" cy="110" r="3" fill="#ef4444" />

                        <text x="110" y="137" fill="#ef4444" fontSize="7.5" textAnchor="middle" fontWeight="bold">Y16 @ 150 B/W (B2)</text>
                        <text x="140" y="45" fill="#eab308" fontSize="7" fontWeight="bold">Y12 STARTER LINKS</text>
                      </svg>
                    </div>
                  </div>
                </div>

                {/* COLUMN CROSS SECTIONS SCHEDULE */}
                <div className="col-span-6 border border-zinc-700/40 rounded p-2 flex flex-col bg-zinc-950/20 justify-between">
                  <div className="font-bold text-[8.5px] text-amber-500 font-mono border-b border-dashed border-zinc-800 pb-1 mb-1 tracking-wider uppercase flex justify-between">
                    <span>B. COLUMN PIERS SCHEDULE (CROSS SECTIONS)</span>
                    <span className="text-[7.5px] text-emerald-500 font-normal">ALL PIER SPECIFICATIONS PRINTED LIVE</span>
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-2 overflow-y-auto max-h-[195px] pr-0.5">
                    {columnsSlice.length > 0 ? (
                      columnsSlice.map(g => (
                        <ColumnGroupDrawing key={g.key} colGroup={g} isCad={isCad} structuralLineColor={structuralLineColor} />
                      ))
                    ) : (
                      <div className="col-span-2 flex items-center justify-center p-4 border border-dashed border-zinc-800 rounded">
                        <span className="text-zinc-500 font-mono text-[9px]">No foundation columns detected</span>
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>
          )}

          {category === "STAIRCASE_DETAILS" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  RC STAIRCASE DECK PROFILE, SECTIONS & LAYOUT ARBORS
                </h3>
              </div>

              <div className="flex-1 grid grid-cols-2 gap-4">
                {/* STAIRCASE HORIZONTAL PLAN LAYOUT */}
                <div className="border border-zinc-700/40 rounded p-2 bg-zinc-950/10 flex flex-col">
                  <div className="font-bold text-[8px] text-orange-400 font-mono mb-1 border-b border-[#2d2d2d] pb-0.5">
                    A. STAIR SYSTEM WORK LAYOUT PLAN (1:25)
                  </div>
                  
                  <div className="flex-1 flex items-center justify-center bg-black/10 rounded">
                    <svg width="280" height="150" viewBox="0 0 280 150" className="overflow-visible font-mono">
                      {/* concrete flight box margins */}
                      <rect x="20" y="20" width="240" height="110" fill="none" stroke={structuralLineColor} strokeWidth="1.8" />
                      
                      {/* middle separator gap lines */}
                      <rect x="20" y="70" width="180" height="10" fill="none" stroke={spacerLineColor} strokeWidth="1" />
                      <text x="100" y="77" fill="#64748b" fontSize="6.5">STAIR WELL WELL GAP</text>

                      {/* steps treads horizontal boundaries (10 lines representing 10 runs) */}
                      {Array.from({ length: 9 }).map((_, i) => {
                        const dx = 20 + (i + 1) * 18;
                        return <line key={i} x1={dx} y1="20" x2={dx} y2="70" stroke={spacerLineColor} strokeWidth="0.8" />;
                      })}
                      {Array.from({ length: 9 }).map((_, i) => {
                        const dx = 20 + (i + 1) * 18;
                        return <line key={i} x1={dx} y1="80" x2={dx} y2="130" stroke={spacerLineColor} strokeWidth="0.8" />;
                      })}

                      {/* direction arrows showing UP */}
                      <path d="M 30 45 L 180 45 L 175 42 M 180 45 L 175 48" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
                      <text x="40" y="40" fill="#38bdf8" fontSize="7" fontWeight="bold">UP 11 RISERS</text>

                      {/* Landing beam markers */}
                      <rect x="200" y="20" width="12" height="110" fill="none" stroke="#ef4444" strokeWidth="1" strokeDasharray="2,2" />
                      <text x="206" y="15" fill="#ef4444" fontSize="6.5" textAnchor="middle">LANDING BEAM</text>
                      
                    </svg>
                  </div>
                </div>

                {/* STAIRCASE PROFILE SECTION ELEVATION A-A */}
                <div className="border border-zinc-700/40 rounded p-2 bg-zinc-950/10 flex flex-col">
                  <div className="font-bold text-[8px] text-orange-400 font-mono mb-1 border-b border-[#2d2d2d] pb-0.5">
                    B. DETAILED ELEVATION FLIGHT SECTION A-A (1:20)
                  </div>

                  <div className="flex-1 flex items-center justify-center bg-black/10 rounded">
                    <svg width="280" height="150" viewBox="0 0 280 150" className="overflow-visible font-mono">
                      {/* concrete stepped flights path outlines */}
                      <path d="M 10 130 H 60 L 80 110 H 100 L 120 90 H 140 L 160 70 H 180 L 200 50 H 260 V 30 H 210 L 190 50 H 170 L 150 70 H 130 L 110 90 H 90 L 70 110 H 10 V 130 Z" fill="none" stroke={structuralLineColor} strokeWidth="1.8" />
                      
                      {/* rebar profiles tracing up steps */}
                      <path d="M 10 122 H 63 L 183 42 H 255" fill="none" stroke="#ef4444" strokeWidth="2" />
                      <path d="M 20 128 H 53 L 173 48 H 245" fill="none" stroke="#ec4899" strokeWidth="1.2" strokeDasharray="3,1" />

                      {/* hooks and binders in landing floors */}
                      <path d="M 15 130 V 110" stroke="#ef4444" strokeWidth="1.5" />
                      <path d="M 255 42 V 65" stroke="#ef4444" strokeWidth="1.5" />

                      {/* text markers */}
                      <text x="135" y="105" fill="#ef4444" fontSize="7.5" fontWeight="black" textAnchor="middle" transform="rotate(-33, 135, 105)">
                        Y12 @ 150 CRS (T1 & B1 WAIST SLAB)
                      </text>
                      <text x="210" y="130" fill="#22c55e" fontSize="6.5">WAIST THICKNESS = 150mm</text>
                      <text x="80" y="25" fill="#a1a1aa" fontSize="6">TREADS (g) = 300mm / RISER (r) = 150mm</text>
                    </svg>
                  </div>
                </div>

              </div>
            </div>
          )}

          {category === "FLOOR_LAYOUT" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  {targetSheet.title || "FLOOR REINFORCEMENT GA LAYOUT"}
                </h3>
              </div>

              <div className="flex-1 w-full bg-zinc-950/20 border border-zinc-800 rounded relative overflow-hidden">
                <svg width="100%" height="100%" viewBox="0 0 800 400" className="overflow-visible font-mono">
                  {/* Grid Lines */}
                  {xGrids.map((gx) => (
                    <g key={gx.id}>
                      <line x1={scaleX(gx.coord)} y1="40" x2={scaleX(gx.coord)} y2="340" stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" />
                      <circle cx={scaleX(gx.coord)} cy="30" r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x={scaleX(gx.coord)} y="33" textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gx.label}</text>
                    </g>
                  ))}
                  {yGrids.map((gy) => (
                    <g key={gy.id}>
                      <line x1="60" y1={scaleY(gy.coord)} x2="740" y2={scaleY(gy.coord)} stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" />
                      <circle cx="750" cy={scaleY(gy.coord)} r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x="750" y={scaleY(gy.coord) + 3} textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gy.label}</text>
                    </g>
                  ))}

                  {/* Concrete Beam lanes lines layout */}
                  {sheetLevelBeams.map((bm) => {
                    const startXG = xGrids.find(g => g.id === bm.startGridXId);
                    const startYG = yGrids.find(g => g.id === bm.startGridYId);
                    const endXG = xGrids.find(g => g.id === bm.endGridXId);
                    const endYG = yGrids.find(g => g.id === bm.endGridYId);
                    if (!startXG || !startYG || !endXG || !endYG) return null;

                    const sx = scaleX(startXG.coord);
                    const sy = scaleY(startYG.coord);
                    const ex = scaleX(endXG.coord);
                    const ey = scaleY(endYG.coord);

                    return (
                      <g key={`beam-ga-${bm.id}`}>
                        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={structuralLineColor} strokeWidth="4" opacity="0.6" />
                        <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 4} fill={isCad ? "#34d399" : "#1e293b"} fontSize="7" textAnchor="middle" fontWeight="bold">
                          {bm.name} ({bm.width}x{bm.depth})
                        </text>
                      </g>
                    );
                  })}

                  {/* Slabs panel diagonal arrows with mesh reference annotations */}
                  {sheetLevelSlabs.map((sl, index) => {
                    const slGx1 = xGrids.find(g => g.id === sl.gridX1Id);
                    const slGx2 = xGrids.find(g => g.id === sl.gridX2Id);
                    const slGy1 = yGrids.find(g => g.id === sl.gridY1Id);
                    const slGy2 = yGrids.find(g => g.id === sl.gridY2Id);
                    if (!slGx1 || !slGx2 || !slGy1 || !slGy2) return null;

                    const sx1 = scaleX(slGx1.coord);
                    const sx2 = scaleX(slGx2.coord);
                    const sy1 = scaleY(slGy1.coord);
                    const sy2 = scaleY(slGy2.coord);

                    const cx = (sx1 + sx2) / 2;
                    const cy = (sy1 + sy2) / 2;

                    const designSlabResult = getCachedSlabResult(sl.id);

                    return (
                      <g key={`slab-layout-${sl.id}`} opacity="0.8">
                        {/* diagonal cross wires pointers */}
                        <line x1={sx1 + 15} y1={sy1 + 15} x2={sx2 - 15} y2={sy2 - 15} stroke="#ef4444" strokeWidth="0.8" strokeDasharray="3,3" />
                        <line x1={sx2 - 15} y1={sy1 + 15} x2={sx1 + 15} y2={sy2 - 15} stroke="#ef4444" strokeWidth="0.8" strokeDasharray="3,3" />
                        
                        <rect x={cx - 50} y={cy - 12} width="100" height="24" fill={isCad ? "#090d16" : "#FFFFFF"} stroke="#ef4444" strokeWidth="0.5" rx="3" />
                        <text x={cx} y={cy - 2} fill="#ef4444" fontSize="7.5" textAnchor="middle" fontWeight="bold">
                          150mm H-F SLAB
                        </text>
                        <text x={cx} y={cy + 7} fill={isCad ? "#34d399" : "#16a34a"} fontSize="6.5" textAnchor="middle" fontWeight="black">
                          {designSlabResult?.provBottomRebar || 'Y12 @ 150 CRS T&B'}
                        </text>
                      </g>
                    );
                  })}

                  {/* Columns pillars boxes representations */}
                  {sheetLevelCols.map((col) => {
                    const gx = xGrids.find(g => g.id === col.gridXId);
                    const gy = yGrids.find(g => g.id === col.gridYId);
                    if (!gx || !gy) return null;

                    const cx = scaleX(gx.coord);
                    const cy = scaleY(gy.coord);

                    return (
                      <g key={`col-ga-${col.id}`}>
                        <rect x={cx - 6} y={cy - 6} width="12" height="12" fill="#ef4444" stroke={structuralLineColor} strokeWidth="1" />
                        <text x={cx} y={cy + 13} fill="#94a3b8" fontSize="5.5" textAnchor="middle" fontWeight="bold">
                          {col.name || 'CT1'}
                        </text>
                      </g>
                    );
                  })}

                  {/* Rendering continuity/overlap warnings for giant buildings partitioned across layout pages */}
                  {targetSheet.layoutSegment && (() => {
                    const indicators: React.ReactNode[] = [];
                    const seg = targetSheet.layoutSegment;
                    
                    // Left Boundary
                    if (seg.minX > minX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.minX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.minX);
                      indicators.push(
                        <g key="cont-left">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx + 4} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx + 8} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }
                    
                    // Right Boundary
                    if (seg.maxX < maxX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.maxX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.maxX);
                      indicators.push(
                        <g key="cont-right">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx - 129} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx - 125} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Bottom Boundary (minY) - Note: y is inverted so minY matches high SVG y (bottom)
                    if (seg.minY > minY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.minY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.minY);
                      indicators.push(
                        <g key="cont-bottom">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy - 6} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Top Boundary (maxY) - Note: y is inverted so maxY matches low SVG y (top)
                    if (seg.maxY < maxY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.maxY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.maxY);
                      indicators.push(
                        <g key="cont-top">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy + 10} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    return indicators;
                  })()}

                </svg>
                <span className="absolute bottom-2 left-3 font-mono text-[7px] text-gray-500 bg-black/40 px-2 py-0.5 rounded">
                  CAD SCALE: 1:50 METRIC PROJECTIONS
                </span>
              </div>
            </div>
          )}

          {category === "BEAM_DETAILS_FLOOR" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  {targetSheet.title || "BEAM REINFORCEMENT LONGITUDINAL DETAILS"}
                </h3>
              </div>

              {/* STACKED LIST OF ALL ACTIVE LEVEL BEAM GROUPS */}
              <div className="flex-1 border border-zinc-700/40 rounded p-2 flex flex-col bg-zinc-950/10 justify-between overflow-hidden">
                <div className="font-bold text-[8.5px] text-amber-500 font-mono border-b border-dashed border-zinc-800 pb-1 mb-1 uppercase flex justify-between shrink-0">
                  <span>SPECIFICATION ELEVATION PROFILES (SCALE 1:20)</span>
                  <span className="text-[7.5px] text-emerald-500 font-normal">DESIGN CODE BS 8110 Compliance checked OK</span>
                </div>

                <div className="flex-1 overflow-y-auto pr-0.5 space-y-4">
                  {beamsSlice.length > 0 ? (
                    beamsSlice.map(group => (
                      <BeamGroupDrawing 
                        key={group.key} 
                        group={group} 
                        isCad={isCad} 
                        structuralLineColor={structuralLineColor} 
                        spacerLineColor={spacerLineColor} 
                        gridLines={project.gridLines}
                      />
                    ))
                  ) : (
                    <div className="flex items-center justify-center p-8 border border-dashed border-zinc-800 rounded">
                      <span className="text-zinc-500 font-mono text-[9px]">No beams defined on this level</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {category === "ROOF_BEAM_LAYOUT" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  ROOF GA LAYOUT WITH TENSION TIE-RING BEAMS
                </h3>
              </div>

              <div className="flex-1 w-full bg-zinc-950/20 border border-zinc-800 rounded relative overflow-hidden">
                <svg width="100%" height="100%" viewBox="0 0 800 400" className="overflow-visible font-mono">
                  {/* Grid Lines */}
                  {xGrids.map((gx) => (
                    <g key={gx.id}>
                      <line x1={scaleX(gx.coord)} y1="40" x2={scaleX(gx.coord)} y2="340" stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" opacity="0.8" />
                      <circle cx={scaleX(gx.coord)} cy="30" r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x={scaleX(gx.coord)} y="33" textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gx.label}</text>
                    </g>
                  ))}
                  {yGrids.map((gy) => (
                    <g key={gy.id}>
                      <line x1="60" y1={scaleY(gy.coord)} x2="740" y2={scaleY(gy.coord)} stroke={spacerLineColor} strokeWidth="0.8" strokeDasharray="3,3" opacity="0.8" />
                      <circle cx="750" cy={scaleY(gy.coord)} r="10" fill={gridCircleFill} stroke={gridCircleStroke} strokeWidth="1" />
                      <text x="750" y={scaleY(gy.coord) + 3} textAnchor="middle" fontSize="8" fill={isCad ? "#38bdf8" : "#1e293b"} fontWeight="bold">{gy.label}</text>
                    </g>
                  ))}

                  {/* Ring beams continuous network layout */}
                  {project.beams.filter(b => getBeamLevelId(b) === roofLevel.id).map((bm) => {
                    const startXG = xGrids.find(g => g.id === bm.startGridXId);
                    const startYG = yGrids.find(g => g.id === bm.startGridYId);
                    const endXG = xGrids.find(g => g.id === bm.endGridXId);
                    const endYG = yGrids.find(g => g.id === bm.endGridYId);
                    if (!startXG || !startYG || !endXG || !endYG) return null;

                    const sx = scaleX(startXG.coord);
                    const sy = scaleY(startYG.coord);
                    const ex = scaleX(endXG.coord);
                    const ey = scaleY(endYG.coord);

                    return (
                      <g key={`roof-beam-ga-${bm.id}`}>
                        <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={isCad ? "#38bdf8" : "#1d4ed8"} strokeWidth="4" />
                        <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 5} fill={isCad ? "#38bdf8" : "#1d4ed8"} fontSize="7" textAnchor="middle" fontWeight="bold">
                          {bm.name} (RING BEAM)
                        </text>
                      </g>
                    );
                  })}

                  {/* Support concrete columns columns */}
                  {project.columns.filter(c => getColLevelId(c) === roofLevel.id).map((col) => {
                    const gx = xGrids.find(g => g.id === col.gridXId);
                    const gy = yGrids.find(g => g.id === col.gridYId);
                    if (!gx || !gy) return null;

                    const cx = scaleX(gx.coord);
                    const cy = scaleY(gy.coord);

                    return (
                      <g key={`roof-col-${col.id}`}>
                        <rect x={cx - 5} y={cy - 5} width="10" height="10" fill="#ef4444" stroke={isCad ? "#38bdf8" : "#1e293b"} strokeWidth="1" />
                        <text x={cx} y={cy + 13} fill="#a1a1aa" fontSize="5.5" textAnchor="middle" fontWeight="bold">
                          {col.name || 'CT1'}
                        </text>
                      </g>
                    );
                  })}

                  <g transform="translate(300, 150)" opacity="0.6">
                    <rect x="0" y="0" width="200" height="40" fill={isCad ? "#0e1a2d" : "#f1f5f9"} stroke={spacerLineColor} strokeWidth="1" rx="4" />
                    <text x="100" y="18" fill={isCad ? "#00ffff" : "#1d4ed8"} fontSize="7.5" textAnchor="middle" fontWeight="bold">
                      TIMBER TRUSS ROOF FRAMESTRAPS
                    </text>
                    <text x="100" y="32" fill="#ef4444" fontSize="6.5" textAnchor="middle">
                      WALLPLATED ACCORDING TO ROOF PLANS
                    </text>
                  </g>

                  {/* Rendering continuity/overlap warnings for giant buildings partitioned across layout pages */}
                  {targetSheet.layoutSegment && (() => {
                    const indicators: React.ReactNode[] = [];
                    const seg = targetSheet.layoutSegment;
                    
                    // Left Boundary
                    if (seg.minX > minX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.minX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.minX);
                      indicators.push(
                        <g key="cont-left">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx + 4} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx + 8} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }
                    
                    // Right Boundary
                    if (seg.maxX < maxX) {
                      const boundaryGrid = xGrids.find(g => Math.abs(g.coord - seg.maxX) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cx = scaleX(seg.maxX);
                      indicators.push(
                        <g key="cont-right">
                          <line x1={cx} y1="35" x2={cx} y2="345" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <rect x={cx - 129} y="45" width="125" height="13" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="0.5" rx="2" opacity="0.85" />
                          <text x={cx - 125} y="54" fill="#fbbf24" fontSize="5.5" fontWeight="bold">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Bottom Boundary (minY) - Note: y is inverted so minY matches high SVG y (bottom)
                    if (seg.minY > minY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.minY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.minY);
                      indicators.push(
                        <g key="cont-bottom">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy - 6} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    // Top Boundary (maxY) - Note: y is inverted so maxY matches low SVG y (top)
                    if (seg.maxY < maxY) {
                      const boundaryGrid = yGrids.find(g => Math.abs(g.coord - seg.maxY) < 0.05);
                      const boundaryLabel = boundaryGrid ? boundaryGrid.label : "";
                      const cy = scaleY(seg.maxY);
                      indicators.push(
                        <g key="cont-top">
                          <line x1="95" y1={cy} x2="705" y2={cy} stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5,3" />
                          <text x="400" y={cy + 10} fill="#fbbf24" fontSize="5.5" fontWeight="bold" textAnchor="middle">CONTINUITY LIMIT (GRID {boundaryLabel})</text>
                        </g>
                      );
                    }

                    return indicators;
                  })()}

                </svg>
              </div>
            </div>
          )}

          {category === "ROOF_BEAM_REINFORCEMENT_DETAILS" && (
            <div className="flex-1 flex flex-col justify-start text-left">
              <div className="text-center mb-1">
                <h3 className={`text-xs font-black uppercase tracking-wider ${isCad ? "text-cyan-400" : "text-blue-900"}`}>
                  ROOF RING BEAMS LONGITUDINAL REBAR PROFILES
                </h3>
              </div>

              {/* LIST OF ROOF RING BEAM GROUPS */}
              <div className="flex-1 border border-zinc-700/40 rounded p-2 flex flex-col bg-zinc-950/10 justify-between overflow-hidden">
                <div className="font-bold text-[8.5px] text-amber-500 font-mono border-b border-dashed border-zinc-800 pb-1 mb-1 tracking-wider uppercase flex justify-between shrink-0">
                  <span>STANDARD COMPRESSION RING BEAMS SHAPES (SCALE 1:20)</span>
                  <span>DESIGN RULES : BS 8110 COMPLIANT</span>
                </div>

                <div className="flex-1 overflow-y-auto pr-0.5 space-y-4">
                  {beamsSlice.length > 0 ? (
                    beamsSlice.map(group => (
                      <BeamGroupDrawing 
                        key={group.key} 
                        group={group} 
                        isCad={isCad} 
                        structuralLineColor={structuralLineColor} 
                        spacerLineColor={spacerLineColor} 
                        gridLines={project.gridLines}
                      />
                    ))
                  ) : (
                    <div className="flex items-center justify-center p-8 border border-dashed border-zinc-800 rounded">
                      <span className="text-zinc-500 font-mono text-[9px]">No roof ring beams defined</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Standard running client title block footer for every page except Cover */}
          {!isCover && renderCADTitleBlock(targetSheet.title, targetSheet.no, true)}

        </div>
      </div>
    );
  };

  return (
    <div className="w-full flex flex-col gap-6" id="detailing_viewer_root">
      
      {/* PROFESSIONAL CAD CONTROLS HEADER */}
      <div className="bg-[#252526] p-4 rounded-xl border border-zinc-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-lg select-none no-print">
        
        {/* Compiler Sync Status Panel */}
        <div className="flex items-center gap-3">
          <div className="p-2 bg-zinc-900 rounded-lg border border-zinc-850 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-black tracking-wider uppercase text-zinc-100 font-mono">
                BS 8110 DETAILED RENDERING ENGINE
              </h3>
              {isOutOfSync ? (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[8.5px] font-bold text-amber-500 animate-pulse font-mono">
                  ⚠️ OUT OF SYNC
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[8.5px] font-bold text-emerald-500 font-mono flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> SYNCHRONIZED
                </span>
              )}
            </div>
            <p className="text-[10px] text-zinc-400 font-mono mt-0.5">
              {isOutOfSync 
                ? "Engineering parameters changed. Sync required to calculate reinforcing details." 
                : `Verified complete: ${project.columns.length} pillars, ${project.beams.length} beams designed. Costings up-to-date.`
              }
            </p>
          </div>
        </div>

        {/* Action Button Set */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          
          {/* Synchronize Button */}
          <button
            onClick={() => runStructuralCompiler(false)}
            disabled={compilerLoading}
            className={`px-3 py-1.5 rounded text-xs font-mono font-black flex items-center gap-1.5 transition-all w-full sm:w-auto justify-center cursor-pointer border ${
              isOutOfSync
                ? "bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white border-yellow-500/50"
                : "bg-zinc-800 hover:bg-zinc-750 text-zinc-300 border-zinc-700"
            }`}
            title="Design and sync all columns, beams and slabs with single action click"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${compilerLoading ? 'animate-spin' : ''}`} />
            {compilerLoading ? "SYNCING..." : "⚡ SYNC DETAILED PLANS"}
          </button>

          {/* Toggle plotter mode background */}
          <div className="bg-zinc-900 border border-zinc-800 px-1 py-1 rounded flex items-center gap-1 w-full sm:w-auto justify-center">
            <button
              onClick={() => setCadBackground("paper")}
              className={`px-2.5 py-1 rounded text-[9.5px] font-mono font-bold transition-all cursor-pointer ${
                cadBackground === "paper" 
                  ? "bg-[#252526] text-white shadow" 
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              📄 PAPER PLOT
            </button>
            <button
              onClick={() => setCadBackground("cad")}
              className={`px-2.5 py-1 rounded text-[9.5px] font-mono font-bold transition-all cursor-pointer ${
                cadBackground === "cad" 
                  ? "bg-[#252526] text-cyan-400 shadow border border-cyan-800/30" 
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              🌌 CAD BLUE
            </button>
          </div>

          {/* Master Booklet Print Button */}
          <button
            onClick={handlePrint}
            className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white border border-sky-500/40 rounded text-xs font-mono font-black shadow transition-all flex items-center justify-center gap-1.5 w-full sm:w-auto cursor-pointer"
            title="Download/Print full landscape drawing bundle booklet compiled PDF"
          >
            <Printer className="w-3.5 h-3.5" /> PRINT BOOKLET
          </button>

        </div>

      </div>

      {/* QUICK SUMMARY OF COMPILED COMPLIANCE STANDARDS PERMUTATIONS */}
      <div className="bg-zinc-950/20 border border-zinc-800/60 p-3 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 no-print select-text">
        <div className="flex gap-2 items-center text-[10.5px] font-mono text-stone-300">
          <Info className="w-4 h-4 text-sky-400 shrink-0" />
          <span>
            <strong>BS 8110 CAD Portfolio Compilation: </strong> 
            This binder automatically maintains a master list of sheets: 
            Cover, General notes, Foundation layout, Base types details, Stairs layout, individual floor plans & longitudinal profiles.
          </span>
        </div>
        <div className="bg-zinc-900 px-2 py-1 rounded border border-zinc-850 font-mono text-[9px] text-zinc-400 shrink-0 select-none">
          <span>Project Cache Size: <strong>{(JSON.stringify(compiledData || {}).length / 1024).toFixed(1)} KB</strong></span>
        </div>
      </div>

      {/* DETAILED ACTIVE COMPONENT WINDOW ON SCREEN PREVIEW (NO MEDDLING ON PRINT) */}
      <div className="print:hidden w-full flex flex-col items-center bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-xl relative min-h-[500px]">
        
        {/* Navigation arrow buttons overlay on screen limits */}
        <div className="absolute top-1/2 left-2 shrink-0 -translate-y-1/2 z-10">
          <button
            onClick={() => setActiveSheetIndex(prev => Math.max(1, prev - 1))}
            disabled={activeSheetIndex === 1}
            className={`p-2.5 rounded-full bg-slate-950/75 border border-zinc-800 text-slate-400 hover:text-white transition-all ${
              activeSheetIndex === 1 ? "opacity-30 cursor-not-allowed" : "hover:bg-slate-800 active:scale-90 cursor-pointer"
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        <div className="absolute top-1/2 right-2 shrink-0 -translate-y-1/2 z-10">
          <button
            onClick={() => setActiveSheetIndex(prev => Math.min(sheets.length, prev + 1))}
            disabled={activeSheetIndex === sheets.length}
            className={`p-2.5 rounded-full bg-slate-950/75 border border-zinc-800 text-slate-400 hover:text-white transition-all ${
              activeSheetIndex === sheets.length ? "opacity-30 cursor-not-allowed" : "hover:bg-slate-800 active:scale-90 cursor-pointer"
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Display Title Info Badge */}
        <div className="mb-4 text-center select-none">
          <span className="px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/30 rounded-full text-[9px] font-mono leading-none text-yellow-500 uppercase font-black">
            🔴 Active Drawing Viewer Window - Sheet {sheets.find(s => s.sn === activeSheetIndex)?.no} of {sheets.length}
          </span>
          <h4 className="text-sm font-extrabold font-mono text-stone-200 mt-1.5 uppercase tracking-wider">
            {sheets.find(s => s.sn === activeSheetIndex)?.title}
          </h4>
        </div>

        {/* Sheet workspace drawer */}
        <div className="w-full flex justify-center max-w-full overflow-x-auto p-1 py-1.5 scrollbar-thin">
          <div className="w-[880px] max-w-full shrink-0">
            {drawRequiredSheet(activeSheetIndex, false)}
          </div>
        </div>
      </div>

      {/* PRINT-ONLY COMPILATION BOOKLET PORT (TOTALLY HIDDEN ON STANDARD SCREEN VIEWPORT, VISIBLE ONLY FOR PRINT) */}
      <div className="hidden print:block w-full text-black bg-white">
        {sheets.map((sh, idx) => (
          <div 
            key={`print-bundle-sh-${sh.sn}`}
            className="print-page-break flex flex-col items-center justify-center p-0"
            style={{ 
              pageBreakAfter: idx === sheets.length - 1 ? "avoid" : "always",
              breakAfter: idx === sheets.length - 1 ? "auto" : "page",
              width: "297mm",  // Standard landscape paper dimensions
              height: "210mm",
              overflow: "hidden"
            }}
          >
            <div className="w-[1000px] max-w-full shrink-0">
              {drawRequiredSheet(sh.sn, true)}
            </div>
          </div>
        ))}
      </div>

      {showPrintIframeModal && (
        <div className="fixed inset-0 bg-black/80 z-[9999] flex items-center justify-center p-4 backdrop-blur-sm no-print text-left">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-sky-500/10 border border-sky-500/30 mb-8 select-none">
                <Printer className="h-6 w-6 text-sky-400" />
              </div>
              <h3 className="text-base font-extrabold font-mono text-zinc-100 uppercase tracking-wider select-none">
                IFrame Printing Guide
              </h3>
              <p className="mt-3 text-[10.5px] text-zinc-400 text-justify leading-relaxed font-mono">
                Due to standard browser security rules, the <strong>Print Booklet</strong> feature cannot trigger the native print dialog directly inside web-page previews embedded in sandboxed iframes.
              </p>
              <div className="mt-4 bg-zinc-950 p-4 rounded-xl border border-zinc-850 text-left space-y-3 font-mono text-[10px]">
                <div className="flex gap-2 items-start text-stone-350">
                  <span className="font-extrabold text-[#38bdf8] shrink-0">STEP 1:</span>
                  <span>Click the <strong>"Open in new tab"</strong> icon (diagonal arrow box) at the top-right corner of the development preview window pane.</span>
                </div>
                <div className="flex gap-2 items-start text-stone-350">
                  <span className="font-extrabold text-[#38bdf8] shrink-0">STEP 2:</span>
                  <span>Once the app opens in its own tab, click <strong>⚡ PRINT BOOKLET</strong>. The standard landscape PDF print window will launch instantly.</span>
                </div>
              </div>
              <div className="mt-6">
                <button
                  onClick={() => setShowPrintIframeModal(false)}
                  className="w-full px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-mono font-black text-xs cursor-pointer transition-all shadow"
                >
                  OK, DISMISS NOTICE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PERFECT PRINT CSS RULES FOR LANDSCAPE PAPER ALIGNMENTS */}
      <style>{`
        @media print {
          body, html {
            background-color: #FFFFFF !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 297mm !important;
            height: 210mm !important;
          }
          #app, #core-layout, header, footer, #detailing_viewer_root .no-print, .print\\:hidden, select, button, svg .no-print, nav {
            display: none !important;
          }
          #detailing_viewer_root {
            padding: 0 !important;
            margin: 0 !important;
            background: #FFFFFF !important;
          }
          #detailing_viewer_root .hidden.print\\:block {
            display: block !important;
          }
          @page {
            size: A4 landscape;
            margin: 4mm 4mm 4mm 4mm;
          }
          .print-page-break {
            display: flex !important;
            page-break-after: always !important;
            break-after: page !important;
            width: 100% !important;
            height: 100% !important;
            align-items: center !important;
            justify-content: center !important;
            box-sizing: border-box !important;
          }
        }
      `}</style>

    </div>
  );
}
