/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  Project, 
  Beam, 
  Column, 
  Slab, 
  BlockType, 
  BeamCalcResult, 
  ColumnCalcResult, 
  SlabCalcResult,
  FootingCalcResult,
  MaterialProperties
} from "../types";

// Standard weights / structural properties of reinforcing steel bars in Nigeria (BS 8110 / BS 4449 Standard)
export const BAR_DIAMETERS = [8, 10, 12, 16, 20, 25, 32];

export function getBarWeightPerMeter(dia: number): number {
  // Nominal mass per meter: kg/m = d^2 / 162
  return (dia * dia) / 162.0;
}

export function getBarArea(dia: number): number {
  // Area = pi * d^2 / 4
  return (Math.PI * dia * dia) / 4.0;
}

/**
 * Gets the unit load of local block walls in Nigerian civil engineering practice.
 * Value represents pressure per m² of wall face, including plaster on both sides (typically 12-15mm screed/plaster).
 */
export function getBlockWallUnitWeight(type: BlockType): number {
  switch (type) {
    case BlockType.HOLLOW_9_INCH: // Standard 225mm hollow sandcrete blocks, very common in Nigeria
      return 3.0; // kN/m²
    case BlockType.HOLLOW_6_INCH: // Standard 150mm hollow sandcrete blocks
      return 2.1; // kN/m²
    case BlockType.SOLID_9_INCH: // 225mm solid sandcrete blocks (used for foundations and load-bearing ground floors)
      return 4.5; // kN/m²
    case BlockType.LIGHTWEIGHT:
      return 1.2; // kN/m²
    case BlockType.NONE:
    default:
      return 0.0;
  }
}

/**
 * Solves slab loading, bending moments, rebar, deflection, and outputs quantities.
 * Follows BS 8110-1:1997 code formulas.
 */
export function designSlab(slab: Slab, gridLines: any[], mats: MaterialProperties): SlabCalcResult {
  const { thickness, finishesLoad, partitionLoad, liveLoad } = slab;
  
  // Find dimensions
  const spans = getSlabBoundarySpans(slab, gridLines);
  const Lx = Math.min(spans.spanX, spans.spanY); // Short span length
  const Ly = Math.max(spans.spanX, spans.spanY); // Long span length
  const aspectRatio = Ly / Lx;

  const h = thickness; // slab depth e.g. 150mm
  const d = h - mats.coverSlab - 6; // effective depth (assuming 10mm or 12mm bar size, d = h - cover - bar_dia/2)

  // 1. Loading Calculation (dead load - Gk, live load - Qk)
  const selfWeight = (h / 1000) * mats.concreteDensity; // e.g. 0.15 * 25 = 3.75 kN/m²
  const Gk = selfWeight + finishesLoad + partitionLoad; // Dead load
  const Qk = liveLoad; // Live load

  // Design Load n: ULS loading combinations per BS 8110 = 1.4Gk + 1.6Qk
  const n = 1.4 * Gk + 1.6 * Qk;

  // 2. Moment Coefficient Estimation (BS 8110 Table 3.13)
  // For simply supported, single panel
  let M_short_span = 0;
  let isTwoWay = aspectRatio <= 2.0;
  
  if (isTwoWay) {
    // Two-way slab moment calculations
    // Moment coefficients for simply supported on four edges (Table 3.13)
    // alpha_sx and alpha_sy
    const r = parseFloat(aspectRatio.toFixed(1));
    let alpha_sx = 0.062; // fallback
    if (r <= 1.0) alpha_sx = 0.062;
    else if (r <= 1.1) alpha_sx = 0.074;
    else if (r <= 1.2) alpha_sx = 0.084;
    else if (r <= 1.3) alpha_sx = 0.093;
    else if (r <= 1.4) alpha_sx = 0.099;
    else if (r <= 1.5) alpha_sx = 0.104;
    else if (r <= 1.75) alpha_sx = 0.113;
    else alpha_sx = 0.122; // r = 2.0

    const alpha_sy = 0.062; // constant for simply supported short/long ratio at 1.0
    M_short_span = alpha_sx * n * Lx * Lx;
  } else {
    // One-way slab: M = w L^2 / 8
    M_short_span = (n * Lx * Lx) / 8;
  }

  // 3. Reinforcement calculation (BS 8110-1 formula)
  // K = M / (fcu * b * d^2) where b = 1000mm (per meter strip)
  const b = 1000;
  const M_Nmm = M_short_span * 1e6; // kNm to Nmm
  const K = M_Nmm / (mats.fcu * b * d * d);
  
  // Limiting K = 0.156
  const K_prime = 0.156;
  if (K > K_prime) {
    return {
      deadLoadCombined: Gk,
      liveLoadCombined: Qk,
      designLoad: n,
      maxMoment: M_short_span,
      reqSteelArea: 0,
      provBottomRebar: "REDESIGN SLAB COVER/DEPTH",
      provTopRebarSupport: "Y10 @ 250",
      concreteVolume: (Lx * Ly * h) / 1000,
      rebarWeightKg: 0,
      formworkArea: Lx * Ly,
      deflectionRatio: 0,
      status: "FAIL",
      message: `Slab depth is too thin! K (${K.toFixed(3)}) exceeds limit K' (${K_prime}). Increase slab thickness.`
    };
  }

  // Lever arm z = d * [0.5 + sqrt(0.25 - K/0.9)] <= 0.95d
  const leverArmRatio = Math.min(0.95, 0.5 + Math.sqrt(0.25 - K / 0.9));
  const z = d * leverArmRatio;

  // Req Steel Area As = M / (0.95 * fy * z)
  let As_req = M_Nmm / (0.95 * mats.fy * z);

  // Minimum steel area check = 0.13% * b * h (High yield steel fy = 410 or 460)
  const minSteelArea = 0.0013 * b * h;
  if (As_req < minSteelArea) {
    As_req = minSteelArea;
  }

  // Bar selection: 12mm or 10mm reinforcement is typical for slabs in Nigeria
  let selectedBarSize = slab.customBarSize || (thickness <= 125 ? 10 : 12);

  const singleBarArea = getBarArea(selectedBarSize);
  // Spacing spacing = (singleBarArea * 1000) / As_req
  let spacing = slab.customBarSpacing || Math.floor((singleBarArea * b) / As_req);
  
  if (!slab.customBarSpacing) {
    // Round down to standard spacing increments: 150, 200, 250, 300
    if (spacing > 300) spacing = 300;
    else if (spacing > 250) spacing = 250;
    else if (spacing > 200) spacing = 200;
    else if (spacing > 175) spacing = 175;
    else if (spacing > 150) spacing = 150;
    else if (spacing > 125) spacing = 125;
    else if (spacing > 100) spacing = 100;
    else {
      spacing = 100; // Minimum limit or redesign
    }
  }

  const provBottomRebarStr = `Y${selectedBarSize} @ ${spacing} c/c`;
  const provTopRebarSupportStr = `Y10 @ 250 c/c (Distribution)`;

  // Actual steel area provided per meter strip
  const As_prov = (singleBarArea * 1000) / spacing;
  const passesMainReinforcement = As_prov >= As_req;

  // Deflection check: span/depth ratio limit
  // Allowable span-to-depth ratio for simply supported slab = 20
  // Modification factor due to tension reinforcement: MF = 0.55 + (477 - fs)/(120*(0.9 + M / (b*d²))) <= 2.0
  const fs = (2 / 3) * mats.fy * (As_req / As_prov);
  const m_ratio = M_Nmm / (b * d * d);
  const modFactor = Math.min(2.0, 0.55 + (477 - fs) / (120 * (0.9 + m_ratio)));
  const allowableRatio = 20 * modFactor;
  const actualRatio = (Lx * 1000) / d;

  const passesDeflection = actualRatio <= allowableRatio;

  // Quantities calculations
  const vol = Lx * Ly * (h / 1000); // m³
  
  // Rebar weight calculation:
  // Main reinforcement (running Lx span, plus laps/curtails) + Distribution (running Ly span)
  // Lx steel: number of bars = (Ly / (spacing / 1000)) + 1. Total length = count * Lx
  const bxCount = Math.ceil(Ly / (spacing / 1000)) + 1;
  const totalLengthMain = bxCount * Lx * 1.1; // 10% for anchorage/hooks
  const weightMain = totalLengthMain * getBarWeightPerMeter(selectedBarSize);

  // Distribution reinforcement: Y10 @ 250 c/c
  const byCount = Math.ceil(Lx / (250 / 1000)) + 1;
  const totalLengthDist = byCount * Ly * 1.1;
  const weightDist = totalLengthDist * getBarWeightPerMeter(10);
  
  const totalSlabWeight = weightMain + weightDist;
  const shutteringArea = Lx * Ly; // bottom formwork only (side formwork is small)

  return {
    deadLoadCombined: parseFloat(Gk.toFixed(2)),
    liveLoadCombined: parseFloat(Qk.toFixed(2)),
    designLoad: parseFloat(n.toFixed(2)),
    maxMoment: parseFloat(M_short_span.toFixed(2)),
    reqSteelArea: parseFloat(As_req.toFixed(0)),
    provBottomRebar: provBottomRebarStr,
    provTopRebarSupport: provTopRebarSupportStr,
    concreteVolume: parseFloat(vol.toFixed(3)),
    rebarWeightKg: parseFloat(totalSlabWeight.toFixed(1)),
    formworkArea: parseFloat(shutteringArea.toFixed(2)),
    deflectionRatio: parseFloat((actualRatio / allowableRatio).toFixed(2)),
    status: passesDeflection && passesMainReinforcement ? "PASS" : "FAIL",
    message: !passesMainReinforcement
      ? `Main reinforcement is insufficient: provided ${As_prov.toFixed(0)} mm²/m is less than required ${As_req.toFixed(0)} mm²/m. Increase bar size or reduce spacing.`
      : passesDeflection
        ? `Slab preliminary checks passed. Deflection ratio ${actualRatio.toFixed(1)} is within the allowable limit ${allowableRatio.toFixed(1)}.`
        : `Deflection check FAILED (Actual ratio ${actualRatio.toFixed(1)} > Allowable ${allowableRatio.toFixed(1)}). Please increase slab depth.`
  };
}

