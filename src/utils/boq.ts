/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Project, BOQItem, MaterialBreakdown } from "../types";
import { aggregateProjectQuantities, getSlabBoundarySpans } from "./engineering";

/**
 * Calculates a fully broken-down bill of quantities materials audit based on total design.
 */
export function calculateMaterialBreakdown(project: Project): MaterialBreakdown {
  const aq = aggregateProjectQuantities(project);

  // 1. Concrete ingredients conversion (assuming standard 1:2:4 concrete mix ratio for structural elements in Nigeria)
  // 1 m³ of 1:2:4 concrete requires:
  // - 6.8 bags of 50kg cement
  // - 0.54 cubic yards (approx 0.77 tons) of sharp sand
  // - 1.08 cubic yards (approx 1.54 tons) of 3/4" granite aggregate
  const cementPerCuM = 6.8;
  const sandPerCuM = 0.77; // tons
  const granitePerCuM = 1.54; // tons

  // Concrete components totals
  const structCementBags = aq.totalConcreteVol * cementPerCuM;
  const structSandTons = aq.totalConcreteVol * sandPerCuM;
  const structGraniteTons = aq.totalConcreteVol * granitePerCuM;

  // 2. Blockwork mortar requirements
  // In Nigeria, 1 bag of cement lays about 45 to 50 hollow sandcrete blocks using standard 1:12 mortar
  // And requires ~0.15 tons of sharp plastering sand
  const blocksTotalcementBags = (aq.block9InchCount / 45) + (aq.block6InchCount / 50);
  const blocksSandTons = ((aq.block9InchCount + aq.block6InchCount) / 1000) * 0.15 * 10; // tons

  const cementBagsTotal = Math.ceil(structCementBags + blocksTotalcementBags);
  const sandTonsTotal = Math.ceil(structSandTons + blocksSandTons);
  const graniteTonsTotal = Math.ceil(structGraniteTons);

  // 3. Reinforcement Steel in tons and lengths
  const totalRebarTon = aq.totalSteelWeightKg / 1000;
  
  // Rebar diameters lengths conversions (assuming standard 12m length stock bars in commercial markets in Nigeria)
  // Weight per 12m bar = (dia² / 162) * 12
  const get12mLengthWeight = (dia: number) => ((dia * dia) / 162.0) * 12.0;

  const r8W = get12mLengthWeight(8);
  const r10W = get12mLengthWeight(10);
  const r12W = get12mLengthWeight(12);
  const r16W = get12mLengthWeight(16);
  const r20W = get12mLengthWeight(20);

  const rebar8mmBundle = Math.ceil((aq.steelByDia[8] || 0) / r8W);
  const rebar10mmBundle = Math.ceil((aq.steelByDia[10] || 0) / r10W);
  const rebar12mmBundle = Math.ceil((aq.steelByDia[12] || 0) / r12W);
  const rebar16mmBundle = Math.ceil((aq.steelByDia[16] || 0) / r16W);
  const rebar20mmBundle = Math.ceil((aq.steelByDia[20] || 0) / r20W);

  // 4. Formwork Timber
  // A standard sawn softwood lumber plank (1"x12"x12ft roughly 0.3m x 3.6m = ~1.08 m²) is reused 3-4 times.
  // We estimate about 1 timber plank is required for every 3.2 m² of total formwork shuttering.
  const timberPlanks = Math.ceil(aq.totalFormworkSqM / 3.2);

  return {
    cementBags: cementBagsTotal,
    sandTons: sandTonsTotal,
    graniteTons: graniteTonsTotal,
    totalRebarTon: parseFloat(totalRebarTon.toFixed(3)),
    rebar8mmBundle,
    rebar10mmBundle,
    rebar12mmBundle,
    rebar16mmBundle,
    rebar20mmBundle,
    block9InchCount: aq.block9InchCount,
    block6InchCount: aq.block6InchCount,
    timberPlanks
  };
}

/**
 * Builds standard Nigerian-format Bill of Quantities (BOQ).
 * Organizes columns, beams, slabs, foundations, walls into discrete, clean, itemized rows.
 */
