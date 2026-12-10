/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum ColumnShape {
  RECTANGULAR = "Rectangular",
  CIRCULAR = "Circular"
}

export enum BuildingType {
  RESIDENTIAL = "Residential (Domestic)",
  OFFICE = "Commercial Office",
  RETAIL = "Retail & Public Areas",
  LIGHT_INDUSTRIAL = "Light Industrial"
}

export enum BlockType {
  HOLLOW_9_INCH = "225mm (9-inch) Hollow Sandcrete",
  HOLLOW_6_INCH = "150mm (6-inch) Hollow Sandcrete",
  SOLID_9_INCH = "225mm (9-inch) Solid Sandcrete",
  LIGHTWEIGHT = "Lightweight Blockwork",
  NONE = "No Wall Blockwork"
}

export interface GridLine {
  id: string;
  axis: "X" | "Y"; // X for vertical lines (x-coordinates), Y for horizontal lines (y-coordinates)
  label: string; // e.g. "A", "B" or "1", "2"
  coord: number; // position in meters
}

export interface Level {
  id: string;
  name: string; // e.g., "Ground Floor", "First Floor"
  elevation: number; // meters from reference ground
  height: number; // default floor height in meters
}

export interface Column {
  id: string;
  levelId?: string; // which story/floor this column belongs to
  name?: string; // custom name, e.g., Col-A1
  gridXId: string; // intersection point X grid id
  gridYId: string; // intersection point Y grid id
  shape: ColumnShape;
  width: number; // mm (b) - e.g. 225
  depth: number; // mm (h) - e.g. 225, 300, 450
  height: number; // meters (usually 3.0m storeys in Nigeria)
  concreteGrade: number; // N/mm² - e.g. 20, 25
  steelGrade: number; // N/mm² - e.g. 410, 460
  tributaryArea: number; // m² (auto-calculated or overridden)
  axialLoadGk: number; // kN (calculated from dead loads: slab self-weight + beam self-weight + wall + column self-weight)
  axialLoadQk: number; // kN (calculated from live loads: slab live load tributary)
  calcResult?: ColumnCalcResult;
  // Custom overrides
  customBarSize?: number;
  customBarCount?: number;
  customFootingWidth?: number;
  customFootingThickness?: number;
  customFootingBarSize?: number;
  customFootingBarSpacing?: number;
}

export interface Beam {
  id: string;
  levelId?: string; // which story/floor this beam belongs to
  name: string; // e.g., FB1, FB2
  startGridXId: string;
  startGridYId: string;
  endGridXId: string;
  endGridYId: string;
  width: number; // mm (b_w) - e.g. 225 mm (9-inch)
  depth: number; // mm (h) - e.g. 450 mm or 600 mm
  blockWallType: BlockType;
  wallHeight: number; // meters (e.g. 3.0m minus beam depth = ~2.55m)
  additionalDeadLoad: number; // kN/m (finishes etc)
  additionalLiveLoad: number; // kN/m
  spanLength: number; // meters (auto-calculated from grid coordinates)
  isCurved?: boolean; // curved geometry indicator
  curveBulge?: number; // arc displacement in meters
  calcResult?: BeamCalcResult;
  // Custom overrides
  customMainBarSize?: number;
  customMainBarCount?: number;
  customLinkSize?: number;
  customLinkSpacing?: number;
}

export interface Slab {
  id: string;
  levelId?: string; // which story/floor this slab belongs to
  name?: string; // custom name, e.g., Slab-S1
  gridX1Id: string; // boundary grids
  gridX2Id: string;
  gridY1Id: string;
  gridY2Id: string;
  thickness: number; // mm (h_f) - e.g. 150
  finishesLoad: number; // kN/m² (screed, tiles - typically 1.5 kN/m² in Nigerian practice)
  partitionLoad: number; // kN/m² - typically 1.0 kN/m²
  liveLoad: number; // kN/m² - depends on building type (e.g., 1.5 kN/m²)
  calcResult?: SlabCalcResult;
  // Custom overrides
  customBarSize?: number;
  customBarSpacing?: number;
}

export interface MaterialProperties {
  fcu: number; // Concrete compression strength N/mm² (e.g. 20 or 25)
  fy: number; // Main reinforcement high yield steel strength N/mm² (e.g. 410)
  fyv: number; // Shear reinforcement link/stirrup strength N/mm² (e.g. 250)
  concreteDensity: number; // kN/m³ (24 for plain, 25 for reinforced)
  coverColumn: number; // mm (normally 30mm or 35mm in Nigeria due to weather/corrosion)
  coverBeam: number; // mm (normally 25mm)
  coverSlab: number; // mm (normally 20mm)
  bearingCapacity?: number; // Safe Soil Bearing Capacity (kN/m²)
}