/**
 * Perform real-time loading and detailing check on active beam
 */
export function designBeam(beam: Beam, sls: Slab[], gridLines: any[], mats: MaterialProperties): BeamCalcResult {
  let span = beam.spanLength;
  if (beam.isCurved) {
    const chord = beam.spanLength;
    const bulge = beam.curveBulge !== undefined ? beam.curveBulge : 0.5;
    if (bulge > 0 && chord > 0) {
      // Rigorous structural engineering calculation of circular arc length from chord and bulge geometry
      const R = (chord * chord) / (8 * bulge) + bulge / 2;
      const angle = 2 * Math.asin(chord / (2 * R));
      span = R * angle;
    }
  }
  
  // 1. Calculations elements dead load:
  // Beam self-weight: b(m) * h(m) * 25 kN/m³
  const b = beam.width;
  const h = beam.depth;
  const selfWeight = (b / 1000) * (h / 1000) * mats.concreteDensity; // e.g. 0.225 * 0.45 * 25 = 2.53 kN/m

  // Blockwork load: kN/m² face * height
  const blockWeightSqM = getBlockWallUnitWeight(beam.blockWallType);
  const wallLoad = blockWeightSqM * beam.wallHeight; // e.g. 3.0 * 2.7 = 8.1 kN/m

  // Slab tributary loading:
  // If adjacent to slabs, we aggregate slab dead and live loading.
  let slabGkContribution = 0;
  let slabQkContribution = 0;

  sls.forEach(slab => {
    if (isSlabAdjacentToBeam(slab, beam, gridLines)) {
      // Find slab sizes
      const slabSpans = getSlabBoundarySpans(slab, gridLines);
      const Lx = Math.min(slabSpans.spanX, slabSpans.spanY);
      const Ly = Math.max(slabSpans.spanX, slabSpans.spanY);
      
      const slabDepth = slab.thickness;
      const slabSelfWeight = (slabDepth / 1000) * mats.concreteDensity;
      const sGk = slabSelfWeight + slab.finishesLoad + slab.partitionLoad;
      const sQk = slab.liveLoad;

      // Equivalent load distributed to long or short span based on BS 8110
      // Is this beam on the short span or long span of the slab?
      const isShortSpan = Math.abs(beam.spanLength - Lx) < 0.2; // roughly short span boundary

      if (isShortSpan) {
        // Short span gathers triangular distribution: w_eq = n * Lx / 3
        slabGkContribution += (sGk * Lx) / 3;
        slabQkContribution += (sQk * Lx) / 3;
      } else {
        // Long span gathers trapezoidal distribution: w_eq = n * Lx / 6 * (3 - (Lx/Ly)²)
        const ratio = Lx / Ly;
        const coef = (3 - ratio * ratio) / 6;
        slabGkContribution += sGk * Lx * coef;
        slabQkContribution += sQk * Lx * coef;
      }
    }
  });

  // Total dead and live loads per meter run
  const totalGk = selfWeight + wallLoad + beam.additionalDeadLoad + slabGkContribution;
  const totalQk = beam.additionalLiveLoad + slabQkContribution;

  // Ultimate Design Load w_uls = 1.4Gk + 1.6Qk
  const w_uls = 1.4 * totalGk + 1.6 * totalQk;

  // 2. Structural Analysis
  // Simply supported assumption: Max Moment = w L^2 / 8, Max Shear = w L / 2
  const maxMoment = (w_uls * span * span) / 8;
  const maxShear = (w_uls * span) / 2;

  // Effective depth d
  const assumedMainBar = 16;
  const assumedLinkBar = 10;
  const d = h - mats.coverBeam - assumedLinkBar - (assumedMainBar / 2); // effective depth

  // Design of Reinforcement
  const M_Nmm = maxMoment * 1e6;
  const K = M_Nmm / (mats.fcu * b * d * d);

  const K_prime = 0.156; // BS 8110 balanced design limit
  if (K > K_prime) {
    return {
      spanSelfWeight: parseFloat(selfWeight.toFixed(2)),
      wallLoad: parseFloat(wallLoad.toFixed(2)),
      slabTributaryLoad: parseFloat((slabGkContribution + slabQkContribution).toFixed(2)),
      totalDesignLoad: parseFloat(w_uls.toFixed(2)),
      maxBendingMoment: parseFloat(maxMoment.toFixed(2)),
      maxShearForce: parseFloat(maxShear.toFixed(2)),
      effectiveDepth: Math.round(d),
      kValue: parseFloat(K.toFixed(3)),
      leverArm: 0,
      reqSteelAreaMain: 0,
      provSteelAreaMidSpan: "FAIL: INCREASE DEPTH",
      provSteelAreaSupport: "Y12 hanger",
      linkDetails: "Y10 @ 150 c/c",
      concreteVolume: (b * h * span * 1e-6),
      rebarWeightKg: 0,
      formworkArea: (2 * (h / 1000) + (b / 1000)) * span,
      status: "REDESIGN",
      message: `Bending moment is too high! K (${K.toFixed(3)}) > K' (${K_prime}). Concrete section compression failure. Increase width or depth (such as from 225x450 to 225x600, common in Nigeria).`
    };
  }

  const leverArmRatio = Math.min(0.95, 0.5 + Math.sqrt(0.25 - K / 0.9));
  const z = d * leverArmRatio;

  // Steel area required
  let As_req = M_Nmm / (0.95 * mats.fy * z);

  // Minimum main tension steel check = 0.13% of b * h for rectangular beam
  const minSteel = 0.0013 * b * h;
  if (As_req < minSteel) {
    As_req = minSteel;
  }

  // Bar detailing selector: 
  // We recommend standard Nigerian bar counts (typically bars are paired: 2Y16, 3Y16, 4Y16, 2Y20, 3Y20, 4Y20)
  let bestCount = beam.customMainBarCount || 2;
  let bestSize = beam.customMainBarSize || 16;
  let acceptableBarPicked = false;

  if (!beam.customMainBarSize && !beam.customMainBarCount) {
    const barSizesToTry = [12, 16, 20, 25];
    for (const barSize of barSizesToTry) {
      const barArea = getBarArea(barSize);
      for (let count = 2; count <= 6; count++) {
        const provArea = barArea * count;
        if (provArea >= As_req) {
          bestCount = count;
          bestSize = barSize;
          acceptableBarPicked = true;
          break;
        }
      }
      if (acceptableBarPicked) break;
    }
  } else {
    if (beam.customMainBarSize && !beam.customMainBarCount) {
      const barArea = getBarArea(beam.customMainBarSize);
      bestCount = Math.max(2, Math.ceil(As_req / barArea));
    } else if (!beam.customMainBarSize && beam.customMainBarCount) {
      const count = beam.customMainBarCount;
      const neededBarArea = As_req / count;
      const barSizes = [12, 16, 20, 25];
      bestSize = barSizes.find(s => getBarArea(s) >= neededBarArea) || 25;
    }
  }

  const provSteelMidSpan = `${bestCount}Y${bestSize}`;
  const provSteelSupport = `2Y12 (Hanger Bars)`; // support carries tension only in continuous, but for simple we provide standard compression hangers

  // Shear reinforcement design:
  // Design Shear Stress v = V / (b*d)
  const v = (maxShear * 1000) / (b * d);
  // Shear capacity of concrete vc (approximation based on BS 8110 Table 3.8)
  const As_prov = getBarArea(bestSize) * bestCount;
  const steelPercentage = (100 * As_prov) / (b * d);
  // simplified design table formula for C20 concrete:
  // v_c = 0.79 * (100 * As / (b*d))^(1/3) * (400/d)^(1/4) / 1.25
  const d_factor = Math.min(2.0, Math.pow(400 / d, 0.25));
  let vc = 0.79 * Math.pow(Math.min(3.0, steelPercentage), 1/3) * d_factor / 1.25;
  if (mats.fcu > 20) {
    vc = vc * Math.pow(mats.fcu / 20, 1/3); // scale capacity with grade
  }

  let linkSpacing = beam.customLinkSpacing || 200; // standard spacing in Nigeria is 200mm c/c or 150mm near supports.
  let linkSize = beam.customLinkSize || 10; // Y10 standard size for beams in Nigeria, Y8 is also used.
  
  // Shear stress crushing limit check under BS 8110
  const maxShearLimit = Math.min(5.0, 0.8 * Math.sqrt(mats.fcu));
  if (v > maxShearLimit) {
    return {
      spanSelfWeight: parseFloat(selfWeight.toFixed(2)),
      wallLoad: parseFloat(wallLoad.toFixed(2)),
      slabTributaryLoad: parseFloat((slabGkContribution + slabQkContribution).toFixed(2)),
      totalDesignLoad: parseFloat(w_uls.toFixed(2)),
      maxBendingMoment: parseFloat(maxMoment.toFixed(2)),
      maxShearForce: parseFloat(maxShear.toFixed(2)),
      effectiveDepth: Math.round(d),
      kValue: parseFloat(K.toFixed(3)),
      leverArm: Math.round(z),
      reqSteelAreaMain: parseFloat(As_req.toFixed(0)),
      provSteelAreaMidSpan: "SHEAR CRUSHING FAILURE",
      provSteelAreaSupport: "Y12 hanger",
      linkDetails: "RE-DIMENSION BEAM",
      concreteVolume: (b * h * span * 1e-6),
      rebarWeightKg: 0,
      formworkArea: (2 * (h / 1000) + (b / 1000)) * span,
      status: "REDESIGN",
      message: `Shear web capacity failure! Shear stress v (${v.toFixed(2)} N/mm²) exceeds limit of ${maxShearLimit.toFixed(2)} N/mm². Increase beam depth or width.`
    };
  }

  if (!beam.customLinkSpacing && !beam.customLinkSize) {
    if (v <= vc + 0.4) {
      // Provide nominal shear stirrups (shear links)
      // Asv / sv = 0.4 * b / (0.95 * fyv)
      const Asv_min = (0.4 * b * linkSpacing) / (0.95 * mats.fyv);
      const linkArea = 2 * getBarArea(8); // double legged links e.g. Y8 links or Y10
      if (linkArea >= Asv_min) {
        linkSize = 8;
        linkSpacing = 200;
      } else {
        linkSize = 10;
        linkSpacing = 200;
      }
    } else {
      // Design links required
      // Asv / sv = b * (v - vc) / (0.95 * fyv)
      const reqAsvPerSv = (b * (v - vc)) / (0.95 * mats.fyv);
      // Find matching link spacing
      const y10LinkArea = 2 * getBarArea(10); // 157 mm²
      linkSpacing = Math.floor(y10LinkArea / reqAsvPerSv);
      if (linkSpacing > 300) linkSpacing = 250;
      linkSpacing = Math.max(100, Math.min(linkSpacing, 250)); // cap spacing rules
      linkSize = 10;
    }
  }

  const linkStringDetails = `2-Legged Y${linkSize} @ ${Math.round(linkSpacing / 25) * 25} c/c`;

  if (As_prov < As_req) {
    return {
      spanSelfWeight: parseFloat(selfWeight.toFixed(2)),
      wallLoad: parseFloat(wallLoad.toFixed(2)),
      slabTributaryLoad: parseFloat((slabGkContribution + slabQkContribution).toFixed(2)),
      totalDesignLoad: parseFloat(w_uls.toFixed(2)),
      maxBendingMoment: parseFloat(maxMoment.toFixed(2)),
      maxShearForce: parseFloat(maxShear.toFixed(2)),
      effectiveDepth: Math.round(d),
      kValue: parseFloat(K.toFixed(3)),
      leverArm: Math.round(z),
      reqSteelAreaMain: parseFloat(As_req.toFixed(0)),
      provSteelAreaMidSpan: provSteelMidSpan,
      provSteelAreaSupport: provSteelSupport,
      linkDetails: linkStringDetails,
      concreteVolume: parseFloat((b * h * span * 1e-6).toFixed(3)),
      rebarWeightKg: 0,
      formworkArea: parseFloat(((2 * h / 1000 + b / 1000) * span).toFixed(2)),
      status: "REDESIGN",
      message: `Main reinforcement is insufficient: provided ${As_prov.toFixed(0)} mm² is less than required ${As_req.toFixed(0)} mm². Increase bar size or count.`
    };
  }

  // Quantities computations
  const bM = b / 1000;
  const hM = h / 1000;
  const concreteVol = bM * hM * span; // m³
  const shutteringArea = (2 * hM + bM) * span; // sides + bottom shuttering m²

  // Reinforcement Weight (kg):
  // Tension steel: bestCount bars of bestSize over span length (adding 300mm anchor each side)
  const tensionRebarLength = bestCount * (span + 0.6);
  const tensionWeight = tensionRebarLength * getBarWeightPerMeter(bestSize);

  // Hanger reinforcement steel: 2 bars of size Y12
  const hangerRebarLength = 2 * (span + 0.6);
  const hangerWeight = hangerRebarLength * getBarWeightPerMeter(12);

  // Link steel: loop perimeter is ~ 2 * (h - 50) + 2 * (b - 50) + hook (100mm)
  const linkLength = (2 * (h - 50) + 2 * (b - 50) + 100) / 1000; // m
  const linkCount = Math.ceil((span * 1000) / linkSpacing) + 1;
  const linkWeight = linkCount * linkLength * getBarWeightPerMeter(linkSize);

  const totalSteelWeight = tensionWeight + hangerWeight + linkWeight;

  return {
    spanSelfWeight: parseFloat(selfWeight.toFixed(2)),
    wallLoad: parseFloat(wallLoad.toFixed(2)),
    slabTributaryLoad: parseFloat((slabGkContribution + slabQkContribution).toFixed(2)),
    totalDesignLoad: parseFloat(w_uls.toFixed(2)),
    maxBendingMoment: parseFloat(maxMoment.toFixed(2)),
    maxShearForce: parseFloat(maxShear.toFixed(2)),
    effectiveDepth: Math.round(d),
    kValue: parseFloat(K.toFixed(3)),
    leverArm: Math.round(z),
    reqSteelAreaMain: parseFloat(As_req.toFixed(0)),
    provSteelAreaMidSpan: provSteelMidSpan,
    provSteelAreaSupport: provSteelSupport,
    linkDetails: linkStringDetails,
    concreteVolume: parseFloat(concreteVol.toFixed(3)),
    rebarWeightKg: parseFloat(totalSteelWeight.toFixed(1)),
    formworkArea: parseFloat(shutteringArea.toFixed(2)),
    status: "PASS",
    message: `Beam designed successfully. Main steel: ${provSteelMidSpan} provided (Required = ${As_req.toFixed(0)} mm²). Shear Links: ${linkStringDetails} conforms to BS 8110.`
  };
}