export function generateBOQ(project: Project): BOQItem[] {
  const aq = aggregateProjectQuantities(project);
  const mb = calculateMaterialBreakdown(project);
  const rates = project.rates;

  const items: BOQItem[] = [];

  // 1. Excavation & Earthwork (estimations based on column foundation pads count)
  // Average column foundation pad in Nigeria is 1.2m x 1.2m x 1.2m deep
  const colCount = project.columns.length;
  const excavationVol = colCount * (1.2 * 1.2 * 1.2); // m³
  const excavationRate = 4500; // ₦ per m³ manual digging
  items.push({
    id: "ex_1",
    division: "A. EXCAVATION AND FOUNDATION WORKS",
    description: `Excavate foundation column bases starting from ground level, depth not exceeding 1.20m, including trimming, stabilization, and treating against termites.`,
    unit: "m³",
    quantity: parseFloat(excavationVol.toFixed(1)),
    rate: excavationRate,
    amount: Math.round(excavationVol * excavationRate)
  });

  // Blinding/Lean Concrete foundation bases (50mm layer mix 1:3:6)
  const leanVol = colCount * (1.2 * 1.2 * 0.05); // m³
  const leanRate = 58000; // ₦ per m³ base laying
  items.push({
    id: "ex_2",
    division: "A. EXCAVATION AND FOUNDATION WORKS",
    description: `Provide and place mix 1:3:6 lean concrete blinding to the bottom of all columns bases, thickness 50mm.`,
    unit: "m³",
    quantity: parseFloat(leanVol.toFixed(1)),
    rate: leanRate,
    amount: Math.round(leanVol * leanRate)
  });

  // Column foundations reinforcement work
  const startColRebarWeight = colCount * 4 * 1.5 * ((16 * 16) / 162.0); // 4Y16 starter bars per column down to foundation
  const starterSteelTons = startColRebarWeight / 1000;
  items.push({
    id: "ex_3",
    division: "A. EXCAVATION AND FOUNDATION WORKS",
    description: `Supply, bend, and tie high-yield steel reinforcement bars (Y12/Y16 starter bars) inside column foundation pad bases, including laps and starter spacers, tied with approved binding wire.`,
    unit: "Ton",
    quantity: parseFloat(starterSteelTons.toFixed(3)),
    rate: rates.steelTonPrice,
    amount: Math.round(starterSteelTons * rates.steelTonPrice)
  });

  // 2. Concrete Works (Superstructure)
  // Columns concrete
  let colVol = 0;
  project.columns.forEach(c => {
    colVol += (c.width * c.depth * c.height) / 1e6;
  });
  const concRate = rates.cementBagPrice * 6.8 + rates.sandTonPrice * 0.77 + rates.graniteTonPrice * 1.54 + rates.laborMixingCuM; 
  // Dynamically compound concrete rate out of cement, sand, granite cost + local mixing labor
  items.push({
    id: "con_1",
    division: "B. CONCRETE STRUCTURES",
    description: `Cast reinforced concrete Grade 20/25 (mix 1:2:4) using locally sourced Portland cement, well-graded granite, and sharp river sand, vibrated around reinforcement steel in all vertical rectangular/circular columns.`,
    unit: "m³",
    quantity: parseFloat(colVol.toFixed(2)),
    rate: Math.round(concRate),
    amount: Math.round(colVol * concRate)
  });

  // Beams concrete
  let beamVol = 0;
  project.beams.forEach(b => {
    beamVol += (b.width * b.depth * b.spanLength) / 1e6;
  });
  items.push({
    id: "con_2",
    division: "B. CONCRETE STRUCTURES",
    description: `Cast reinforced concrete Grade 20/25 (mix 1:2:4) inside elevated beams and lintels under slab runs, vibrated around reinforcement steel.`,
    unit: "m³",
    quantity: parseFloat(beamVol.toFixed(2)),
    rate: Math.round(concRate),
    amount: Math.round(beamVol * concRate)
  });

  // Slabs concrete
  let slabVol = 0;
  project.slabs.forEach(s => {
    const spans = getSlabBoundarySpans(s, project.gridLines);
    slabVol += spans.spanX * spans.spanY * (s.thickness / 1000);
  });
  items.push({
    id: "con_3",
    division: "B. CONCRETE STRUCTURES",
    description: `Cast reinforced concrete Grade 20/25 (mix 1:2:4), thickness 150mm, inside elevated slab panels, finished smooth with screed, prepared for local tiling, including all curing.`,
    unit: "m³",
    quantity: parseFloat(slabVol.toFixed(2)),
    rate: Math.round(concRate),
    amount: Math.round(slabVol * concRate)
  });

  // 3. Reinforcement Steel works
  // High yield rebar
  const steelWeightTons = aq.totalSteelWeightKg / 1000;
  items.push({
    id: "st_1",
    division: "C. REINFORCEMENT STEEL AND FORMWORKS",
    description: `Supply, bend, lay, and securely tie in position high-yield reinforcement steel bars (Y8, Y10, Y12, Y16, Y20) for slabs, beams, and columns under site supervision, including standard bender spacer blocks, hooks, laps, and spacers.`,
    unit: "Ton",
    quantity: parseFloat(steelWeightTons.toFixed(3)),
    rate: rates.steelTonPrice,
    amount: Math.round(steelWeightTons * rates.steelTonPrice)
  });

  // Sawn wood timber formworks (Shuttering)
  items.push({
    id: "st_2",
    division: "C. REINFORCEMENT STEEL AND FORMWORKS",
    description: `Provide and erect strong sawn softwood timber boards (using 1x12x12 planks, struts, prop supports, and nails) to columns, sides and soffits of elevated beams, and underside of slab panels, clean of oil grease, prepared for vibration.`,
    unit: "m²",
    quantity: parseFloat(aq.totalFormworkSqM.toFixed(1)),
    rate: Math.round(rates.laborFormworkSqM + (rates.formworkTimberPrice / 3.2)), // planks cost amortization + labor
    amount: Math.round(aq.totalFormworkSqM * (rates.laborFormworkSqM + (rates.formworkTimberPrice / 3.2)))
  });

  // 4. Blockwork Walls (Superstructure partitions)
  // 9-inch wall runs
  if (mb.block9InchCount > 0) {
    const blockwallSqM = mb.block9InchCount / 12.5; // conversion
    // compound bricklayer rate
    const blockwallRate = rates.laborBlockworkSqM + (rates.block9InchPrice * 12.5) + (rates.cementBagPrice * (12.5/45));
    items.push({
      id: "bl_1",
      division: "D. BLOCKWORK & FINISHING PARTITIONS",
      description: `Erect 225mm (9-inch) hollow sandcrete block walls (mix ratio 1:6 cement to coarse sand) laid with cement mortar (1:4), including laying, alignment, and mortar joint lines, standard for internal/external walls.`,
      unit: "m²",
      quantity: parseFloat(blockwallSqM.toFixed(1)),
      rate: Math.round(blockwallRate),
      amount: Math.round(blockwallSqM * blockwallRate)
    });
  }

  // 6-inch wall runs
  if (mb.block6InchCount > 0) {
    const block6wallSqM = mb.block6InchCount / 12.5;
    const block6wallRate = rates.laborBlockworkSqM + (rates.block6InchPrice * 12.5) + (rates.cementBagPrice * (12.5/50));
    items.push({
      id: "bl_2",
      division: "D. BLOCKWORK & FINISHING PARTITIONS",
      description: `Erect 150mm (6-inch) hollow sandcrete block walls (mix ratio 1:6 cement sand) laid in cement mortar, including laying, alignment, and joint lines for light internal toilet / storage partitions.`,
      unit: "m²",
      quantity: parseFloat(block6wallSqM.toFixed(1)),
      rate: Math.round(block6wallRate),
      amount: Math.round(block6wallSqM * block6wallRate)
    });
  }

  // Plastering / Rendering (Internal and External)
  const totalWallPlasterArea = ((mb.block9InchCount + mb.block6InchCount) / 12.5) * 2; // both sides wall faces
  if (totalWallPlasterArea > 0) {
    const plasterRate = 3200; // ₦/m² (standard plaster sand + cement + screed layer)
    items.push({
      id: "bl_3",
      division: "D. BLOCKWORK & FINISHING PARTITIONS",
      description: `Erect 12-15mm thick cement sand rendering/plastering (mix 1:4) applied onto wall sandcrete block surfaces, floated smooth, ready to receive primary emulsion painting.`,
      unit: "m²",
      quantity: parseFloat(totalWallPlasterArea.toFixed(1)),
      rate: plasterRate,
      amount: Math.round(totalWallPlasterArea * plasterRate)
    });
  }

  return items;
}