export interface MarketRates {
  currency: string; // ₦ (NGN)
  cementBagPrice: number; // ₦ per 50kg bag
  sandTonPrice: number; // ₦ per Ton
  graniteTonPrice: number; // ₦ per Ton
  steelTonPrice: number; // ₦ per Ton for high-yield rebar
  block9InchPrice: number; // ₦ per unit
  block6InchPrice: number; // ₦ per unit
  formworkTimberPrice: number; // ₦ per 1x12x12 soft wood plank
  laborMixingCuM: number; // ₦ per cubic meter concrete mixing + placing
  laborRebarTyingKg: number; // ₦ per kg of bending and tying reinforcement
  laborFormworkSqM: number; // ₦ per m² formwork assembly
  laborBlockworkSqM: number; // ₦ per m² of blockwork laying
}

export interface Project {
  id: string;
  name: string;
  location: string; // e.g., "Lagos, Nigeria", "Abuja, FCT"
  client: string;
  designedBy: string;
  checkedBy: string;
  date: string;
  buildingType: BuildingType;
  gridLines: GridLine[];
  levels?: Level[];
  columns: Column[];
  beams: Beam[];
  slabs: Slab[];
  materials: MaterialProperties;
  rates: MarketRates;
  includeStaircase?: boolean;
}

// Design Check Calculation Outcomes
export interface ColumnCalcResult {
  ultimateAxialLoad: number; // N or kN ($1.4Gk + 1.6Qk$)
  requiredSteelArea: number; // mm²
  providedSteelArea: number; // mm²
  mainBarSize: number; // mm (e.g. 16, 20)
  mainBarCount: number; // e.g. 4, 6
  linkSize: number; // mm (e.g. 8, 10)
  linkSpacing: number; // mm (e.g. 200, 250)
  steelPercentage: number; // % check (Min 0.4%, Max 6% by BS 8110)
  concreteVolume: number; // m³
  rebarWeightKg: number; // kg
  formworkArea: number; // m²
  status: "PASS" | "FAIL";
  message: string;
}

export interface FootingCalcResult {
  width: number; // mm
  length: number; // mm
  thickness: number; // mm
  safeBearingCapacity: number; // kN/m²
  actualBearingPressure: number; // kN/m²
  requiredArea: number; // m²
  providedArea: number; // m²
  designMoment: number; // kNm
  requiredSteelArea: number; // mm²/m
  providedSteelArea: number; // mm²/m
  barSize: number; // mm
  barSpacing: number; // mm
  concreteVolume: number; // m³
  rebarWeightKg: number; // kg
  punchingShearStress: number; // N/mm²
  wideBeamShearStress: number; // N/mm²
  wideBeamShearCapacity: number; // N/mm² (modelled concrete shear resistance)
  concretePunchingCapacity: number; // N/mm²
  status: "PASS" | "FAIL";
  message: string;
}

export interface BeamCalcResult {
  spanSelfWeight: number; // kN/m
  wallLoad: number; // kN/m
  slabTributaryLoad: number; // kN/m (distributed dead & live loaded)
  totalDesignLoad: number; // kN/m (uls: $1.4gk + 1.6qk$)
  maxBendingMoment: number; // kNm ($w L^2 / 8$ or continuous analysis)
  maxShearForce: number; // kN ($w L / 2$)
  effectiveDepth: number; // mm (d)
  kValue: number; // K value checker = $M / (fcu * b * d^2)$
  leverArm: number; // mm (z)
  reqSteelAreaMain: number; // mm²
  provSteelAreaMidSpan: string; // e.g. "3Y16"
  provSteelAreaSupport: string; // e.g. "2Y16 + 2Y12"
  linkDetails: string; // e.g. "Y10 @ 200 mm c/c"
  concreteVolume: number; // m³
  rebarWeightKg: number; // kg
  formworkArea: number; // m²
  status: "PASS" | "FAIL" | "REDESIGN";
  message: string;
}

export interface SlabCalcResult {
  deadLoadCombined: number; // kN/m² (self weight + finishes + partition)
  liveLoadCombined: number; // kN/m²
  designLoad: number; // kN/m² ($1.4Gk + 1.6Qk$)
  maxMoment: number; // kNm/m
  reqSteelArea: number; // mm²/m
  provBottomRebar: string; // e.g. "Y12 @ 150 c/c"
  provTopRebarSupport: string; // e.g. "Y12 @ 150 c/c"
  concreteVolume: number; // m³
  rebarWeightKg: number; // kg
  formworkArea: number; // m²
  deflectionRatio: number; // actual span/depth vs allowable span/depth
  status: "PASS" | "FAIL";
  message: string;
}

export interface BOQItem {
  id: string;
  division: string; // e.g., "Substructure", "Superstructure Elements"
  description: string;
  unit: string;
  quantity: number;
  rate: number;
  amount: number;
  materialDetails?: string; // listing of broken down bags, tons sand, etc.
}

export interface MaterialBreakdown {
  cementBags: number; // standard 50kg bags
  sandTons: number; // metric tons
  graniteTons: number; // metric tons (3/4" aggregate)
  totalRebarTon: number; // metric tons of steel
  rebar8mmBundle: number; // approximate numbers of lengths / bundles
  rebar10mmBundle: number;
  rebar12mmBundle: number;
  rebar16mmBundle: number;
  rebar20mmBundle: number;
  block9InchCount: number;
  block6InchCount: number;
  timberPlanks: number; // sawn lumber boards
}