/**
 * Calculates the local floor-only axial load for a single column (not including levels above).
 */
export function calculateFloorOnlyColumnLoads(
  column: Column,
  beams: Beam[],
  sls: Slab[],
  gridLines: any[],
  mats: MaterialProperties
): { Gk: number; Qk: number } {
  const b = column.width;
  const h = column.depth;
  const height = column.height;
  
  // 1. Column vertical self weight: Volume(m³) * density (kN/m³)
  let Gk = (b / 1000) * (h / 1000) * height * mats.concreteDensity;
  let Qk = 0;

  // Filter beams and slabs to ONLY the column's level
  const levelBeams = beams.filter(bm => bm.levelId === column.levelId);
  const levelSlabs = sls.filter(s => s.levelId === column.levelId);

  const designArea = column.tributaryArea;

  // 2. Tributary slabs self weight and live loading
  levelSlabs.forEach(s => {
    const sSpans = getSlabBoundarySpans(s, gridLines);
    const totalSlabArea = sSpans.spanX * sSpans.spanY;
    const tributaryShare = designArea > 0 ? designArea : (totalSlabArea / 4);
    
    // Slab self-weight (thickness in meters * density) + finishes + permanent partitions
    const slabSelfWeight = (s.thickness / 1000) * mats.concreteDensity;
    const slabGk = slabSelfWeight + s.finishesLoad + s.partitionLoad;
    const slabQk = s.liveLoad;

    Gk += slabGk * tributaryShare;
    Qk += slabQk * tributaryShare;
  });

  // 3. Tributary beams self weight and wall loads
  levelBeams.forEach(bm => {
    // If the beam is connected to this column (starts or ends at the column's grid node)
    const isConnected = 
      (bm.startGridXId === column.gridXId && bm.startGridYId === column.gridYId) ||
      (bm.endGridXId === column.gridXId && bm.endGridYId === column.gridYId);
    
    if (isConnected) {
      // Beam carries half its load to this joint column
      const share = bm.spanLength / 2;
      const beamSelfW = (bm.width / 1000) * (bm.depth / 1000) * mats.concreteDensity;
      const blockWeight = getBlockWallUnitWeight(bm.blockWallType) * bm.wallHeight;
      
      Gk += (beamSelfW + blockWeight + bm.additionalDeadLoad) * share;
      Qk += bm.additionalLiveLoad * share;
    }
  });

  return { Gk, Qk };
}

/**
 * Designs standard column under axial loading.
 * Follows BS 8110-1:1997 equation 38 (Short braced columns carrying gravity load):
 * N = 0.35 * fcu * Ac + 0.67 * fy * Asc
 * Since we want to find steel content for a given load N:
 * Asc = (N - 0.35 * fcu * Ac) / (0.67 * fy - 0.35 * fcu)
 */
export function designColumn(
  column: Column,
  beams: Beam[],
  sls: Slab[],
  gridLines: any[],
  mats: MaterialProperties,
  allColumns?: Column[],
  levels?: any[]
): ColumnCalcResult {
  const b = column.width;
  const h = column.depth;
  const height = column.height;
  const Ac = b * h; // total cross sectional area mm²

  // Calculate local level floor-only loads
  const localLoads = calculateFloorOnlyColumnLoads(column, beams, sls, gridLines, mats);
  let aggregatedGk = localLoads.Gk;
  let aggregatedQk = localLoads.Qk;

  let upperLevelLoadedCount = 0;
  let accumulatedGkFromAbove = 0;
  let accumulatedQkFromAbove = 0;

  // Add cumulative loads from upper levels if structural multi-story layout exists
  if (allColumns && levels && column.levelId) {
    const currentLvl = levels.find(l => l.id === column.levelId);
    if (currentLvl) {
      allColumns.forEach(otherCol => {
        // Must be at the SAME grid intersection, but on a level with higher elevation
        if (
          otherCol.id !== column.id &&
          otherCol.gridXId === column.gridXId &&
          otherCol.gridYId === column.gridYId &&
          otherCol.levelId
        ) {
          const otherLvl = levels.find(l => l.id === otherCol.levelId);
          if (otherLvl && otherLvl.elevation > currentLvl.elevation) {
            // Calculate floor-only loads of that upper level column
            const upperLoads = calculateFloorOnlyColumnLoads(otherCol, beams, sls, gridLines, mats);
            aggregatedGk += upperLoads.Gk;
            aggregatedQk += upperLoads.Qk;
            
            accumulatedGkFromAbove += upperLoads.Gk;
            accumulatedQkFromAbove += upperLoads.Qk;
            upperLevelLoadedCount++;
          }
        }
      });
    }
  }

  // Calculate ultimate design axial load N = 1.4Gk + 1.6Qk
  const N_kN = 1.4 * aggregatedGk + 1.6 * aggregatedQk;
  const N_Newtons = N_kN * 1000;

  // BS 8110 Design Eq 3.38:
  // N = 0.35 * fcu * (Ac - Asc) + 0.67 * fy * Asc
  // N = 0.35 * fcu * Ac + Asc * (0.67 * fy - 0.35 * fcu)
  // Asc = (N - 0.35 * fcu * Ac) / (0.67 * fy - 0.35 * fcu)
  let Asc_req = (N_Newtons - 0.35 * mats.fcu * Ac) / (0.67 * mats.fy - 0.35 * mats.fcu);

  // Minimum reinforcement check for columns: Min Asc = 0.4% of total concrete area Ac
  const minAsc = 0.004 * Ac;
  if (Asc_req < minAsc) {
    Asc_req = minAsc;
  }

  // Maximum reinforcement check: Max Asc = 6.0% (clashed bars) or 4.0%
  const maxAsc = 0.06 * Ac;

  if (Asc_req > maxAsc) {
    return {
      ultimateAxialLoad: parseFloat(N_kN.toFixed(1)),
      requiredSteelArea: parseFloat(Asc_req.toFixed(0)),
      providedSteelArea: 0,
      mainBarSize: 0,
      mainBarCount: 0,
      linkSize: 8,
      linkSpacing: 200,
      steelPercentage: parseFloat(((Asc_req / Ac) * 100).toFixed(2)),
      concreteVolume: (Ac * height * 1e-6),
      rebarWeightKg: 0,
      formworkArea: (2 * (b + h) / 1000) * height,
      status: "FAIL",
      message: `Column overloaded! Over-reinforced (${((Asc_req / Ac) * 100).toFixed(1)}% > 6.0%). Increase column concrete section dimensions (e.g. 225x300 or 300x300, typical local fix).`
    };
  }

  // Bar detailing selector: columns must have symmetric bars, at least 4 bars for rectangular
  // Try Y12, Y16, Y20, Y25
  let selectedMainBarSize = column.customBarSize || 16; // Standard pillar reinforcement in Nigeria is Y16, occasionally Y12 for light bungalows or Y20/Y25 for multi-storey
  let selectedBarCount = column.customBarCount || 4;
  let steelFound = false;

  if (!column.customBarSize && !column.customBarCount) {
    const columnBarSizes = [12, 16, 20, 25];
    for (const barSize of columnBarSizes) {
      const singleBarArea = getBarArea(barSize);
      // Counts must be even: 4, 6, 8...
      for (const count of [4, 6, 8, 10, 12]) {
        const provAsc = singleBarArea * count;
        if (provAsc >= Asc_req) {
          selectedMainBarSize = barSize;
          selectedBarCount = count;
          steelFound = true;
          break;
        }
      }
      if (steelFound) break;
    }
  } else {
    if (column.customBarSize && !column.customBarCount) {
      const singleArea = getBarArea(column.customBarSize);
      selectedBarCount = Math.max(4, Math.ceil(Asc_req / singleArea));
      if (selectedBarCount % 2 !== 0) selectedBarCount += 1;
    } else if (!column.customBarSize && column.customBarCount) {
      const count = column.customBarCount;
      const neededBarArea = Asc_req / count;
      const barSizes = [12, 16, 20, 25];
      selectedMainBarSize = barSizes.find(s => getBarArea(s) >= neededBarArea) || 25;
    }
  }

  const provAscReal = getBarArea(selectedMainBarSize) * selectedBarCount;
  const pctReal = (provAscReal / Ac) * 100;

  // Shear ties (Links/Stirrups) detailing:
  // BS 8110: Main bar dia / 4, but not less than 6mm (normally Y8 or Y10 links are used).
  // Spacing: Max 12 times main bar diameter or column minor dimension
  const reqLinkDia = Math.max(8, Math.ceil(selectedMainBarSize / 4)); // Y8 or Y10 links
  const maxSpacing = Math.min(12 * selectedMainBarSize, Math.min(b, h));
  // Round link spacing to nearest 50mm e.g., 200mm, 250mm
  const finalLinkSpacing = Math.floor(maxSpacing / 50) * 50;

  if (provAscReal < Asc_req) {
    return {
      ultimateAxialLoad: parseFloat(N_kN.toFixed(1)),
      requiredSteelArea: parseFloat(Asc_req.toFixed(0)),
      providedSteelArea: parseFloat(provAscReal.toFixed(0)),
      mainBarSize: selectedMainBarSize,
      mainBarCount: selectedBarCount,
      linkSize: reqLinkDia,
      linkSpacing: finalLinkSpacing,
      steelPercentage: parseFloat(pctReal.toFixed(2)),
      concreteVolume: (Ac * height * 1e-6),
      rebarWeightKg: 0,
      formworkArea: (2 * (b + h) / 1000) * height,
      status: "FAIL",
      message: `Provided longitudinal steel (${provAscReal.toFixed(0)} mm²) is below the required area (${Asc_req.toFixed(0)} mm²). Increase the section or revise the reinforcement.`
    };
  }

  // Quantities calculation
  const concVol = (b * h * height) / 1e6; // m³
  const formwork = (2 * (b + h) / 1000) * height; // four sides wrapping column m²

  // Steel Weight (kg):
  // Main bars: count of bars * height (allowing starter lap extensions 40d = ~640mm)
  const totalMainBarLength = selectedBarCount * (height + 0.8);
  const weightMain = totalMainBarLength * getBarWeightPerMeter(selectedMainBarSize);

  // Link clips: count = height / (spacing/1000)
  const singleLinkLength = (2 * (b - 60) + 2 * (h - 60) + 120) / 1000; // m (using concrete cover 30mm on both sides, and standard hook clip length)
  const linksCountTotal = Math.ceil(height / (finalLinkSpacing / 1000)) + 1;
  const weightLinks = linksCountTotal * singleLinkLength * getBarWeightPerMeter(reqLinkDia);

  const totalColSteelWeight = weightMain + weightLinks;

  return {
    ultimateAxialLoad: parseFloat(N_kN.toFixed(1)),
    requiredSteelArea: parseFloat(Asc_req.toFixed(0)),
    providedSteelArea: parseFloat(provAscReal.toFixed(0)),
    mainBarSize: selectedMainBarSize,
    mainBarCount: selectedBarCount,
    linkSize: reqLinkDia,
    linkSpacing: finalLinkSpacing,
    steelPercentage: parseFloat(pctReal.toFixed(2)),
    concreteVolume: parseFloat(concVol.toFixed(3)),
    rebarWeightKg: parseFloat(totalColSteelWeight.toFixed(1)),
    formworkArea: parseFloat(formwork.toFixed(2)),
    status: "PASS",
    message: `Column design PASSED. Main reinforcement: ${selectedBarCount}Y${selectedMainBarSize} (steel content = ${pctReal.toFixed(1)}%). Shearing Ties: Y${reqLinkDia} @ ${finalLinkSpacing} c/c.`
  };
}

// Helper: Determine if a grid boundary slab sits adjacent to a beam
export function isSlabAdjacentToBeam(slab: Slab, beam: Beam, gridLines: any[]): boolean {
  // Beams span between grid lines start(X1, Y1) and end(X2, Y2)
  // Slabs fill bounded grid cards between (slab.gridX1, slab.gridX2) and (slab.gridY1, slab.gridY2)
  // If the beam path falls along one of the boundary borders of the slab, it is adjacent.
  
  const bGrids = [beam.startGridXId, beam.endGridXId, beam.startGridYId, beam.endGridYId];
  
  // A slab's borders are:
  // Bottom: Y1 between X1 and X2
  // Top: Y2 between X1 and X2
  // Left: X1 between Y1 and Y2
  // Right: X2 between Y1 and Y2

  // Quick bounding box verification
  const isHorizontalBeam = beam.startGridYId === beam.endGridYId;
  const isVerticalBeam = beam.startGridXId === beam.endGridXId;

  if (isHorizontalBeam) {
    const beamYId = beam.startGridYId;
    // Lies along bottom (gridY1Id) or top (gridY2Id)
    const isSlabYEdge = beamYId === slab.gridY1Id || beamYId === slab.gridY2Id;
    if (!isSlabYEdge) return false;

    // Check horizontal overlap on GridX: beam start and end coordinates fall inside or touch slab boundary
    const xCoordinates = gridLines.filter(g => g.axis === "X");
    const gSlabX1 = xCoordinates.find(g => g.id === slab.gridX1Id)?.coord || 0;
    const gSlabX2 = xCoordinates.find(g => g.id === slab.gridX2Id)?.coord || 0;

    const gBmX1 = xCoordinates.find(g => g.id === beam.startGridXId)?.coord || 0;
    const gBmX2 = xCoordinates.find(g => g.id === beam.endGridXId)?.coord || 0;

    const sMin = Math.min(gSlabX1, gSlabX2);
    const sMax = Math.max(gSlabX1, gSlabX2);
    const bMin = Math.min(gBmX1, gBmX2);
    const bMax = Math.max(gBmX1, gBmX2);

    // overlaps if intervals overlap
    return (bMin < sMax && bMax > sMin) || (Math.abs(bMin - sMin) < 0.1 && Math.abs(bMax - sMax) < 0.1);
  }

  if (isVerticalBeam) {
    const beamXId = beam.startGridXId;
    const isSlabXEdge = beamXId === slab.gridX1Id || beamXId === slab.gridX2Id;
    if (!isSlabXEdge) return false;

    // Check vertical overlap on GridY
    const yCoordinates = gridLines.filter(g => g.axis === "Y");
    const gSlabY1 = yCoordinates.find(g => g.id === slab.gridY1Id)?.coord || 0;
    const gSlabY2 = yCoordinates.find(g => g.id === slab.gridY2Id)?.coord || 0;

    const gBmY1 = yCoordinates.find(g => g.id === beam.startGridYId)?.coord || 0;
    const gBmY2 = yCoordinates.find(g => g.id === beam.endGridYId)?.coord || 0;

    const sMin = Math.min(gSlabY1, gSlabY2);
    const sMax = Math.max(gSlabY1, gSlabY2);
    const bMin = Math.min(gBmY1, gBmY2);
    const bMax = Math.max(gBmY1, gBmY2);

    return (bMin < sMax && bMax > sMin) || (Math.abs(bMin - sMin) < 0.1 && Math.abs(bMax - sMax) < 0.1);
  }

  return false;
}

// Get the actual physical width/height meters for a slab panel
export function getSlabBoundarySpans(slab: Slab, gridLines: any[]): { spanX: number; spanY: number } {
  const xGrids = gridLines.filter(g => g.axis === "X");
  const yGrids = gridLines.filter(g => g.axis === "Y");

  const x1 = xGrids.find(g => g.id === slab.gridX1Id)?.coord || 0;
  const x2 = xGrids.find(g => g.id === slab.gridX2Id)?.coord || 0;
  const y1 = yGrids.find(g => g.id === slab.gridY1Id)?.coord || 0;
  const y2 = yGrids.find(g => g.id === slab.gridY2Id)?.coord || 0;

  return {
    spanX: Math.abs(x2 - x1),
    spanY: Math.abs(y2 - y1)
  };
}

export function designFooting(
  column: Column,
  beams: Beam[],
  sls: Slab[],
  gridLines: any[],
  mats: MaterialProperties,
  allColumns?: Column[],
  levels?: any[]
): FootingCalcResult {
  // Service load: Gk + Qk (soil bearing is checked with service loads)
  const localLoads = calculateFloorOnlyColumnLoads(column, beams, sls, gridLines, mats);
  let aggregatedGk = localLoads.Gk;
  let aggregatedQk = localLoads.Qk;

  if (allColumns && levels && column.levelId) {
    const currentLvl = levels.find(l => l.id === column.levelId);
    if (currentLvl) {
      allColumns.forEach(otherCol => {
        if (
          otherCol.id !== column.id &&
          otherCol.gridXId === column.gridXId &&
          otherCol.gridYId === column.gridYId &&
          otherCol.levelId
        ) {
          const otherLvl = levels.find(l => l.id === otherCol.levelId);
          if (otherLvl && otherLvl.elevation > currentLvl.elevation) {
            const upperLoads = calculateFloorOnlyColumnLoads(otherCol, beams, sls, gridLines, mats);
            aggregatedGk += upperLoads.Gk;
            aggregatedQk += upperLoads.Qk;
          }
        }
      });
    }
  }

  const P_service = aggregatedGk + aggregatedQk; // Service axial load in kN
  const safeBearingCapacity = mats.bearingCapacity || 150; // kN/m²

  // Required Area = P_service * 1.1 (adding 10% self-weight) / safeBearingCapacity
  const reqArea = (P_service * 1.1) / safeBearingCapacity;

  // Square footing sizing rounded to nearest 100mm (min 1000mm)
  let size_mm = column.customFootingWidth || Math.ceil(Math.sqrt(Math.max(0.1, reqArea)) * 10) * 100;
  if (size_mm < 1000) size_mm = 1000;

  const width = size_mm;
  const length = size_mm;
  const provArea = (width * length) / 1000000; // m²

  // Thickness dependent on load magnitude
  let thickness = column.customFootingThickness || 300;
  if (!column.customFootingThickness) {
    if (P_service > 350) thickness = 350;
    if (P_service > 700) thickness = 400;
    if (P_service > 1100) thickness = 450;
  }

  const actualBearingPressure = P_service / provArea;

  const N_ult = 1.4 * aggregatedGk + 1.6 * aggregatedQk;
  const designPressure = N_ult / provArea; // kN/m²

  const h_col = column.depth;
  const projection = (length - h_col) / 2000; // projection in m

  const designMoment = (designPressure * projection * projection) / 2; // kNm/m

  const nominalCover = 50; // default footing cover of 50mm (Nigerian practice is 50mm-70mm for substructure elements)
  const barSize = column.customFootingBarSize || (P_service > 600 ? 16 : 12);
  const d = thickness - nominalCover - barSize / 2; // effective depth in mm

  const K = (designMoment * 1e6) / (mats.fcu * 1000 * d * d);
  let z = d * (0.5 + Math.sqrt(0.25 - Math.min(0.225, K / 0.9)));
  if (z > 0.95 * d) z = 0.95 * d;

  let reqSteelArea = (designMoment * 1e6) / (0.87 * mats.fy * z);
  const minSteelArea = 0.15 * 1000 * thickness / 100;
  if (reqSteelArea < minSteelArea) reqSteelArea = minSteelArea;

  const singleBarArea = getBarArea(barSize);
  let barSpacing = column.customFootingBarSpacing || Math.floor((1000 * singleBarArea) / reqSteelArea / 25) * 25;
  if (!column.customFootingBarSpacing) {
    if (barSpacing > 250) barSpacing = 200;
    if (barSpacing < 100) barSpacing = 100;
  }

  const provSteelArea = (1000 * singleBarArea) / barSpacing;

  // Shear checks
  const shearForceWideBeam = designPressure * (width / 1000) * Math.max(0, projection - d/1000); // kN
  const wideBeamShearStress = (shearForceWideBeam * 1000) / (width * d); // N/mm²

  const u_0 = 2 * (column.width + column.depth);
  const punchingForceFace = N_ult - designPressure * (column.width * column.depth / 1e6);
  const punchingShearStress = (punchingForceFace * 1000) / (u_0 * d); // N/mm²

  const concretePunchingCapacity = Math.min(5.0, 0.8 * Math.sqrt(mats.fcu));

  const passesBearing = actualBearingPressure <= safeBearingCapacity;
  const passesFlexuralCapacity = K <= 0.156;
  const passesFlexuralReinforcement = provSteelArea >= reqSteelArea;
  const passesPunchingShear = punchingShearStress <= concretePunchingCapacity;
  const status = passesBearing && passesFlexuralCapacity && passesFlexuralReinforcement && passesPunchingShear ? "PASS" : "FAIL";

  let message = "";
  if (status === "PASS") {
    message = `Footing preliminary checks passed. Pad: ${width/1000}m x ${length/1000}m x ${thickness}mm. Rebar: Y${barSize} @ ${barSpacing} B/W. Service pressure (${actualBearingPressure.toFixed(1)} kN/m²) is within the assumed bearing capacity (${safeBearingCapacity} kN/m²).`;
  } else {
    const failedChecks = [
      !passesBearing && `bearing pressure ${actualBearingPressure.toFixed(1)} > ${safeBearingCapacity} kN/m²`,
      !passesFlexuralCapacity && `flexural K ${K.toFixed(3)} > 0.156`,
      !passesFlexuralReinforcement && `provided steel ${provSteelArea.toFixed(0)} < required ${reqSteelArea.toFixed(0)} mm²/m`,
      !passesPunchingShear && `punching shear ${punchingShearStress.toFixed(2)} > ${concretePunchingCapacity.toFixed(2)} N/mm²`
    ].filter(Boolean).join("; ");
    message = `Footing preliminary checks failed: ${failedChecks}. Revise the footing and verify all required shear and geotechnical checks.`;
  }

  const concreteVolume = (width * length * thickness) / 1e9;
  const barCountOneWay = Math.ceil(width / barSpacing) + 1;
  const singleBarLength = (length - 2 * nominalCover) / 1000 + 0.15;
  const totalLength = 2 * barCountOneWay * singleBarLength;
  const rebarWeightKg = totalLength * getBarWeightPerMeter(barSize);

  return {
    width,
    length,
    thickness,
    safeBearingCapacity,
    actualBearingPressure: parseFloat(actualBearingPressure.toFixed(1)),
    requiredArea: parseFloat(reqArea.toFixed(2)),
    providedArea: parseFloat(provArea.toFixed(2)),
    designMoment: parseFloat(designMoment.toFixed(1)),
    requiredSteelArea: parseFloat(reqSteelArea.toFixed(0)),
    providedSteelArea: parseFloat(provSteelArea.toFixed(0)),
    barSize,
    barSpacing,
    concreteVolume: parseFloat(concreteVolume.toFixed(3)),
    rebarWeightKg: parseFloat(rebarWeightKg.toFixed(1)),
    punchingShearStress: parseFloat(punchingShearStress.toFixed(2)),
    wideBeamShearStress: parseFloat(wideBeamShearStress.toFixed(2)),
    concretePunchingCapacity: parseFloat(concretePunchingCapacity.toFixed(2)),
    status,
    message
  };
}

/**
 * Perform a full project aggregation calculation to compute total concrete bulk volume, formworks, blocks, and steel weight.
 */
export function aggregateProjectQuantities(project: Project): {
  totalConcreteVol: number;
  totalSteelWeightKg: number;
  totalFormworkSqM: number;
  block9InchCount: number;
  block6InchCount: number;
  steelByDia: { [dia: number]: number };
} {
  let totalConcreteVol = 0;
  let totalSteelWeightKg = 0;
  let totalFormworkSqM = 0;
  let block9InchCount = 0;
  let block6InchCount = 0;
  const steelByDia: { [dia: number]: number } = { 8: 0, 10: 0, 12: 0, 16: 0, 20: 0, 25: 0 };

  // 1. Slabs
  project.slabs.forEach(s => {
    const res = designSlab(s, project.gridLines, project.materials);
    totalConcreteVol += res.concreteVolume;
    totalSteelWeightKg += res.rebarWeightKg;
    totalFormworkSqM += res.formworkArea;
    // Slab weight split: ~12mm or ~10mm distribution
    const spins = getSlabBoundarySpans(s, project.gridLines);
    const dia = s.thickness <= 125 ? 10 : 12;
    // roughly 60% of slab steel is main, 40% is distribution (Y10)
    steelByDia[dia] += res.rebarWeightKg * 0.6;
    steelByDia[10] += res.rebarWeightKg * 0.4;
  });

  // 2. Beams
  project.beams.forEach(b => {
    const res = designBeam(b, project.slabs, project.gridLines, project.materials);
    totalConcreteVol += res.concreteVolume;
    totalSteelWeightKg += res.rebarWeightKg;
    totalFormworkSqM += res.formworkArea;

    // Weight split estimations per beam (detailed rebar mass split):
    // Main tension rebar (from prov steel e.g., "3Y16" -> extracts 16)
    let tensionDia = 16;
    if (res.provSteelAreaMidSpan.includes("Y")) {
      const parts = res.provSteelAreaMidSpan.split("Y");
      tensionDia = parseInt(parts[1]) || 16;
    }
    // Links detailing (extracts link diam e.g. "Y8" -> 8)
    let linkDia = 10;
    if (res.linkDetails.includes("Y")) {
      const parts = res.linkDetails.split("Y");
      linkDia = parseInt(parts[1]) || 10;
    }

    // Split: tension bar is ~50%, hanger (Y12) is ~25%, links is ~25%
    if (!steelByDia[tensionDia]) steelByDia[tensionDia] = 0;
    if (!steelByDia[12]) steelByDia[12] = 0;
    if (!steelByDia[linkDia]) steelByDia[linkDia] = 0;

    steelByDia[tensionDia] += res.rebarWeightKg * 0.5;
    steelByDia[12] += res.rebarWeightKg * 0.25;
    steelByDia[linkDia] += res.rebarWeightKg * 0.25;

    // Direct blockwork counts:
    // Block surface layout: Wall heights * span meters = area.
    // Standard Nigerian block weights density: 9-inch block holds 10 blocks (nominal) per m² face.
    // 6-inch block holds 10 blocks per m². Let's assume standard 10 blocks per m² blockwork.
    const wallArea = b.spanLength * b.wallHeight;
    if (b.blockWallType === BlockType.HOLLOW_9_INCH || b.blockWallType === BlockType.SOLID_9_INCH) {
      block9InchCount += Math.ceil(wallArea * 12.5); // standard allowance with 10% wastage is ~12.5 blocks per m²
    } else if (b.blockWallType === BlockType.HOLLOW_6_INCH) {
      block6InchCount += Math.ceil(wallArea * 12.5);
    }
  });

  // 3. Columns
  project.columns.forEach(c => {
    const res = designColumn(c, project.beams, project.slabs, project.gridLines, project.materials, project.columns, project.levels);
    totalConcreteVol += res.concreteVolume;
    totalSteelWeightKg += res.rebarWeightKg;
    totalFormworkSqM += res.formworkArea;

    // split main vs link
    const mainDia = res.mainBarSize || 16;
    const linkDia = res.linkSize || 8;

    if (!steelByDia[mainDia]) steelByDia[mainDia] = 0;
    if (!steelByDia[linkDia]) steelByDia[linkDia] = 0;

    // Columns are roughly 70% main shaft, 30% binding links
    steelByDia[mainDia] += res.rebarWeightKg * 0.7;
    steelByDia[linkDia] += res.rebarWeightKg * 0.3;
  });

  // 4. Pad Footings / Foundations
  const levels = project.levels && project.levels.length > 0 ? project.levels : [
    { id: "lvl_ground", name: "Ground Floor", elevation: 0.0, height: 3.0 },
    { id: "lvl_first", name: "First Floor", elevation: 3.0, height: 3.0 },
    { id: "lvl_roof", name: "Roof Level", elevation: 6.0, height: 3.0 }
  ];
  const lowestLvl = [...levels].filter(l => l.id !== "lvl_foundation" && !l.name.toLowerCase().includes("foundation")).sort((a,b) => a.elevation - b.elevation)[0] || levels[0];
  const fdnCols = project.columns.filter(c => !c.levelId || c.levelId === lowestLvl.id);
  fdnCols.forEach(col => {
    const fdnRes = designFooting(col, project.beams, project.slabs, project.gridLines, project.materials, project.columns, project.levels);
    totalConcreteVol += fdnRes.concreteVolume;
    totalSteelWeightKg += fdnRes.rebarWeightKg;
    const footingFormwork = (4 * fdnRes.width * fdnRes.thickness) / 1000000;
    totalFormworkSqM += footingFormwork;

    const footingDia = fdnRes.barSize;
    if (!steelByDia[footingDia]) steelByDia[footingDia] = 0;
    steelByDia[footingDia] += fdnRes.rebarWeightKg;
  });

  return {
    totalConcreteVol: parseFloat(totalConcreteVol.toFixed(2)),
    totalSteelWeightKg: parseFloat(totalSteelWeightKg.toFixed(1)),
    totalFormworkSqM: parseFloat(totalFormworkSqM.toFixed(2)),
    block9InchCount,
    block6InchCount,
    steelByDia
  };
}

/**
 * Iterates through all structural elements (Slabs -> Beams -> Columns)
 * and resizes/re-details those that are failing limits or shear/bending stresses
 * until the whole project achieves a status of PASS.
 */
export function optimizeProjectWorkflow(project: Project): Project {
  // 1. Optimize Slabs first
  const thicknessOptions = [150, 175, 200, 225, 250, 275, 300];
  const optimizedSlabs = project.slabs.map((slab) => {
    let currentThickness = slab.thickness;
    let updatedSlab = { ...slab };
    
    // Check if passes current design
    let check = designSlab(updatedSlab, project.gridLines, project.materials);
    if (check.status === "PASS") {
      return { ...updatedSlab, calcResult: check };
    }

    // Try unsetting custom spacing overrides first
    let tempSlab = { ...slab, customBarSize: undefined, customBarSpacing: undefined };
    check = designSlab(tempSlab, project.gridLines, project.materials);
    if (check.status === "PASS") {
      return { ...tempSlab, calcResult: check };
    }

    // Progressively increase thickness
    const options = thicknessOptions.filter(t => t >= currentThickness);
    for (const t of options) {
      let trialSlab = { ...slab, thickness: t, customBarSize: undefined, customBarSpacing: undefined };
      let r = designSlab(trialSlab, project.gridLines, project.materials);
      if (r.status === "PASS") {
        return { ...trialSlab, calcResult: r };
      }
    }
    // Fallback back to highest thickness option
    const finalSlab = { ...slab, thickness: 300, customBarSize: undefined, customBarSpacing: undefined };
    const finalCheck = designSlab(finalSlab, project.gridLines, project.materials);
    return { ...finalSlab, calcResult: finalCheck };
  });

  // 2. Optimize Beams next (relying on optimizedSlabs for tributary calculations)
  const beamDimensions = [
    { w: 225, d: 300 },
    { w: 225, d: 450 },
    { w: 225, d: 500 },
    { w: 225, d: 600 },
    { w: 300, d: 450 },
    { w: 300, d: 600 },
    { w: 300, d: 750 },
    { w: 300, d: 900 },
    { w: 450, d: 600 },
    { w: 450, d: 750 },
    { w: 450, d: 900 }
  ];

  const optimizedBeams = project.beams.map((beam) => {
    let updatedBeam = { ...beam };
    let check = designBeam(updatedBeam, optimizedSlabs, project.gridLines, project.materials);
    if (check.status === "PASS") {
      return { ...updatedBeam, calcResult: check };
    }

    // Try removing custom rebar/link overrides
    let tempBeam = { 
      ...beam, 
      customMainBarSize: undefined, 
      customMainBarCount: undefined, 
      customLinkSpacing: undefined, 
      customLinkSize: undefined 
    };
    check = designBeam(tempBeam, optimizedSlabs, project.gridLines, project.materials);
    if (check.status === "PASS") {
      return { ...tempBeam, calcResult: check };
    }

    // Iterate through larger target dimensions
    const options = beamDimensions.filter(o => o.w >= beam.width && o.d >= beam.depth);
    options.sort((a, b) => (a.w * a.d) - (b.w * b.d));
    
    for (const opt of options) {
      let trialBeam = { 
        ...beam, 
        width: opt.w, 
        depth: opt.d, 
        customMainBarSize: undefined, 
        customMainBarCount: undefined, 
        customLinkSpacing: undefined, 
        customLinkSize: undefined 
      };
      let r = designBeam(trialBeam, optimizedSlabs, project.gridLines, project.materials);
      if (r.status === "PASS") {
        return { ...trialBeam, calcResult: r };
      }
    }

    // If still fails, try any option in standard listing sorted by area
    const generalOptions = [...beamDimensions].sort((a, b) => (a.w * a.d) - (b.w * b.d));
    for (const opt of generalOptions) {
      if (opt.w * opt.d > beam.width * beam.depth) {
        let trialBeam = { 
          ...beam, 
          width: opt.w, 
          depth: opt.d, 
          customMainBarSize: undefined, 
          customMainBarCount: undefined, 
          customLinkSpacing: undefined, 
          customLinkSize: undefined 
        };
        let r = designBeam(trialBeam, optimizedSlabs, project.gridLines, project.materials);
        if (r.status === "PASS") {
          return { ...trialBeam, calcResult: r };
        }
      }
    }
    
    const finalCheck = designBeam(updatedBeam, optimizedSlabs, project.gridLines, project.materials);
    return { ...updatedBeam, calcResult: finalCheck };
  });

  // 3. Optimize Columns last (which collect tributary parameters from both active and upper level layout)
  const colDimensions = [
    { w: 225, d: 225 },
    { w: 225, d: 300 },
    { w: 225, d: 375 },
    { w: 225, d: 450 },
    { w: 300, d: 300 },
    { w: 300, d: 450 },
    { w: 300, d: 600 },
    { w: 450, d: 450 },
    { w: 450, d: 600 }
  ];

  const optimizedColumns = project.columns.map((col) => {
    let updatedCol = { ...col };
    let check = designColumn(updatedCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, project.columns, project.levels);
    if (check.status === "PASS") {
      return { ...updatedCol, calcResult: check };
    }

    // Try unsetting custom rebar overrides
    let tempCol = { ...col, customBarSize: undefined, customBarCount: undefined };
    check = designColumn(tempCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, project.columns, project.levels);
    if (check.status === "PASS") {
      return { ...tempCol, calcResult: check };
    }

    // Loop through standard larger options
    const options = colDimensions.filter(o => o.w >= col.width && o.d >= col.depth);
    options.sort((a, b) => (a.w * a.d) - (b.w * b.d));

    for (const opt of options) {
      let trialCol = { ...col, width: opt.w, depth: opt.d, customBarSize: undefined, customBarCount: undefined };
      let r = designColumn(trialCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, project.columns, project.levels);
      if (r.status === "PASS") {
        return { ...trialCol, calcResult: r };
      }
    }

    // Try any larger option in general listing
    const generalColOptions = [...colDimensions].sort((a, b) => (a.w * a.d) - (b.w * b.d));
    for (const opt of generalColOptions) {
      if (opt.w * opt.d > col.width * col.depth) {
        let trialCol = { ...col, width: opt.w, depth: opt.d, customBarSize: undefined, customBarCount: undefined };
        let r = designColumn(trialCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, project.columns, project.levels);
        if (r.status === "PASS") {
          return { ...trialCol, calcResult: r };
        }
      }
    }

    const finalCheck = designColumn(updatedCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, project.columns, project.levels);
    return { ...updatedCol, calcResult: finalCheck };
  });

  // 4. Optimize Pad Footings (on foundation level or base columns)
  const nonFdnLevels = (project.levels || []).filter(l => l.id !== "lvl_foundation" && !l.name.toLowerCase().includes("foundation"));
  const lowestLvlId = [...nonFdnLevels].sort((a, b) => a.elevation - b.elevation)[0]?.id || "lvl_ground";

  const optimizedColumnsWithFootings = optimizedColumns.map((col) => {
    const isFootingCol = col.levelId === "lvl_foundation" || col.levelId === lowestLvlId || !col.levelId;
    if (!isFootingCol) {
      return col;
    }

    let updatedCol = { ...col };
    let fdnCheck = designFooting(updatedCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, optimizedColumns, project.levels);
    if (fdnCheck.status === "PASS") {
      return { ...updatedCol, calcResult: col.calcResult }; // Keep the column calcResult
    }

    // Try unsetting custom footing properties first to let standard check auto-calculate passing ones
    let tempCol = {
      ...col,
      customFootingWidth: undefined,
      customFootingThickness: undefined,
      customFootingBarSize: undefined,
      customFootingBarSpacing: undefined
    };
    fdnCheck = designFooting(tempCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, optimizedColumns, project.levels);
    if (fdnCheck.status === "PASS") {
      return {
        ...col,
        customFootingWidth: fdnCheck.width,
        customFootingThickness: fdnCheck.thickness,
        customFootingBarSize: fdnCheck.barSize,
        customFootingBarSpacing: fdnCheck.barSpacing,
        calcResult: col.calcResult // Keep the column calcResult
      };
    }

    // Try upscaling width and thickness sequentially until it passes
    const widthTries = [1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2200, 2400, 2600, 2800, 3000];
    const thicknessTries = [300, 350, 400, 450, 500, 600];

    let solved = false;
    for (const width of widthTries) {
      for (const thick of thicknessTries) {
        let trialCol = {
          ...col,
          customFootingWidth: width,
          customFootingThickness: thick,
          customFootingBarSize: undefined,
          customFootingBarSpacing: undefined
        };
        let checkF = designFooting(trialCol, optimizedBeams, optimizedSlabs, project.gridLines, project.materials, optimizedColumns, project.levels);
        if (checkF.status === "PASS") {
          updatedCol = {
            ...col,
            customFootingWidth: checkF.width,
            customFootingThickness: checkF.thickness,
            customFootingBarSize: checkF.barSize,
            customFootingBarSpacing: checkF.barSpacing,
            calcResult: col.calcResult // Keep the column calcResult
          };
          solved = true;
          break;
        }
      }
      if (solved) break;
    }

    return updatedCol;
  });

  return {
    ...project,
    slabs: optimizedSlabs,
    beams: optimizedBeams,
    columns: optimizedColumnsWithFootings
  };
}

/**
 * Sanitizes project elements (columns, beams, slabs, grids, levels) to prevent duplicate IDs
 * and structurally overlapping duplicates (e.g. columns on the exact same coordinate and level).
 */
export function sanitizeProject(project: Project): Project {
  if (!project) return project;

  // 1. Sanitize Grid Lines
  const gridLines = project.gridLines || [];
  const seenGridIds = new Set<string>();
  const uniqueGridLines: typeof gridLines = [];
  gridLines.forEach(g => {
    if (g && g.id && !seenGridIds.has(g.id)) {
      seenGridIds.add(g.id);
      uniqueGridLines.push(g);
    }
  });

  // 2. Sanitize Levels
  const levels = project.levels || [];
  const seenLevelIds = new Set<string>();
  const uniqueLevels: typeof levels = [];
  levels.forEach(l => {
    if (l && l.id && !seenLevelIds.has(l.id)) {
      seenLevelIds.add(l.id);
      uniqueLevels.push(l);
    }
  });

  // 3. Sanitize Columns
  // Duplicate if: same level, same gridXId, same gridYId
  const columns = project.columns || [];
  const seenColPositions = new Set<string>();
  const uniqueColumns: typeof columns = [];
  
  columns.forEach(c => {
    if (!c) return;
    const lvl = c.levelId || "lvl_ground";
    const posKey = `${lvl}_${c.gridXId}_${c.gridYId}`;
    if (!seenColPositions.has(posKey)) {
      seenColPositions.add(posKey);
      uniqueColumns.push(c);
    }
  });

  // Ensure ALL column IDs are unique
  const seenColIds = new Set<string>();
  const finalColumns = uniqueColumns.map((c, idx) => {
    if (!c.id || seenColIds.has(c.id)) {
      const newId = `col_sanit_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000000)}`;
      seenColIds.add(newId);
      return { ...c, id: newId };
    } else {
      seenColIds.add(c.id);
      return c;
    }
  });

  // 4. Sanitize Beams
  // Duplicate if: same level, same endpoints
  const beams = project.beams || [];
  const seenBeamPositions = new Set<string>();
  const uniqueBeams: typeof beams = [];

  beams.forEach(b => {
    if (!b) return;
    const lvl = b.levelId || "lvl_ground";
    const endpts = [
      `${b.startGridXId}_${b.startGridYId}`,
      `${b.endGridXId}_${b.endGridYId}`
    ].sort();
    const posKey = `${lvl}_${endpts[0]}_${endpts[1]}`;
    if (!seenBeamPositions.has(posKey)) {
      seenBeamPositions.add(posKey);
      uniqueBeams.push(b);
    }
  });

  // Ensure ALL beam IDs are unique
  const seenBeamIds = new Set<string>();
  const finalBeams = uniqueBeams.map((b, idx) => {
    if (!b.id || seenBeamIds.has(b.id)) {
      const newId = `beam_sanit_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000000)}`;
      seenBeamIds.add(newId);
      return { ...b, id: newId };
    } else {
      seenBeamIds.add(b.id);
      return b;
    }
  });

  // 5. Sanitize Slabs
  // Duplicate if: same level, same bounds
  const slabs = project.slabs || [];
  const seenSlabPositions = new Set<string>();
  const uniqueSlabs: typeof slabs = [];

  slabs.forEach(s => {
    if (!s) return;
    const lvl = s.levelId || "lvl_ground";
    const xBounds = [s.gridX1Id, s.gridX2Id].sort();
    const yBounds = [s.gridY1Id, s.gridY2Id].sort();
    const posKey = `${lvl}_${xBounds[0]}_${xBounds[1]}_${yBounds[0]}_${yBounds[1]}`;
    if (!seenSlabPositions.has(posKey)) {
      seenSlabPositions.add(posKey);
      uniqueSlabs.push(s);
    }
  });

  // Ensure ALL slab IDs are unique
  const seenSlabIds = new Set<string>();
  const finalSlabs = uniqueSlabs.map((s, idx) => {
    if (!s.id || seenSlabIds.has(s.id)) {
      const newId = `slab_sanit_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000000)}`;
      seenSlabIds.add(newId);
      return { ...s, id: newId };
    } else {
      seenSlabIds.add(s.id);
      return s;
    }
  });

  return {
    ...project,
    gridLines: uniqueGridLines,
    levels: uniqueLevels.length > 0 ? uniqueLevels : project.levels,
    columns: finalColumns,
    beams: finalBeams,
    slabs: finalSlabs
  };
}
